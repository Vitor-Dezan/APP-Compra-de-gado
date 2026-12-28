/**
 * Trava de preço e lote finalidade: da compra até a liquidação.
 * Regras do documento "Processo de trava e planejamento de venda".
 */
import { somarDias } from '../compra/datas';

/** Um contrato de boi gordo na B3 tem 330 arrobas. */
export const ARROBAS_POR_CONTRATO = 330;
/** A data lançada é sempre 7 dias após a compra. */
export const DIAS_ATE_LANCAR = 7;
export const DIAS_NOVENTENA = 90;
export const DIAS_RECEBIMENTO = 31;

/* ------------------------------------------------------------- etapa 2: trava */

export interface NecessidadeTrava {
  dataVenda: string;
  /** aaaa-mm: o mês em que a trava precisa vencer */
  mesTrava: string;
  arrobas: number;
  contratosCalculados: number;
  contratosParaExecutar: number;
}

/** `percentual` em fração (0,8 = 80%). */
export function necessidadeTrava(p: { dataLancada: string; dias: number; cabecas: number; arrobasPorCabeca: number; percentual: number }): NecessidadeTrava {
  const dataVenda = somarDias(p.dataLancada, p.dias);
  const arrobas = p.cabecas * p.arrobasPorCabeca;
  const contratosCalculados = arrobas / ARROBAS_POR_CONTRATO;
  return { dataVenda, mesTrava: dataVenda.slice(0, 7), arrobas, contratosCalculados, contratosParaExecutar: Math.round(contratosCalculados * p.percentual) };
}

/** Negativo = falta travar (como na coluna "Contratos Pendentes"). */
export function contratosPendentes(paraExecutar: number, executados: number): number {
  return executados - paraExecutar;
}

/** `base` é percentual do valor travado, em fração. */
export function valorFinalArroba(p: { valorTravado: number; base?: number; bonificacoes?: number; custoOpcao?: number }): number {
  return p.valorTravado * (1 + (p.base ?? 0)) + (p.bonificacoes ?? 0) - (p.custoOpcao ?? 0);
}

/* ------------------------------------------------------- etapa 3: lote finalidade */

export interface FasePlanejada {
  dias: number;
  /** ganho médio diário, kg/cabeça/dia */
  gmd: number;
}

export interface PlanoLote {
  dataEntradaRecria: string;
  pesoEntradaKg: number;
  recria: FasePlanejada;
  engorda: FasePlanejada;
  /** rendimento de carcaça, em fração */
  rc: number;
  cabecas: number;
  /** realizado: quando informado, substitui o projetado e a data de embarque se ajusta */
  engordaReal?: { data?: string; pesoKg?: number };
}

export function projetarLote(p: PlanoLote) {
  const dataEntradaEngorda = p.engordaReal?.data ?? somarDias(p.dataEntradaRecria, p.recria.dias);
  const pesoEntradaEngordaKg = p.engordaReal?.pesoKg ?? p.pesoEntradaKg + p.recria.dias * p.recria.gmd;
  const pesoSaidaKg = pesoEntradaEngordaKg + p.engorda.dias * p.engorda.gmd;
  const arrobasPorCabeca = (pesoSaidaKg * p.rc) / 15;
  const dataEmbarque = somarDias(dataEntradaEngorda, p.engorda.dias);
  const arrobas = arrobasPorCabeca * p.cabecas;
  return {
    dataEntradaEngorda, pesoEntradaEngordaKg, pesoSaidaKg, arrobasPorCabeca, arrobas, dataEmbarque,
    dataRecebimento: somarDias(dataEmbarque, DIAS_RECEBIMENTO),
    contratos: arrobas / ARROBAS_POR_CONTRATO,
  };
}

/** Data em que o lote fica liberado: 90 dias depois da entrada no SISBOV. */
export function noventena(dataSisbov: string, dataEmbarque: string): { liberadoEm: string; atende: boolean } {
  const liberadoEm = somarDias(dataSisbov, DIAS_NOVENTENA);
  return { liberadoEm, atende: dataEmbarque >= liberadoEm };
}

/**
 * Menor preço da arroba que não dá prejuízo. Inclui juros, frete e imposto,
 * que a planilha deixa de fora. Sem custo ou sem arroba devolve null: um ponto
 * de equilíbrio baixo demais não pode servir para decidir a trava.
 */
export function pontoEquilibrio(p: { compra: number; producao: number; juros?: number; frete?: number; comissao?: number; imposto?: number; arrobas: number }): number | null {
  if (!(p.compra > 0) || !(p.producao > 0) || !(p.arrobas > 0)) return null;
  return (p.compra + p.producao + (p.juros ?? 0) + (p.frete ?? 0) + (p.comissao ?? 0)) / (p.arrobas * (1 - (p.imposto ?? 0)));
}

/* ------------------------------------------- etapa 4: conferência e liquidação */

/** Todo derivativo termina no último dia do mês do contrato. */
export function vencimentoTrava(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

export type SituacaoMes = 'casada' | 'rolar' | 'vence_depois';

/** O vencimento da trava deve ser o mesmo mês do embarque previsto. */
export function conferirMes(mesVencimento: string, dataEmbarque: string): SituacaoMes {
  const mes = dataEmbarque.slice(0, 7);
  return mes === mesVencimento ? 'casada' : mes > mesVencimento ? 'rolar' : 'vence_depois';
}

/** Resultado do NDF. Negativo = o mercado subiu; deve ser lido junto com a venda física. */
export function resultadoNDF(valorTravado: number, precoLiquidacao: number, contratos: number): number {
  return (valorTravado - precoLiquidacao) * contratos * ARROBAS_POR_CONTRATO;
}
