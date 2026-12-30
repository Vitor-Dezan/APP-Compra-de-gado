/**
 * Acumulador de venda e fence de baixa com KI na call vendida: as contas do
 * dia, feitas com o fechamento da B3 que o robô traz depois do pregão.
 */
import type { Carimbo } from '../compra/tipos';
import { pregoesEntre } from '../calendario';
import { vencimentoTrava } from './trava';
import type { Trava } from './plataforma';

export interface PrecoB3 { ultimo?: number; ajuste?: number; minimo?: number; maximo?: number }
/** Um pregão: id = data. */
export interface FechamentoB3 extends Partial<Carimbo> { id: string; contratos: Record<string, PrecoB3> }

const LETRAS = 'FGHJKMNQUVXZ';
/** "2027-01" → "BGIF27" */
export const codigoB3 = (mes: string) => `BGI${LETRAS[Number(mes.slice(5, 7)) - 1]}${mes.slice(2, 4)}`;
export const fechamentoDe = (t: Pick<Trava, 'fechamento'>, p: PrecoB3) => (t.fechamento === 'ultimo' ? p.ultimo ?? p.ajuste : p.ajuste ?? p.ultimo);

/* ------------------------------------------------------------- acumulador */

export const ehAcumulador = (t: Trava) => t.ferramenta === 'acumulador' && !!t.inicio && !!t.expiracao && !!t.gatilho && !!t.porDia;
export type EfeitoDia = 'dobra' | 'simples' | 'zero' | 'falta' | 'espera';
export interface DiaAcumulado { data: string; preco?: number; efeito: EfeitoDia; contratos: number; total: number }

/** Acima do preço de fixação dobra; entre o gatilho e ele, uma porção; no gatilho ou abaixo, nada. */
export const porcoesDoDia = (p: number, fixacao: number, gatilho: number) => (p > fixacao ? 2 : p > gatilho ? 1 : 0);

const redondo = (n: number) => Math.round(n * 1e6) / 1e6;
export function acumular(t: Trava, fechamentos: FechamentoB3[], hoje: string) {
  const codigo = codigoB3(t.mesVencimento);
  const precos = new Map(fechamentos.map((f) => [f.id, f.contratos[codigo]]));
  const datas = pregoesEntre(t.inicio!, t.expiracao!);
  let total = 0;
  const dias: DiaAcumulado[] = datas.filter((d) => d <= hoje).map((data) => {
    const b3 = precos.get(data);
    const preco = b3 && fechamentoDe(t, b3);
    if (preco == null) return { data, efeito: data < hoje ? 'falta' : 'espera', contratos: 0, total };
    const n = porcoesDoDia(preco, t.valorTravado, t.gatilho!);
    const contratos = n * t.porDia!;
    total = redondo(total + contratos);
    return { data, preco, efeito: n === 2 ? 'dobra' : n ? 'simples' : 'zero', contratos, total };
  });
  const quantos = (e: EfeitoDia) => dias.filter((d) => d.efeito === e).length;
  const restam = datas.length - quantos('dobra') - quantos('simples') - quantos('zero');
  return {
    codigo, dias, contratos: total, pregoes: datas.length, restam, maximo: redondo(2 * t.porDia! * datas.length),
    /** até onde ainda pode ir, com dobra em todos os pregões que faltam */
    podeChegar: redondo(total + 2 * t.porDia! * restam),
    dobra: quantos('dobra'), simples: quantos('simples'), zero: quantos('zero'), faltam: dias.filter((d) => d.efeito === 'falta').map((d) => d.data),
    correndo: hoje < t.expiracao! || dias.at(-1)?.efeito === 'espera',
  };
}

/* ------------------------------------------- fence de baixa com KI na call */

export const ehFenceKI = (t: Trava) => t.ferramenta === 'knockin' && !!t.call && !!t.barreira;
export const fimDaTrava = (t: Trava) => t.expiracao ?? vencimentoTrava(t.mesVencimento);

/** Primeiro pregão em que a máxima chegou na barreira. Tocou uma vez, vale até o fim. */
export function toqueDaBarreira(t: Trava, fechamentos: FechamentoB3[]): string | undefined {
  if (!ehFenceKI(t)) return undefined;
  const codigo = codigoB3(t.mesVencimento);
  return fechamentos.filter((f) => f.id >= (t.inicio ?? t.data) && f.id <= fimDaTrava(t))
    .filter((f) => { const p = f.contratos[codigo]; return Math.max(p?.maximo ?? 0, p?.ultimo ?? 0) >= t.barreira!; })
    .map((f) => f.id).sort()[0];
}
/** Ajuste por @: a put paga a queda; a call vendida só existe depois do toque. */
export const ajusteFence = (t: Pick<Trava, 'valorTravado' | 'call'>, preco: number, tocou: boolean) =>
  (preco < t.valorTravado ? t.valorTravado - preco : tocou && preco > t.call! ? t.call! - preco : 0);
/** Preço que o produtor recebe por @, sem base, bônus e custo. */
export const precoFence = (t: Pick<Trava, 'valorTravado' | 'call'>, preco: number, tocou: boolean) => preco + ajusteFence(t, preco, tocou);

/** Pregões da vida da trava, até ontem, que ainda não têm fechamento guardado. */
export function pregoesSemFechamento(t: Trava, fechamentos: FechamentoB3[], hoje: string): string[] {
  const codigo = codigoB3(t.mesVencimento);
  const tem = new Set(fechamentos.filter((f) => f.contratos[codigo]).map((f) => f.id));
  const fim = fimDaTrava(t);
  return pregoesEntre(t.inicio ?? t.data, fim < hoje ? fim : hoje).filter((d) => d < hoje && !tem.has(d));
}

/** O que os fechamentos dizem de cada trava. Não fica gravado: é refeito a cada abertura. */
export function comFechamentos(t: Trava, fechamentos: FechamentoB3[], hoje: string): Trava {
  if (ehAcumulador(t)) { const a = acumular(t, fechamentos, hoje); return { ...t, acumulado: a.contratos, acumulando: a.correndo }; }
  const tocouEm = toqueDaBarreira(t, fechamentos);
  return tocouEm ? { ...t, tocouEm } : t;
}

/** O que falta ou não fecha nos campos do derivativo. */
export function validarDerivativo(t: Trava): string[] {
  const e: string[] = [];
  if (t.ferramenta === 'acumulador') {
    if (!t.inicio || !t.expiracao) e.push('Informe o primeiro e o último pregão do acumulador.');
    else if (t.expiracao < t.inicio) e.push('O último pregão não pode ser antes do primeiro.');
    if (!t.gatilho) e.push('Informe o gatilho.');
    else if (t.gatilho >= t.valorTravado) e.push('O gatilho precisa ser menor que o preço de fixação.');
    if (!(t.porDia! > 0)) e.push('Informe quantos contratos por pregão.');
  }
  if (t.ferramenta === 'knockin') {
    if (!t.call || !t.barreira) e.push('Informe a call vendida e a barreira.');
    else {
      if (t.call <= t.valorTravado) e.push('A call precisa ser maior que a put.');
      if (t.barreira <= t.call) e.push('A barreira precisa ficar acima da call.');
    }
    if (t.expiracao && t.expiracao < t.data) e.push('A expiração não pode ser antes da negociação.');
  }
  return e;
}
