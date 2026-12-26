/**
 * Etapas depois da negociação aprovada: GTA, pedido SAP, desembarque e
 * finalização. O status da compra é recalculado a partir dos fatos gravados.
 */
import type { BancoLocal } from './banco-local';
import { novoId, salvarOportunidade } from './oportunidades';
import { CATEGORIAS_GTA } from '../dominio/compra/cadastros-padrao';
import { validarGTA } from '../dominio/compra/gta';
import { pendenciasFechamento } from '../dominio/compra/fechamento';
import { validarDesembarque, validarNumeroPedidoSAP } from '../dominio/compra/validacoes';
import type { AnimalPesado, Desembarque, GTA, MapaPesagem, Negociacao, Oportunidade, RegistroAuditoria, StatusCompra, Usuario } from '../dominio/compra/tipos';

const agora = () => new Date().toISOString();
const FINALIZADA = 'A compra já está finalizada. O Gestor precisa reabrir antes de alterar.';

export class ErroDeRegra extends Error {
  erros: string[];
  constructor(erros: string[]) {
    super(erros.join(' '));
    this.erros = erros;
  }
}
const exigir = (erros: string[]) => { if (erros.length) throw new ErroDeRegra(erros); };
export const errosDe = (e: unknown): string[] => (e instanceof ErroDeRegra ? e.erros : [(e as Error).message]);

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

/**
 * Status pelos fatos. O desembarque pode acontecer antes de o pedido sair:
 * nesse caso o status só chega a "Desembarque concluído" quando o nº SAP entrar.
 */
export function statusPelosFatos(c: Pick<CompraCompleta, 'op' | 'gtas' | 'desembarques'>): StatusCompra {
  if (!c.gtas.length) return 'negociacao_aprovada';
  if (!c.op.numeroPedidoSAP) return 'gta_vinculada';
  return c.gtas.every((g) => c.desembarques.some((d) => d.gtaId === g.id)) ? 'desembarque_concluido' : 'pedido_sap_informado';
}

async function atualizarStatus(db: BancoLocal, u: Usuario, opId: string) {
  const c = await carregarCompra(db, opId);
  if (!c || !DEPOIS_DA_APROVACAO.includes(c.op.status)) return;
  const status = statusPelosFatos(c);
  if (status !== c.op.status) await salvarOportunidade(db, u, { ...c.op, status });
}

async function compraDaNegociacao(db: BancoLocal, negociacaoId: string): Promise<CompraCompleta> {
  const neg = await db.negociacoes.get(negociacaoId);
  const c = neg && (await carregarCompra(db, neg.oportunidadeId));
  if (!c) throw new ErroDeRegra(['Negociação não encontrada.']);
  if (c.op.status === 'compra_finalizada') throw new ErroDeRegra([FINALIZADA]);
  return c;
}

/** Salva a GTA. Sem aprovação: já fica vinculada à negociação. */
export async function salvarGTA(db: BancoLocal, u: Usuario, g: GTA): Promise<GTA> {
  return db.transaction('rw', tabelas(db), async () => {
    const c = await compraDaNegociacao(db, g.negociacaoId);
    exigir(c.neg?.aprovadaEm ? [] : ['Aprove a negociação antes de lançar a GTA.']);
    exigir(validarGTA(g, CATEGORIAS_GTA, await db.gtas.toArray()));
    const antes = await db.gtas.get(g.id);
    if (antes && (await db.desembarques.where('gtaId').equals(g.id).count()))
      exigir(['Esta GTA já foi desembarcada e não pode mais ser alterada.']);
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
    const c = await compraDaNegociacao(db, g.negociacaoId);
    const antes = await db.desembarques.where('gtaId').equals(g.id).first();
    if (antes && !u.perfis.includes('gestor')) exigir(['Esta GTA já foi desembarcada. Só o Gestor corrige.']);
    const erros = validarDesembarque(d.linhas, g.linhas, CATEGORIAS_GTA).map((e) => e.mensagem);
    if (!d.destino.trim()) erros.push('Informe o destino (ex.: RCP1-12).');
    if (d.excedentes.some((x) => !Number.isInteger(x.quantidade) || x.quantidade <= 0)) erros.push('Informe a quantidade dos excedentes.');
    for (const o of d.ocorrencias) {
      if (!g.linhas.some((l) => l.categoriaGTA === o.categoriaGTA)) erros.push('A ocorrência precisa ser de uma categoria desta GTA.');
      if (!o.descricao.trim() || !(o.quantidade > 0)) erros.push('Preencha a descrição e a quantidade das ocorrências.');
    }
    exigir([...new Set(erros)]);
    const base = { ...d, destino: d.destino.trim(), loteRecepcao: d.loteRecepcao?.trim() || undefined, fazendaId: g.fazendaId };
    const novo: Desembarque = antes
      ? { ...base, id: antes.id, criadoEm: antes.criadoEm, criadoPor: antes.criadoPor, alteradoEm: agora(), alteradoPor: u.id }
      : { ...base, id: 'des-' + g.id, criadoEm: agora(), criadoPor: u.id };
    await db.desembarques.put({ ...novo, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'desembarque', novo.id, antes ? 'alterar' : 'criar', 'linhas', antes?.linhas, novo.linhas));
    await atualizarStatus(db, u, c.op.id);
    return novo;
  });
}

/** Grava o nº do pedido SAP (vazio = apaga). */
export async function salvarPedidoSAP(db: BancoLocal, u: Usuario, opId: string, numero: string) {
  return db.transaction('rw', tabelas(db), async () => {
    const op = await db.oportunidades.get(opId);
    if (!op) return;
    if (op.status === 'compra_finalizada') exigir([FINALIZADA]);
    if (!DEPOIS_DA_APROVACAO.includes(op.status)) exigir(['Aprove a negociação antes de informar o pedido SAP.']);
    const n = numero.trim() || undefined;
    if (n) {
      exigir(validarNumeroPedidoSAP(n).map((e) => e.mensagem));
      const outra = await db.oportunidades.filter((o) => o.id !== opId && o.numeroPedidoSAP === n).first();
      if (outra) exigir([`O pedido ${n} já está na oportunidade nº ${outra.numero}.`]);
    }
    await db.oportunidades.put({ ...op, numeroPedidoSAP: n, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'oportunidade', opId, 'alterar', 'numeroPedidoSAP', op.numeroPedidoSAP, n));
    await atualizarStatus(db, u, opId);
  });
}

export async function salvarIdsNaoRecebidos(db: BancoLocal, u: Usuario, opId: string, ids: string[]) {
  return db.transaction('rw', db.oportunidades, db.auditoria, async () => {
    const op = await db.oportunidades.get(opId);
    if (!op) return;
    if (op.status === 'compra_finalizada') exigir([FINALIZADA]);
    const lista = [...new Set(ids.map((i) => i.trim()).filter(Boolean))];
    await db.oportunidades.put({ ...op, idsNaoRecebidos: lista, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'oportunidade', opId, 'alterar', 'idsNaoRecebidos', op.idsNaoRecebidos, lista));
  });
}

/** Finaliza: exige nº do pedido SAP e todas as GTAs desembarcadas. */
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
