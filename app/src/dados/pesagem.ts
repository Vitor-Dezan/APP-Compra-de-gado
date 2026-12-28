/**
 * Repositório do mapa de pesagem (banco local do celular, funciona sem internet).
 * Cada animal é gravado na hora em que é pesado; data, hora e usuário são do
 * sistema. Correções e exclusões vão para o log de auditoria.
 */
import { pesagemCongelada } from '../dominio/compra/congelar';
import type { BancoLocal } from './banco-local';
import { novoId, gravarOportunidade } from './oportunidades';
import { animaisAtivos } from '../dominio/compra/calculos';
import { ajustarCategorias, categoriasExcedidas, linhasPelaPesagem, quantidadePorCategoria } from '../dominio/compra/pesagem';
import { validarLinhasContraPesagem } from '../dominio/compra/validacoes';
import type { AnimalPesado, MapaPesagem, Oportunidade, RegistroAuditoria, Usuario } from '../dominio/compra/tipos';

const agora = () => new Date().toISOString();

function auditoria(
  u: Usuario,
  entidade: RegistroAuditoria['entidade'],
  entidadeId: string,
  acao: RegistroAuditoria['acao'],
  campo?: string,
  valorAnterior?: unknown,
  valorNovo?: unknown,
) {
  return { id: novoId(), entidade, entidadeId, acao, campo, valorAnterior, valorNovo, em: agora(), por: u.id, sincronizado: 0 as const };
}

/** Status em que ainda se pode pesar (antes de virar negociação aprovada). */
export function podePesar(op: Oportunidade): boolean {
  return ['oportunidade_aberta', 'em_pesagem', 'pesagem_concluida', 'linhas_ajustadas', 'compra_negociada'].includes(op.status)
    && op.compraNegociada !== false;
}

/** O mapa da oportunidade (um por oportunidade). Cria na primeira pesagem. */
export async function mapaDaOportunidade(db: BancoLocal, opId: string): Promise<MapaPesagem | undefined> {
  return db.mapas.where('oportunidadeId').equals(opId).first();
}

export async function animaisDaOportunidade(db: BancoLocal, opId: string): Promise<AnimalPesado[]> {
  const mapas = await db.mapas.where('oportunidadeId').equals(opId).toArray();
  if (!mapas.length) return [];
  const lista = await db.animais.where('mapaId').anyOf(mapas.map((m) => m.id)).toArray();
  return lista.sort((a, b) => a.pesadoEm.localeCompare(b.pesadoEm));
}

async function garantirMapa(db: BancoLocal, u: Usuario, opId: string): Promise<MapaPesagem> {
  const existente = await mapaDaOportunidade(db, opId);
  if (existente) return existente;
  // id fixo por oportunidade: dois celulares sem internet criam o mesmo mapa
  const mapa: MapaPesagem = { id: 'mapa-' + opId, oportunidadeId: opId, criadoEm: agora(), criadoPor: u.id };
  await db.mapas.add({ ...mapa, sincronizado: 0 });
  return mapa;
}

async function mudarStatus(db: BancoLocal, u: Usuario, opId: string, de: Oportunidade['status'][], para: Oportunidade['status']) {
  const op = await db.oportunidades.get(opId);
  if (!op || !de.includes(op.status)) return;
  await db.oportunidades.put({ ...op, status: para, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
  await db.auditoria.add(auditoria(u, 'oportunidade', opId, 'alterar', 'status', op.status, para));
}

/**
 * Mantém as linhas da oportunidade de acordo com o mapa, sem ação do usuário:
 * - durante a pesagem, a categoria que passar da quantidade prevista tem as
 *   suas linhas refeitas pelos animais pesados (as demais continuam previstas);
 * - com a pesagem concluída, todas as linhas seguem o mapa (soma = pesados).
 */
async function sincronizarLinhas(db: BancoLocal, u: Usuario, opId: string) {
  const op = await db.oportunidades.get(opId);
  if (!op || !podePesar(op)) return;
  const mapa = await mapaDaOportunidade(db, opId);
  const animais = await animaisDaOportunidade(db, opId);
  const concluida = !!mapa?.concluidoEm;
  const itens = concluida
    ? linhasPelaPesagem(op.itens, animais, novoId)
    : ajustarCategorias(op.itens, animais, categoriasExcedidas(op.itens, animais), novoId);
  let status = op.status;
  if (concluida && animaisAtivos(animais).length && validarLinhasContraPesagem(itens, animais).length === 0 &&
    ['pesagem_concluida', 'em_pesagem', 'oportunidade_aberta'].includes(status)) status = 'linhas_ajustadas';
  // guarda a quantidade criada na oportunidade antes de as linhas seguirem o mapa
  const previstoPorCategoria = op.previstoPorCategoria ?? quantidadePorCategoria(op.itens);
  if (op.previstoPorCategoria && status === op.status && JSON.stringify(itens) === JSON.stringify(op.itens)) return;
  await gravarOportunidade(db, u, { ...op, itens, status, previstoPorCategoria });
}

/** Compra negociada com a pesagem concluída: os pesos só mudam pelo Gestor. */
async function exigirPesagemAberta(db: BancoLocal, u: Usuario, opId: string) {
  const op = await db.oportunidades.get(opId);
  if (op && !u.perfis.includes('gestor') && pesagemCongelada(op, await mapaDaOportunidade(db, opId)))
    throw new Error('A compra já foi negociada com esta pesagem. Só o Gestor corrige os pesos.');
}

export type NovoAnimal = Pick<AnimalPesado, 'idUsual' | 'categoriaGTA' | 'pesoVivoKg' | 'carga'> &
  Partial<Pick<AnimalPesado, 'sexo' | 'observacao' | 'origemPeso'>>;

/** Grava um animal (ou vários, na importação) numa transação só. */
export async function registrarAnimais(db: BancoLocal, u: Usuario, opId: string, novos: NovoAnimal[]): Promise<AnimalPesado[]> {
  return db.transaction('rw', [db.mapas, db.animais, db.oportunidades, db.auditoria], async () => {
    await exigirPesagemAberta(db, u, opId);
    const mapa = await garantirMapa(db, u, opId);
    // horário estritamente crescente: a ordem de pesagem (e o próximo ID sugerido)
    // não pode depender de dois animais caírem no mesmo milissegundo
    const doMapa = await db.animais.where('mapaId').equals(mapa.id).toArray();
    const ultimo = doMapa.reduce((m, a) => Math.max(m, Date.parse(a.pesadoEm) || 0), 0);
    const inicio = Math.max(Date.now(), ultimo + 1);
    const gravados: AnimalPesado[] = novos.map((n, k) => ({
      ...n,
      idUsual: n.idUsual.trim(),
      id: novoId(),
      mapaId: mapa.id,
      origemPeso: n.origemPeso ?? 'digitado',
      pesadoEm: new Date(inicio + k).toISOString(),
      pesadoPor: u.id,
    }));
    await db.animais.bulkAdd(gravados.map((a) => ({ ...a, sincronizado: 0 as const })));
    if (mapa.concluidoEm) await db.mapas.put({ ...mapa, concluidoEm: undefined, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    await mudarStatus(db, u, opId, ['oportunidade_aberta', 'pesagem_concluida', 'linhas_ajustadas'], 'em_pesagem');
    await sincronizarLinhas(db, u, opId);
    return gravados;
  });
}

const CAMPOS_ANIMAL = ['idUsual', 'categoriaGTA', 'sexo', 'pesoVivoKg', 'carga', 'observacao'] as const;

export async function corrigirAnimal(db: BancoLocal, u: Usuario, id: string, p: Partial<NovoAnimal>) {
  return db.transaction('rw', [db.mapas, db.animais, db.oportunidades, db.auditoria], async () => {
    const a = await db.animais.get(id);
    if (!a) return;
    await exigirPesagemAberta(db, u, await opDoMapa(db, a.mapaId));
    const novo = { ...a, ...p, idUsual: (p.idUsual ?? a.idUsual).trim(), sincronizado: 0 as const };
    const regs = CAMPOS_ANIMAL.filter((c) => a[c] !== novo[c]).map((c) => auditoria(u, 'animal', id, 'alterar', c, a[c], novo[c]));
    if (!regs.length) return;
    await db.animais.put(novo);
    await db.auditoria.bulkAdd(regs);
    await sincronizarLinhas(db, u, await opDoMapa(db, a.mapaId));
  });
}

/** Exclusão lógica: o animal some dos totais, mas fica no banco e no log. */
export async function excluirAnimal(db: BancoLocal, u: Usuario, id: string) {
  return db.transaction('rw', [db.mapas, db.animais, db.oportunidades, db.auditoria], async () => {
    const a = await db.animais.get(id);
    if (!a || a.excluido) return;
    await exigirPesagemAberta(db, u, await opDoMapa(db, a.mapaId));
    await db.animais.put({ ...a, excluido: true, sincronizado: 0 });
    await db.auditoria.add(auditoria(u, 'animal', id, 'excluir', undefined, { idUsual: a.idUsual, pesoVivoKg: a.pesoVivoKg }, undefined));
    await sincronizarLinhas(db, u, await opDoMapa(db, a.mapaId));
  });
}

async function opDoMapa(db: BancoLocal, mapaId: string): Promise<string> {
  return (await db.mapas.get(mapaId))?.oportunidadeId ?? '';
}

export async function concluirPesagem(db: BancoLocal, u: Usuario, opId: string) {
  return db.transaction('rw', [db.mapas, db.animais, db.oportunidades, db.auditoria], async () => {
    const mapa = await mapaDaOportunidade(db, opId);
    if (!mapa) return;
    await db.mapas.put({ ...mapa, concluidoEm: agora(), alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    await mudarStatus(db, u, opId, ['oportunidade_aberta', 'em_pesagem'], 'pesagem_concluida');
    // linhas da oportunidade passam a seguir o mapa (soma = pesados) → "Linhas ajustadas"
    await sincronizarLinhas(db, u, opId);
  });
}

/** Itens da oportunidade refeitos por categoria × carga com as quantidades pesadas. */
export function itensAjustados(op: Oportunidade, animais: AnimalPesado[]) {
  return linhasPelaPesagem(op.itens, animais, novoId);
}

/** Pendentes de envio ao servidor (para mostrar no app). */
export async function pendentesDeSincronizar(db: BancoLocal): Promise<number> {
  return db.animais.where('sincronizado').equals(0).count();
}
