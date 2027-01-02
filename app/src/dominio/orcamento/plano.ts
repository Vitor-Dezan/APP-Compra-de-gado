/**
 * Orçamento, custos diretos: insumos, dietas, desempenho, áreas, aplicações e
 * protocolos. Cada versão do orçamento guarda os seus; daqui sai a lista de
 * compra de insumos por mês e o custo de cada grupo.
 */
import { CATEGORIAS, FAZENDAS_ORCAMENTO, projetar, type Categoria, type FazendaOrcamento, type Orcamento } from './rebanho';
import { mercadoUsado, precosVazios, type Precos } from './mercado';

export type Grupo = 'alimento' | 'fertilizante' | 'herbicida' | 'inseticida' | 'defensivo' | 'medicamento' | 'manejo' | 'servico';
export const GRUPOS: { id: Grupo; nome: string }[] = [
  { id: 'alimento', nome: 'Alimentação' }, { id: 'medicamento', nome: 'Medicamento' }, { id: 'manejo', nome: 'Manejo e rastreabilidade' },
  { id: 'fertilizante', nome: 'Adubação e correção' }, { id: 'herbicida', nome: 'Herbicida' }, { id: 'inseticida', nome: 'Inseticida' },
  { id: 'defensivo', nome: 'Outros defensivos' }, { id: 'servico', nome: 'Serviço de aplicação' },
];
/** o que se aplica no pasto */
export const DE_AREA: Grupo[] = ['fertilizante', 'herbicida', 'inseticida', 'defensivo'];
export const DE_PROTOCOLO: Grupo[] = ['medicamento', 'manejo'];
export const USOS = ['Pastejo', 'Capineira', 'Recepção', 'Enfermaria', 'Safrinha', 'Santa-fé', 'Cerca'];

export interface Insumo { id: string; nome: string; grupo: Grupo; unidade: string; ms?: Partial<Record<FazendaOrcamento, number>>; preco: Partial<Record<FazendaOrcamento, number>> }
/** `inclusao` = fração da matéria seca da dieta */
export interface ItemDieta { insumoId: string; inclusao: number }
export interface Dieta { id: string; nome: string; fazenda: FazendaOrcamento; itens: ItemDieta[] }
/** `consumo` = matéria seca por dia, em fração do peso vivo */
export interface Fase { dietaId: string; gmd: number; consumo: number; pesoSaida: number }
export interface Desempenho { id: string; fazenda: FazendaOrcamento; categoria: Categoria; pesoInicial: number; rc: number; fases: Fase[] }
export interface Area { id: string; fazenda: FazendaOrcamento; codigo: string; ha: number; retiro?: string; pastagem?: string; uso: string; lotacao?: number }
/** a dose é aplicada uma vez em cada mês marcado; `servicoHa` = custo de aplicar, R$/ha */
export interface Aplicacao { id: string; fazenda: FazendaOrcamento; insumoId: string; dose: number; meses: number[]; areaIds: string[]; servicoHa?: number }
/** `dias` depois da compra (0 = na recepção) */
export interface Protocolo { id: string; nome: string; fazenda: FazendaOrcamento; categorias: Categoria[]; dias: number; itens: { insumoId: string; dose: number }[] }
export interface Plano { precos: Precos; insumos: Insumo[]; dietas: Dieta[]; desempenhos: Desempenho[]; areas: Area[]; aplicacoes: Aplicacao[]; protocolos: Protocolo[] }
export type OrcamentoCompleto = Orcamento & Plano;

export const PLANO_VAZIO: Plano = { precos: precosVazios(), insumos: [], dietas: [], desempenhos: [], areas: [], aplicacoes: [], protocolos: [] };
/** versão gravada antes destas abas existirem entra vazia */
export const completo = (o: Orcamento & Partial<Plano>): OrcamentoCompleto => ({ ...PLANO_VAZIO, ...o });

const DOZE = () => Array.from({ length: 12 }, () => 0);
const soma = <T>(v: T[], f: (x: T) => number) => v.reduce((s, x) => s + f(x), 0);
export const precoDe = (i: Insumo | undefined, f: FazendaOrcamento) => i?.preco[f];
const achar = <T extends { id: string }>(v: T[], id: string) => v.find((x) => x.id === id);

export interface CustoDieta { inclusao: number; custoMs: number; semPreco: string[]; semMs: string[] }
/** R$ por kg de matéria seca: preço ÷ MS × inclusão. */
export function custoDaDieta(d: Dieta, insumos: Insumo[]): CustoDieta {
  const r: CustoDieta = { inclusao: soma(d.itens, (x) => x.inclusao), custoMs: 0, semPreco: [], semMs: [] };
  for (const x of d.itens) {
    if (!x.inclusao) continue;
    const i = achar(insumos, x.insumoId), p = precoDe(i, d.fazenda), ms = i?.ms?.[d.fazenda];
    if (!i || !ms) { r.semMs.push(i?.nome ?? '?'); continue; }
    if (p == null) r.semPreco.push(i.nome); else r.custoMs += (p / ms) * x.inclusao;
  }
  return r;
}

export interface FaseCalculada extends Fase { pesoEntrada: number; dias: number; msDia: number; custoMs: number; custoDia: number; custo: number }
export interface DesempenhoCalculado { fases: FaseCalculada[]; dias: number; gmd: number; custo: number; custoDia: number; arrobas: number; arrobasProduzidas: number }
/** Uma fase começa com o peso em que a anterior terminou; o consumo é sobre o peso médio dela. */
export function calcularDesempenho(d: Desempenho, p: Pick<Plano, 'dietas' | 'insumos'>): DesempenhoCalculado {
  let peso = d.pesoInicial;
  const fases = d.fases.map((f): FaseCalculada => {
    const pesoEntrada = peso;
    const dias = f.gmd > 0 ? Math.max(0, Math.round((f.pesoSaida - pesoEntrada) / f.gmd)) : 0;
    const dieta = achar(p.dietas, f.dietaId);
    const custoMs = dieta ? custoDaDieta(dieta, p.insumos).custoMs : 0;
    const msDia = ((pesoEntrada + f.pesoSaida) / 2) * f.consumo;
    peso = f.pesoSaida;
    return { ...f, pesoEntrada, dias, msDia, custoMs, custoDia: msDia * custoMs, custo: msDia * custoMs * dias };
  });
  const dias = soma(fases, (f) => f.dias), custo = soma(fases, (f) => f.custo);
  const arrobas = (peso * d.rc) / 15;
  return { fases, dias, gmd: dias ? (peso - d.pesoInicial) / dias : 0, custo, custoDia: dias ? custo / dias : 0, arrobas, arrobasProduzidas: arrobas - d.pesoInicial / 30 };
}

/** kg de cada insumo, como vai ao cocho, por cabeça por dia, na média do ciclo. */
export function consumoPorDiaria(d: Desempenho, p: Pick<Plano, 'dietas' | 'insumos'>): Map<string, number> {
  const c = calcularDesempenho(d, p);
  const r = new Map<string, number>();
  if (!c.dias) return r;
  for (const f of c.fases) for (const x of achar(p.dietas, f.dietaId)?.itens ?? []) {
    const ms = achar(p.insumos, x.insumoId)?.ms?.[d.fazenda];
    if (ms && x.inclusao) r.set(x.insumoId, (r.get(x.insumoId) ?? 0) + (f.msDia * x.inclusao * f.dias) / ms / c.dias);
  }
  return r;
}

export const hectares = (a: Aplicacao, areas: Area[]) => { const s = new Set(a.areaIds); return soma(areas.filter((x) => s.has(x.id)), (x) => x.ha); };

/** Uma linha da lista de compra. `semMes` = quantidade de aplicação ainda sem mês marcado. */
export interface Necessidade { insumo: Insumo; fazenda: FazendaOrcamento; meses: number[]; semMes: number; total: number; custo?: number }
const SERVICO: Insumo = { id: 'servico', nome: 'Aplicação no campo', grupo: 'servico', unidade: 'R$', preco: { Verde: 1, Serrinha: 1, JB: 1 } };

export function necessidades(o: OrcamentoCompleto): Necessidade[] {
  const m = new Map<string, Necessidade>();
  const por = (insumo: Insumo | undefined, fazenda: FazendaOrcamento, mes: number | undefined, q: number) => {
    if (!insumo || !(q > 0)) return;
    const k = `${insumo.id}|${fazenda}`;
    const n = m.get(k) ?? { insumo, fazenda, meses: DOZE(), semMes: 0, total: 0 };
    if (mes == null) n.semMes += q; else n.meses[mes] += q;
    n.total += q;
    m.set(k, n);
  };
  for (const fazenda of FAZENDAS_ORCAMENTO) {
    const rebanho = projetar(o.fazendas[fazenda]);
    for (const { id: c } of CATEGORIAS) {
      const d = o.desempenhos.find((x) => x.fazenda === fazenda && x.categoria === c);
      if (d) for (const [id, kg] of consumoPorDiaria(d, o)) rebanho.forEach((mes, i) => por(achar(o.insumos, id), fazenda, i, kg * Math.max(0, mes[c].diarias)));
      for (const p of o.protocolos.filter((x) => x.fazenda === fazenda && x.categorias.includes(c)))
        o.fazendas[fazenda][c].compra.forEach((cab, i) => { const mes = i + Math.round(p.dias / 30); if (mes < 12) for (const x of p.itens) por(achar(o.insumos, x.insumoId), fazenda, mes, cab * x.dose); });
    }
    for (const a of o.aplicacoes.filter((x) => x.fazenda === fazenda)) {
      const ha = hectares(a, o.areas);
      for (const mes of a.meses.length ? a.meses : [undefined]) { por(achar(o.insumos, a.insumoId), fazenda, mes, ha * a.dose); por(SERVICO, fazenda, mes, ha * (a.servicoHa ?? 0)); }
    }
  }
  const ordem = GRUPOS.map((g) => g.id);
  return [...m.values()].map((n) => { const p = precoDe(n.insumo, n.fazenda); return { ...n, custo: p == null ? undefined : p * n.total }; })
    .sort((a, b) => ordem.indexOf(a.insumo.grupo) - ordem.indexOf(b.insumo.grupo) || a.insumo.nome.localeCompare(b.insumo.nome, 'pt-BR'));
}

export interface CustoGrupo { grupo: Grupo; nome: string; meses: number[]; semMes: number; total: number; semPreco: number }
export function custosPorGrupo(n: Necessidade[]): CustoGrupo[] {
  return GRUPOS.map(({ id, nome }) => {
    const r: CustoGrupo = { grupo: id, nome, meses: DOZE(), semMes: 0, total: 0, semPreco: 0 };
    for (const x of n.filter((y) => y.insumo.grupo === id)) {
      const p = precoDe(x.insumo, x.fazenda);
      if (p == null) { r.semPreco++; continue; }
      x.meses.forEach((q, i) => { r.meses[i] += q * p; });
      r.semMes += x.semMes * p;
      r.total += x.total * p;
    }
    return r;
  });
}

const F: Record<FazendaOrcamento, string> = { Verde: 'Verde', Serrinha: 'Serrinha', JB: 'Jotabasso' };
export interface Pendencia { aba: string; texto: string }
/** O que falta preencher para o custo ficar completo. */
export function pendencias(o: OrcamentoCompleto): Pendencia[] {
  const r: Pendencia[] = [];
  for (const f of FAZENDAS_ORCAMENTO) for (const c of CATEGORIAS) {
    const x = o.fazendas[f][c.id];
    if (!x.inicial && !x.compra.some((q) => q)) continue;
    if (!o.desempenhos.some((d) => d.fazenda === f && d.categoria === c.id && calcularDesempenho(d, o).dias)) r.push({ aba: 'desempenho', texto: `${F[f]}, ${c.nome.toLowerCase()}: falta o desempenho, e a alimentação dele não entra no custo.` });
    if (x.compra.some((q) => q) && !o.protocolos.some((p) => p.fazenda === f && p.categorias.includes(c.id))) r.push({ aba: 'protocolos', texto: `${F[f]}, ${c.nome.toLowerCase()}: há compra e nenhum protocolo sanitário.` });
  }
  if (o.precos.sp.some((v) => !(v > 0))) r.push({ aba: 'precos', texto: 'Falta o preço do boi gordo em São Paulo em algum mês. Sem ele, não há compra nem faturamento no mês.' });
  const semKm = o.precos.mercados.filter((m) => m.km == null && mercadoUsado(o, m) && o.fazendas[m.fazenda][m.categoria].compra.some((q) => q > 0));
  if (semKm.length) r.push({ aba: 'precos', texto: `Falta a distância média de compra: ${semKm.map((m) => `${F[m.fazenda]}, ${CATEGORIAS.find((c) => c.id === m.categoria)!.nome.toLowerCase()}`).join('; ')}. O frete fica zerado.` });
  const usadas = new Set(o.desempenhos.flatMap((d) => calcularDesempenho(d, o).fases.filter((x) => x.dias).map((x) => x.dietaId)));
  for (const d of o.dietas.filter((x) => usadas.has(x.id))) {
    const c = custoDaDieta(d, o.insumos);
    if (Math.abs(c.inclusao - 1) > 0.0005) r.push({ aba: 'dietas', texto: `${F[d.fazenda]}, dieta ${d.nome}: a soma da inclusão dá ${(c.inclusao * 100).toFixed(1).replace('.', ',')}%, e deve dar 100%.` });
    if (c.semMs.length) r.push({ aba: 'insumos', texto: `${F[d.fazenda]}, dieta ${d.nome}: falta a matéria seca de ${c.semMs.join(', ')}.` });
  }
  const semPreco = new Map<FazendaOrcamento, string[]>();
  for (const n of necessidades(o)) if (n.custo == null) semPreco.set(n.fazenda, [...(semPreco.get(n.fazenda) ?? []), n.insumo.nome]);
  for (const [f, v] of semPreco) r.push({ aba: 'insumos', texto: `${F[f]}: ${v.length} ${v.length === 1 ? 'insumo usado está' : 'insumos usados estão'} sem preço (${v.slice(0, 4).join(', ')}${v.length > 4 ? '…' : ''}).` });
  const semMes = o.aplicacoes.filter((a) => !a.meses.length).length;
  if (semMes) r.push({ aba: 'aplicacoes', texto: `${semMes} ${semMes === 1 ? 'aplicação está' : 'aplicações estão'} sem o mês. O custo entra no ano, mas não aparece em nenhum mês.` });
  return r;
}
