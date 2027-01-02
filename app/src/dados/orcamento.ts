/** Gravação do orçamento (só o Gestor) e do rebanho realizado (robô do Multbovinos). */
import type { BancoLocal } from './banco-local';
import { ErroDeRegra } from './compra';
import { novoId } from './oportunidades';
import { igual } from './sincronizacao';
import { ehGestor, podeMexer } from '../dominio/acessos';
import type { Usuario } from '../dominio/compra/tipos';
import { fazendasVazias, validarOrcamento, type Orcamento, type RebanhoMes } from '../dominio/orcamento/rebanho';
import { completo, type OrcamentoCompleto, type Plano } from '../dominio/orcamento/plano';

const agora = () => new Date().toISOString();
function exigirGestor(u: Usuario) {
  if (!ehGestor(u)) throw new ErroDeRegra(['Só o Gestor muda o orçamento.']);
}

const planoDe = (p: Partial<Plano>): Plano => { const { precos, insumos, dietas, desempenhos, areas, aplicacoes, protocolos } = completo(p as OrcamentoCompleto); return { precos, insumos, dietas, desempenhos, areas, aplicacoes, protocolos }; };
/** o que a pessoa pode editar no rascunho */
export type Mudanca = Partial<Plano & Pick<Orcamento, 'nome' | 'fazendas'>>;

/** Nova versão em rascunho: cópia de outra, da planilha ou em branco. */
export async function criarRevisao(db: BancoLocal, u: Usuario, p: { ano: number; nome: string; fazendas?: Orcamento['fazendas'] } & Partial<Plano>): Promise<string> {
  exigirGestor(u);
  const id = novoId();
  await db.orcamentos.add({ id, ano: p.ano, nome: p.nome, situacao: 'rascunho', fazendas: structuredClone(p.fazendas ?? fazendasVazias()), ...structuredClone(planoDe(p)), criadoEm: agora(), criadoPor: u.id, sincronizado: 0 });
  return id;
}

/** Grava só as partes mudadas. Só o rascunho muda: a versão que já valeu fica guardada como estava. */
export async function salvarRascunho(db: BancoLocal, u: Usuario, id: string, m: Mudanca): Promise<void> {
  exigirGestor(u);
  await db.transaction('rw', db.orcamentos, async () => {
    const antes = await db.orcamentos.get(id);
    if (antes?.situacao !== 'rascunho') throw new ErroDeRegra(['Esta versão já valeu e não muda mais. Crie uma nova revisão.']);
    await db.orcamentos.put({ ...antes, ...m, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
  });
}

export async function tornarVigente(db: BancoLocal, u: Usuario, id: string): Promise<void> {
  exigirGestor(u);
  const o = await db.orcamentos.get(id);
  if (o?.situacao !== 'rascunho') throw new ErroDeRegra(['Só um rascunho pode virar oficial.']);
  const erros = validarOrcamento(o);
  if (erros.length) throw new ErroDeRegra(erros);
  await db.transaction('rw', db.orcamentos, async () => {
    const marca = { alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 as const };
    for (const x of await db.orcamentos.toArray())
      if (x.ano === o.ano && x.id !== o.id && x.situacao === 'vigente') await db.orcamentos.update(x.id, { situacao: 'substituido', ...marca });
    await db.orcamentos.update(o.id, { situacao: 'vigente', vigenteDesde: agora(), ...marca });
  });
}

export async function excluirRascunho(db: BancoLocal, u: Usuario, id: string): Promise<void> {
  exigirGestor(u);
  await db.transaction('rw', db.orcamentos, db.exclusoes, async () => {
    if ((await db.orcamentos.get(id))?.situacao !== 'rascunho') throw new ErroDeRegra(['Só um rascunho pode ser excluído.']);
    await db.orcamentos.delete(id);
    await db.exclusoes.put({ chave: 'orcamentos|' + id, colecao: 'orcamentos', id });
  });
}

/** Grava só os meses que mudaram. Devolve quantos. */
export async function gravarRebanho(db: BancoLocal, u: Usuario, regs: RebanhoMes[]): Promise<number> {
  if (!podeMexer(u, 'lotes')) throw new ErroDeRegra(['Seu acesso não permite atualizar o rebanho. Peça ao Gestor.']);
  return db.transaction('rw', db.rebanho, async () => {
    const antes = new Map((await db.rebanho.toArray()).map((x) => [x.id, x]));
    const mudou = regs.filter((r) => { const a = antes.get(r.id); if (!a) return true; const { sincronizado: _s, ...ja } = a; return !igual(ja, r); });
    await db.rebanho.bulkPut(mudou.map((r) => ({ ...r, sincronizado: 0 as const })));
    return mudou.length;
  });
}
