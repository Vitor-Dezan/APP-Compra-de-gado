/**
 * Etapas da negociação em diante: GTA, pedido SAP e finalização. O status da
 * compra é recalculado a partir dos fatos gravados. O desembarque é a
 * conferência da chegada: acontece depois e não muda a compra.
 */
import type { BancoLocal } from './banco-local';
import { novoId, salvarOportunidade } from './oportunidades';
import { CATEGORIAS_GTA } from '../dominio/compra/cadastros-padrao';
import { validarGTA } from '../dominio/compra/gta';
import { pendenciasFechamento } from '../dominio/compra/fechamento';
import { validarDesembarque, validarNumeroPedidoSAP, type ErroValidacao } from '../dominio/compra/validacoes';
import type { AnimalPesado, Desembarque, GTA, MapaPesagem, Negociacao, Oportunidade, RegistroAuditoria, StatusCompra, Usuario } from '../dominio/compra/tipos';

const agora = () => new Date().toISOString();
const COM_PEDIDO = 'O pedido SAP já foi informado, e a GTA ficou congelada. Para corrigir, apague antes o nº do pedido.';
const FINALIZADA = 'A compra já está finalizada. O Gestor precisa reabrir antes de alterar.';

export class ErroDeRegra extends Error {
  erros: string[];
  /** os mesmos erros, com o campo ou a tela onde se resolve */
  pendencias: ErroValidacao[];
  constructor(erros: (string | ErroValidacao)[]) {
    const pendencias = erros.map((e) => (typeof e === 'string' ? { mensagem: e } : e));
    super(pendencias.map((e) => e.mensagem).join(' '));
    this.pendencias = pendencias;
    this.erros = pendencias.map((e) => e.mensagem);
  }
}
const exigir = (erros: (string | ErroValidacao)[]) => { if (erros.length) throw new ErroDeRegra(erros); };
export const errosDe = (e: unknown): string[] => (e instanceof ErroDeRegra ? e.erros : [(e as Error).message]);
export const pendenciasDe = (e: unknown): ErroValidacao[] => (e instanceof ErroDeRegra ? e.pendencias : [{ mensagem: (e as Error).message }]);

function auditoria(u: Usuario, entidade: RegistroAuditoria['entidade'], entidadeId: string, acao: RegistroAuditoria['acao'], campo?: string, valorAnterior?: unknown, valorNovo?: unknown) {
  return { id: novoId(), entidade, entidadeId, acao, campo, valorAnterior, valorNovo, em: agora(), por: u.id, sincronizado: 0 as const };
}

export interface CompraCompleta {
  op: Oportunidade;
  neg?: Negociacao;
  mapa?: MapaPesagem;
  animais: AnimalPesado[];
  gtas: GTA[];
  desembarques: Desembarque[];
}

/** Tudo o que já foi gravado da compra. null = oportunidade não existe. */
export async function carregarCompra(db: BancoLocal, opId: string): Promise<CompraCompleta | null> {
  const op = await db.oportunidades.get(opId);
  if (!op) return null;
  const neg = await db.negociacoes.where('oportunidadeId').equals(opId).first();
  const mapas = await db.mapas.where('oportunidadeId').equals(opId).toArray();
  const animais = await db.animais.where('mapaId').anyOf(mapas.map((m) => m.id)).toArray();
  const gtas = neg ? await db.gtas.where('negociacaoId').equals(neg.id).toArray() : [];
  const desembarques = await db.desembarques.where('gtaId').anyOf(gtas.map((g) => g.id)).toArray();
  return {
    op, neg, mapa: mapas[0], desembarques,
    animais: animais.sort((a, b) => a.pesadoEm.localeCompare(b.pesadoEm)),
    gtas: gtas.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)),
  };
}

const tabelas = (db: BancoLocal) => [db.exclusoes, db.oportunidades, db.negociacoes, db.mapas, db.animais, db.gtas, db.desembarques, db.auditoria];

const DEPOIS_DA_APROVACAO: StatusCompra[] = ['negociacao_aprovada', 'gta_vinculada', 'pedido_sap_informado', 'desembarque_concluido'];

/** Status pelos fatos, depois que a negociação foi finalizada. */
export function statusPelosFatos(c: Pick<CompraCompleta, 'op' | 'gtas'>): StatusCompra {
  if (!c.gtas.length) return 'negociacao_aprovada';
  return c.op.numeroPedidoSAP ? 'pedido_sap_informado' : 'gta_vinculada';
}

async function atualizarStatus(db: BancoLocal, u: Usuario, opId: string) {
  const c = await carregarCompra(db, opId);
  if (!c || !DEPOIS_DA_APROVACAO.includes(c.op.status)) return;
  const status = statusPelosFatos(c);
  if (status !== c.op.status) await salvarOportunidade(db, u, { ...c.op, status });
}

async function compraDaNegociacao(db: BancoLocal, negociacaoId: string, aceitaFinalizada = false): Promise<CompraCompleta> {
  const neg = await db.negociacoes.get(negociacaoId);
  const c = neg && (await carregarCompra(db, neg.oportunidadeId));
  if (!c) throw new ErroDeRegra(['Negociação não encontrada.']);
  if (!aceitaFinalizada && c.op.status === 'compra_finalizada') throw new ErroDeRegra([FINALIZADA]);
  return c;
}

/** Salva a GTA. Sem aprovação: já fica vinculada à negociação. */
export async function salvarGTA(db: BancoLocal, u: Usuario, g: GTA): Promise<GTA> {
  return db.transaction('rw', tabelas(db), async () => {
    const c = await compraDaNegociacao(db, g.negociacaoId);
    exigir(c.op.compraNegociada === true ? [] : ['A oportunidade não está com "Compra Negociada = Sim".']);
    exigir(validarGTA(g, CATEGORIAS_GTA, await db.gtas.toArray()));
    const antes = await db.gtas.get(g.id);
    if (antes && (await db.desembarques.where('gtaId').equals(g.id).count()))
      exigir(['Esta GTA já foi desembarcada e não pode mais ser alterada.']);
    if (antes && c.op.numeroPedidoSAP) exigir([COM_PEDIDO]);
    const nova: GTA = antes
      ? { ...g, criadoEm: antes.criadoEm, criadoPor: antes.criadoPor, alteradoEm: agora(), alteradoPor: u.id }
      : { ...g, criadoEm: agora(), criadoPor: u.id };
    await db.gtas.put({ ...nova, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'gta', g.id, antes ? 'alterar' : 'criar', undefined, antes, nova));
    await atualizarStatus(db, u, c.op.id);
    return nova;
  });
}

export async function excluirGTA(db: BancoLocal, u: Usuario, id: string) {
  return db.transaction('rw', tabelas(db), async () => {
    const g = await db.gtas.get(id);
    if (!g) return;
    const c = await compraDaNegociacao(db, g.negociacaoId);
    if (await db.desembarques.where('gtaId').equals(id).count()) exigir(['Esta GTA já foi desembarcada e não pode ser excluída.']);
    if (c.op.numeroPedidoSAP) exigir([COM_PEDIDO]);
    await db.gtas.delete(id);
    await db.exclusoes.put({ chave: 'gtas|' + id, colecao: 'gtas', id });
    await db.auditoria.add(auditoria(u, 'gta', id, 'excluir', undefined, g));
    await atualizarStatus(db, u, c.op.id);
  });
}

export type DadosDesembarque = Omit<Desembarque, 'id' | 'criadoEm' | 'criadoPor' | 'alteradoEm' | 'alteradoPor' | 'fazendaId'>;

/**
 * Grava o desembarque da GTA (um por GTA), já encerrado e vinculado. Gravar de
 * novo é correção, só do Gestor, e fica no log.
 */
export async function salvarDesembarque(db: BancoLocal, u: Usuario, d: DadosDesembarque): Promise<Desembarque> {
  return db.transaction('rw', tabelas(db), async () => {
    const g = await db.gtas.get(d.gtaId);
    if (!g) throw new ErroDeRegra(['GTA não encontrada.']);
    // a compra pode já estar finalizada: aqui só se confere a chegada
    const { animais } = await compraDaNegociacao(db, g.negociacaoId, true);
    const antes = await db.desembarques.where('gtaId').equals(g.id).first();
    if (antes && !u.perfis.includes('gestor')) exigir(['Esta GTA já foi desembarcada. Só o Gestor corrige.']);
    const erros: (string | ErroValidacao)[] = validarDesembarque(d.linhas, g.linhas, CATEGORIAS_GTA);
    if (!d.destino.trim()) erros.push({ campo: 'destino', mensagem: 'Escolha o destino (baia, curral ou pasto).' });
    const ids = [...new Set((d.idsNaoRecebidos ?? []).map((i) => i.trim()).filter(Boolean))];
    const ausentes = d.linhas.reduce((s, l) => s + l.mortos + l.faltantes, 0);
    if (ids.length > ausentes) erros.push({ campo: 'idsNaoRecebidos', mensagem: `${ids.length} IDs informados, mas são ${ausentes} mortos/faltantes.` });
    const semPesagem = ids.filter((i) => !animais.some((a) => !a.excluido && a.idUsual === i));
    if (semPesagem.length) erros.push({ campo: 'idsNaoRecebidos', mensagem: `ID não encontrado na pesagem: ${semPesagem.join(', ')}.` });
    if (d.excedentes.some((x) => !Number.isInteger(x.quantidade) || x.quantidade <= 0)) erros.push('Informe a quantidade dos excedentes.');
    for (const o of d.ocorrencias) {
      if (!g.linhas.some((l) => l.categoriaGTA === o.categoriaGTA)) erros.push('A ocorrência precisa ser de uma categoria desta GTA.');
      if (!o.descricao.trim() || !(o.quantidade > 0)) erros.push('Preencha a descrição e a quantidade das ocorrências.');
    }
    exigir(erros);
    const base = { ...d, destino: d.destino.trim(), loteRecepcao: d.loteRecepcao?.trim() || undefined, idsNaoRecebidos: ids.length ? ids : undefined, fazendaId: g.fazendaId };
    const novo: Desembarque = antes
      ? { ...base, id: antes.id, criadoEm: antes.criadoEm, criadoPor: antes.criadoPor, alteradoEm: agora(), alteradoPor: u.id }
      : { ...base, id: 'des-' + g.id, criadoEm: agora(), criadoPor: u.id };
    await db.desembarques.put({ ...novo, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'desembarque', novo.id, antes ? 'alterar' : 'criar', 'linhas', antes?.linhas, novo.linhas));
    return novo;
  });
}

/** Grava o nº do pedido SAP (vazio = apaga). */
export async function salvarPedidoSAP(db: BancoLocal, u: Usuario, opId: string, numero: string) {
  return db.transaction('rw', tabelas(db), async () => {
    const op = await db.oportunidades.get(opId);
    if (!op) return;
    if (op.status === 'compra_finalizada') exigir([FINALIZADA]);
    if (!DEPOIS_DA_APROVACAO.includes(op.status)) exigir([{ mensagem: 'Finalize a negociação antes de informar o pedido SAP.', rota: `/oportunidades/${opId}/negociacao`, aba: 'Resumo' }]);
    const n = numero.trim() || undefined;
    if (n) {
      exigir(validarNumeroPedidoSAP(n));
      const outra = await db.oportunidades.filter((o) => o.id !== opId && o.numeroPedidoSAP === n).first();
      if (outra) exigir([`O pedido ${n} já está na oportunidade nº ${outra.numero}.`]);
    }
    await db.oportunidades.put({ ...op, numeroPedidoSAP: n, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'oportunidade', opId, 'alterar', 'numeroPedidoSAP', op.numeroPedidoSAP, n));
    await atualizarStatus(db, u, opId);
  });
}

/** Finaliza: exige negociação finalizada, GTA e nº do pedido SAP. */
export async function finalizarCompra(db: BancoLocal, u: Usuario, opId: string) {
  return db.transaction('rw', tabelas(db), async () => {
    const c = await carregarCompra(db, opId);
    if (!c) return;
    if (c.op.status === 'compra_finalizada') exigir(['A compra já está finalizada.']);
    exigir(pendenciasFechamento(c));
    await salvarOportunidade(db, u, { ...c.op, status: 'compra_finalizada', finalizadaEm: agora(), finalizadaPor: u.id });
  });
}

/** Só o Gestor reabre uma compra finalizada. */
export async function reabrirCompra(db: BancoLocal, u: Usuario, opId: string) {
  return db.transaction('rw', tabelas(db), async () => {
    const c = await carregarCompra(db, opId);
    if (!c || c.op.status !== 'compra_finalizada') return;
    if (!u.perfis.includes('gestor')) exigir(['Só o Gestor reabre uma compra finalizada.']);
    await salvarOportunidade(db, u, { ...c.op, status: statusPelosFatos(c), finalizadaEm: undefined, finalizadaPor: undefined });
  });
}
