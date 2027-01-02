/**
 * Orçamento, preços: o boi gordo de São Paulo manda em tudo. Dele saem a venda
 * (base do estado e bônus), a compra (ágio) e quanto dá para pagar por animal,
 * com a mesma conta da calculadora e o desempenho deste orçamento.
 */
import { arred, cabecasPadrao, calcular, custosDia, margemPadrao, type BasePremissas } from '../precificacao/motor';
import { codigoB3, type FechamentoB3 } from '../venda/derivativo';
import { calcularDesempenho, type OrcamentoCompleto } from './plano';
import type { Mercado, Precos } from './mercado';
import { mesDoAno, type FazendaOrcamento } from './rebanho';

/** R$/@ inteiro, como na planilha */
export const precoVenda = (p: Precos, m: Mercado, mes: number) => (p.sp[mes] > 0 ? arred((p.sp[mes] + m.base) * (1 + m.bonus)) : 0);
export const precoCompra = (p: Precos, m: Mercado, mes: number) => (p.sp[mes] > 0 ? arred((p.sp[mes] + m.base) * (1 + m.agio)) : 0);

export interface PontoB3 { preco: number; origem: 'ano' | 'anterior' | 'media'; data?: string }
/**
 * Preço da B3 para cada mês do ano, pelo último fechamento. Mês que ainda não
 * negocia usa o mesmo mês do ano anterior; sem ele, a média dos que têm preço.
 */
export function curvaB3(fechamentos: FechamentoB3[], ano: number): (PontoB3 | undefined)[] {
  const ordem = [...fechamentos].sort((a, b) => b.id.localeCompare(a.id));
  const ultimo = (codigo: string) => { for (const f of ordem) { const p = f.contratos[codigo], v = p?.ajuste ?? p?.ultimo; if (v) return { preco: v, data: f.id }; } return undefined; };
  const r = Array.from({ length: 12 }, (_, i): PontoB3 | undefined => {
    const a = ultimo(codigoB3(mesDoAno(ano, i)));
    if (a) return { ...a, origem: 'ano' };
    const b = ultimo(codigoB3(mesDoAno(ano - 1, i)));
    return b && { ...b, origem: 'anterior' };
  });
  const tem = r.filter((x) => x !== undefined);
  return tem.length ? r.map((x) => x ?? { preco: Math.round((tem.reduce((s, y) => s + y.preco, 0) / tem.length) * 100) / 100, origem: 'media' }) : r;
}

export interface ContaCabeca {
  /** @ pagas na compra (antes da quebra) e vendidas no abate */
  arrobaCompra: number; arrobaVenda: number; dias: number; mesVenda: number;
  compraArroba: number; vendaArroba: number;
  compra: number; frete: number; comissao: number; alimentacao: number; outros: number; imposto: number; receita: number; resultado: number;
  /** meta de margem da calculadora e a que sobra pagando o preço orçado */
  meta: number; margem: number;
  /** R$/@ máximo com o desempenho do orçamento, e o da calculadora */
  maximo: number; maximoCalculadora?: number;
}

/**
 * Animal comprado no mês: vende depois dos dias de fazenda, pelo preço do mês
 * do abate. Se passar de dezembro, vale o mesmo mês deste ano.
 */
export function contaPorCabeca(o: OrcamentoCompleto, B: BasePremissas, m: Mercado, mes: number): ContaCabeca | null {
  const d = o.desempenhos.find((x) => x.fazenda === m.fazenda && x.categoria === m.categoria);
  const F = B.fazendas[m.fazenda], p = o.precos;
  if (!d || !F) return null;
  const c = calcularDesempenho(d, o);
  if (!c.dias || !(d.pesoInicial > 0) || m.quebra >= 1) return null;
  const arrobaCompra = d.pesoInicial / B.geral.kgArroba / (1 - m.quebra);
  const mesVenda = (mes + Math.round(c.dias / 30)) % 12;
  const compraArroba = precoCompra(p, m, mes), vendaArroba = precoVenda(p, m, mesVenda);
  if (!compraArroba || !vendaArroba) return null;
  const dia = custosDia(F), cab = m.cabCarreta || cabecasPadrao(B, arrobaCompra);
  const frete = cab > 0 ? ((m.km ?? 0) * (m.rsKm ?? F.frete)) / cab : 0;
  const comissao = (m.comissao ?? 0) * arrobaCompra;
  const outros = c.dias * (dia.indireto + dia.mortalidade + dia.manejo + F.sanitario) + F.recepcao;
  const receita = vendaArroba * c.arrobas, imposto = receita * F.imposto, liquida = receita - imposto;
  const meta = margemPadrao(B, m.fazenda, m.regra, arrobaCompra, c.dias).valor;
  const compra = compraArroba * arrobaCompra;
  const antesDaCompra = liquida - c.custo - outros - comissao - frete;
  const resultado = antesDaCompra - compra;
  return {
    arrobaCompra, arrobaVenda: c.arrobas, dias: c.dias, mesVenda, compraArroba, vendaArroba, compra, frete, comissao, alimentacao: c.custo, outros, imposto, receita, resultado,
    meta, margem: resultado / liquida, maximo: arred((antesDaCompra - meta * liquida) / arrobaCompra),
    maximoCalculadora: calcular(B, { fazenda: m.fazenda, regra: m.regra, arroba: arrobaCompra, b3: p.sp[mesVenda] + m.base, agio: m.bonus, comissao: m.comissao ?? 0, km: m.km ?? 0, cab })?.valorMax,
  };
}

/** Média do ano, pesada pelas cabeças compradas em cada mês. */
export function contaDoAno(o: OrcamentoCompleto, B: BasePremissas, m: Mercado): ContaCabeca | null {
  const compra = o.fazendas[m.fazenda][m.categoria].compra, houve = compra.some((q) => q > 0);
  const v = compra.flatMap((q, i) => { const c = houve && !q ? null : contaPorCabeca(o, B, m, i); return c ? [{ c, q: houve ? q : 1 }] : []; });
  const total = v.reduce((s, x) => s + x.q, 0);
  if (!total) return null;
  const r = { ...v[0].c };
  for (const k of Object.keys(r) as (keyof ContaCabeca)[]) if (k !== 'mesVenda') r[k] = v.reduce((s, x) => s + (x.c[k] ?? 0) * x.q, 0) / total;
  const liquida = r.receita - r.imposto;
  return { ...r, margem: liquida ? r.resultado / liquida : 0, maximoCalculadora: v.every((x) => x.c.maximoCalculadora != null) ? r.maximoCalculadora : undefined };
}

export interface GadoMes { faturamento: number; compra: number; frete: number; comissao: number }
/** Compra e venda de gado em cada mês, na data em que acontecem. */
export function gadoPorMes(o: OrcamentoCompleto, B: BasePremissas, fazendas: readonly FazendaOrcamento[]): GadoMes[] {
  const r = Array.from({ length: 12 }, (): GadoMes => ({ faturamento: 0, compra: 0, frete: 0, comissao: 0 }));
  for (const m of o.precos.mercados.filter((x) => fazendas.includes(x.fazenda))) {
    const d = o.desempenhos.find((x) => x.fazenda === m.fazenda && x.categoria === m.categoria), F = B.fazendas[m.fazenda];
    if (!d || !F) continue;
    const arrobaCompra = d.pesoInicial / B.geral.kgArroba / (1 - m.quebra), arrobaVenda = calcularDesempenho(d, o).arrobas;
    const cab = m.cabCarreta || cabecasPadrao(B, arrobaCompra), x = o.fazendas[m.fazenda][m.categoria];
    r.forEach((s, i) => {
      s.faturamento += x.abate[i] * arrobaVenda * precoVenda(o.precos, m, i);
      s.compra += x.compra[i] * arrobaCompra * precoCompra(o.precos, m, i);
      s.comissao += x.compra[i] * arrobaCompra * (m.comissao ?? 0);
      if (cab > 0) s.frete += (x.compra[i] * (m.km ?? 0) * (m.rsKm ?? F.frete)) / cab;
    });
  }
  return r;
}
