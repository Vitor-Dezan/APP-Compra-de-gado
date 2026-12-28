/**
 * Repositório das negociações (banco local). Data, hora e usuário são do
 * sistema; alterações vão para o log de auditoria.
 */
import type { BancoLocal } from './banco-local';
import { novoId, salvarOportunidade } from './oportunidades';
import { statusPelosFatos } from './compra';
import { juntar } from './sincronizacao';
import { mudancasCongeladas } from '../dominio/congelar';
import { congeladosNegociacao } from '../dominio/compra/congelar';
import type { Negociacao, Oportunidade, RegistroAuditoria, Usuario } from '../dominio/compra/tipos';

const agora = () => new Date().toISOString();

function auditoria(u: Usuario, entidadeId: string, acao: RegistroAuditoria['acao'], campo?: string, antes?: unknown, depois?: unknown) {
  return {
    id: novoId(), entidade: 'negociacao' as const, entidadeId, acao, campo,
    valorAnterior: antes, valorNovo: depois, em: agora(), por: u.id, sincronizado: 0 as const,
  };
}

export async function negociacaoDaOportunidade(db: BancoLocal, opId: string): Promise<Negociacao | undefined> {
  return db.negociacoes.where('oportunidadeId').equals(opId).first();
}

/**
 * Abre a negociação da oportunidade (uma por oportunidade). Chamada quando a
 * oportunidade vira "Compra Negociada = Sim"; se já existe, devolve a mesma.
 */
export async function abrirNegociacao(db: BancoLocal, u: Usuario, op: Oportunidade): Promise<Negociacao> {
  return db.transaction('rw', db.negociacoes, db.auditoria, async () => {
    const existente = await negociacaoDaOportunidade(db, op.id);
    if (existente) return existente;
    const neg: Negociacao = {
      id: 'neg-' + op.id, // uma por oportunidade, igual em qualquer aparelho
      oportunidadeId: op.id,
      numeroOportunidade: op.numero,
      parcelas: [],
      anexos: [],
      criadoEm: agora(),
      criadoPor: u.id,
    };
    await db.negociacoes.add({ ...neg, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, neg.id, 'criar'));
    return neg;
  });
}

const CAMPOS_AUDITADOS = [
  'dataEmbarque', 'observacoes', 'boitel', 'observacoesTransportadora', 'dataPagamento',
  'observacoesFinanceiro', 'parcelas', 'dataPagamentoComissao', 'aprovadaEm', 'carretas', 'aparte', 'precosB3',
] as const;

/** `base` = versão que a tela abriu: preserva o que outra pessoa gravou no meio tempo. */
export async function salvarNegociacao(db: BancoLocal, u: Usuario, editada: Negociacao, base?: Negociacao): Promise<Negociacao> {
  const op = await db.oportunidades.get(editada.oportunidadeId);
  return gravarNegociacao(db, u, editada, base, (antes, depois) => mudancasCongeladas(congeladosNegociacao(antes, op), antes, depois));
}

async function gravarNegociacao(db: BancoLocal, u: Usuario, editada: Negociacao, base?: Negociacao, conferir?: (antes: Negociacao, depois: Negociacao) => string[]): Promise<Negociacao> {
  return db.transaction('rw', db.negociacoes, db.auditoria, async () => {
    const antes = await db.negociacoes.get(editada.id);
    const neg = base && antes ? juntar(base, editada, antes) : editada;
    const erros = antes && conferir ? conferir(antes, neg) : [];
    if (erros.length) throw new Error(erros.join(' '));
    const depois: Negociacao = { ...neg, alteradoEm: agora(), alteradoPor: u.id };
    await db.negociacoes.put({ ...depois, sincronizado: 0 });
    if (antes) {
      const regs = CAMPOS_AUDITADOS
        .filter((c) => JSON.stringify(antes[c]) !== JSON.stringify(depois[c]))
        .map((c) => auditoria(u, neg.id, 'alterar', c, antes[c], depois[c]));
      if (regs.length) await db.auditoria.bulkAdd(regs);
    }
    return depois;
  });
}

/** Finaliza a negociação: grava quem e quando. As GTAs podem já existir ou vir depois. */
export async function aprovarNegociacao(db: BancoLocal, u: Usuario, neg: Negociacao, op: Oportunidade) {
  return db.transaction('rw', [db.negociacoes, db.oportunidades, db.gtas, db.auditoria], async () => {
    const salva = await gravarNegociacao(db, u, { ...neg, aprovadaEm: agora(), aprovadaPor: u.id });
    const gtas = await db.gtas.where('negociacaoId').equals(neg.id).toArray();
    await salvarOportunidade(db, u, { ...op, status: statusPelosFatos({ op, gtas }) });
    return salva;
  });
}

/** Gestor reabre uma negociação finalizada. Depois da compra finalizada, reabre antes a compra. */
export async function reabrirNegociacao(db: BancoLocal, u: Usuario, neg: Negociacao, op: Oportunidade) {
  return db.transaction('rw', [db.negociacoes, db.oportunidades, db.auditoria], async () => {
    if (op.status === 'compra_finalizada') throw new Error('A compra já está finalizada. Reabra a compra antes.');
    const salva = await gravarNegociacao(db, u, { ...neg, aprovadaEm: undefined, aprovadaPor: undefined });
    await salvarOportunidade(db, u, { ...op, status: 'compra_negociada' });
    return salva;
  });
}
