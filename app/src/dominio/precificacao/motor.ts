/**
 * Motor de cálculo da Formação de Preço – Compra de Gado 2027.
 *
 * Porte em TypeScript das funções `calcular`, `desempenhoDe`, `margemPadrao`,
 * `custosDia` e do objeto `BASE_PADRAO` da calculadora "Formação de Preço 2027".
 * A ordem das operações é mantida igual à original para que o resultado em
 * ponto flutuante seja idêntico (ver motor.test.ts, que compara com a cópia
 * literal em __referencia__/motor-original.js).
 */
import basePadrao from './base-padrao-2027.json';

export type FazendaId = 'Verde' | 'Serrinha' | 'JB';
export type CategoriaCalculadora =
  | 'Macho'
  | 'Macho Nelore'
  | 'Macho Composto'
  | 'Angus Macho'
  | 'Angus'
  | 'Fêmea';
export type RacaCalculadora = 'Nelore' | 'Cruzado' | 'Angus';
export type SexoCalculadora = 'Macho inteiro' | 'Macho castrado' | 'Fêmea';

export interface PremissasGerais {
  kgArroba: number;
  kgCarcaca: number;
  margemMes: number;
  diasMes: number;
  carretaBase: number;
  carretaPorArroba: number;
  diasAteCompra: number;
  juros: number;
}
export interface RegraManejo {
  pesoAlvo: number;
  diasEngorda: number;
}
export interface DesempenhoFaixa {
  cab: number;
  cabRecria: number;
  gmdR: number;
  consR: number;
  gmdE: number;
  consE: number;
  rc: number;
}
export interface DesempenhoMedio extends DesempenhoFaixa {
  dietaR: number;
  dietaE: number;
  fonte?: string;
}
export interface PremissasFazenda {
  indiretos: number;
  mortalidade: number;
  manejo: number;
  cabMacho: number;
  cabAngus: number;
  diariaMacho: number;
  diariaAngus: number;
  sanitario: number;
  recepcao: number;
  quebra: number;
  imposto: number;
  /** R$ por km por carreta */
  frete: number;
}
export interface BasePremissas {
  geral: PremissasGerais;
  regras: Record<string, RegraManejo>;
  racas: Record<string, { agio: number }>;
  /** chave "Fazenda|Categoria" */
  desempenho: Record<string, DesempenhoMedio>;
  /** chave "Fazenda|Categoria|@" */
  faixas: Record<string, DesempenhoFaixa>;
  /** chave "Fazenda|Categoria" → { a5: 0.15, ... } */
  margens: Record<string, Record<string, number>>;
  fazendas: Record<string, PremissasFazenda>;
}

export const BASE_PADRAO: BasePremissas = { ...basePadrao } as BasePremissas;

/** Troca as premissas em uso (no app publicado elas vêm do banco, depois do login). */
export function usarPremissas(b: BasePremissas) {
  Object.assign(BASE_PADRAO, b);
}

export const FAZENDAS: { id: FazendaId; nome: string; curto: string }[] = [
  { id: 'Verde', nome: 'Fazenda Verde', curto: 'Verde' },
  { id: 'Serrinha', nome: 'Fazenda Serrinha', curto: 'Serrinha' },
  { id: 'JB', nome: 'Fazenda Jotabasso', curto: 'Jotabasso' },
];

export function nomeFazenda(id: string): string {
  return FAZENDAS.find((f) => f.id === id)?.nome ?? id;
}

/** Simulador V7, tabela de apoio: raça × sexo → categoria da calculadora */
const REGRAS_COMBINACAO: Record<string, CategoriaCalculadora> = {
  'Nelore|Macho inteiro': 'Macho Nelore',
  'Nelore|Macho castrado': 'Macho Nelore',
  'Nelore|Fêmea': 'Fêmea',
  'Cruzado|Macho inteiro': 'Macho Composto',
  'Cruzado|Macho castrado': 'Macho Composto',
  'Cruzado|Fêmea': 'Fêmea',
  'Angus|Macho inteiro': 'Angus Macho',
  'Angus|Macho castrado': 'Angus',
  'Angus|Fêmea': 'Angus',
};

export function regraDe(raca: string, sexo: string): CategoriaCalculadora | null {
  return REGRAS_COMBINACAO[raca + '|' + sexo] ?? null;
}

/** ROUND do Excel (meio para longe do zero) */
export function arred(x: number): number {
  return (x < 0 ? -1 : 1) * Math.round(Math.abs(x));
}

const fmtNum0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
function fmtPctTxt(n: number): string {
  return (n * 100).toFixed(2).replace('.', ',') + '%';
}

export interface CustosDia {
  cab: number;
  diariaMedia: number;
  indireto: number;
  mortalidade: number;
  manejo: number;
}

/** Premissas!K:O — custo anual ÷ cabeças movimentadas ÷ diária média */
export function custosDia(f: PremissasFazenda): CustosDia {
  const k = (f.cabMacho || 0) + (f.cabAngus || 0);
  const l = k ? (f.cabMacho * f.diariaMacho + f.cabAngus * f.diariaAngus) / k : 0;
  const ok = k && l;
  return {
    cab: k,
    diariaMedia: l,
    indireto: ok ? f.indiretos / k / l : 0,
    mortalidade: ok ? f.mortalidade / k / l : 0,
    manejo: ok ? f.manejo / k / l : 0,
  };
}

export function cabecasPadrao(B: BasePremissas, arroba: number): number {
  return arred(B.geral.carretaBase - B.geral.carretaPorArroba * arroba);
}

export interface Desempenho {
  gmdR: number;
  consR: number;
  gmdE: number;
  consE: number;
  rc: number;
  dietaR: number;
  dietaE: number;
  faixa: number | null;
  fonte: string;
}

/** Desempenho pela faixa de @ de CHEGADA; sem a faixa, média fazenda × categoria. */
export function desempenhoDe(
  B: BasePremissas,
  fazenda: string,
  regra: string,
  arrobaChegada: number,
): Desempenho | null {
  const D = B.desempenho[fazenda + '|' + regra];
  if (!D) return null;
  const faixa = arred(arrobaChegada);
  const FX = B.faixas[fazenda + '|' + regra + '|' + faixa];
  const P = FX || D;
  return {
    gmdR: P.gmdR,
    consR: P.consR,
    gmdE: P.gmdE,
    consE: P.consE,
    rc: P.rc,
    dietaR: D.dietaR,
    dietaE: D.dietaE,
    faixa: FX ? faixa : null,
    fonte: FX
      ? 'Histórico da faixa de ' + faixa + ' @ de chegada (' + fmtNum0.format(FX.cab) + ' cab.)'
      : 'Média ' + nomeFazenda(fazenda) + ' · ' + regra + ' — ' + (D.fonte || 'premissa'),
  };
}

/** Premissas Margem: fazenda × categoria × @ de compra; fora da tabela, margem ao mês × dias ÷ 30,4 */
export function margemPadrao(
  B: BasePremissas,
  fazenda: string,
  regra: string,
  arroba: number,
  dias: number,
): { valor: number; fonte: string } {
  const g = B.geral;
  const mt = B.margens[fazenda + '|' + regra];
  const a = arred(arroba);
  const v = mt ? mt['a' + a] : undefined;
  if (typeof v === 'number') {
    return { valor: v, fonte: 'Premissa ' + nomeFazenda(fazenda) + ' · ' + regra + ' · ' + a + ' @' };
  }
  return {
    valor: (g.margemMes * dias) / (g.diasMes || 30.4),
    fonte:
      fmtPctTxt(g.margemMes) +
      ' ao mês × (' +
      dias +
      ' dias ÷ ' +
      String(g.diasMes || 30.4).replace('.', ',') +
      ')',
  };
}

export interface EntradaCalculo {
  fazenda: string;
  /** categoria da calculadora (Macho Nelore, Angus, Fêmea...) */
  regra: string;
  /** @ de compra (peso vivo ÷ 30) */
  arroba: number;
  /** preço da @ na B3 */
  b3: number;
  /** ágio/bonificação (fração, ex.: 0,15) */
  agio: number;
  /** null/undefined = usa a premissa de margem */
  margem?: number | null;
  /** comissão em R$/@ comprada */
  comissao: number;
  km: number;
  /** cabeças por carreta */
  cab: number;
}

export interface ResultadoCalculo {
  fazenda: string;
  regra: string;
  arroba: number;
  b3: number;
  agio: number;
  comissao: number;
  km: number;
  cab: number;
  pesoCompra: number;
  pesoChegada: number;
  arrobaChegada: number;
  quebra: number;
  pesoAlvo: number;
  diasRecria: number;
  pesoEngorda: number;
  diasEngorda: number;
  pesoAbate: number;
  dias: number;
  arrobaAbate: number;
  rc: number;
  gmdR: number;
  gmdE: number;
  consR: number;
  consE: number;
  dietaR: number;
  dietaE: number;
  faixaDesempenho: number | null;
  fonteDesempenho: string;
  custoRecria: number;
  custoEngorda: number;
  custoIndireto: number;
  custoSanit: number;
  custoMort: number;
  custoManejo: number;
  custoProducao: number;
  diaria: number;
  arrobaProduzida: number;
  custoArrobaProd: number;
  margemAuto: number;
  margemFonte: string;
  margem: number;
  margemMes: number;
  venda: number;
  receita: number;
  imposto: number;
  impostoPct: number;
  metaLucro: number;
  taxaFrete: number;
  fretePorArroba: number;
  equilibrio: number;
  valorMax: number;
  valorKg: number;
  valorCab: number;
  relacao: number;
  custoTotalArroba: number;
  jurosMes: number;
  jurosCab: number;
  jurosArroba: number;
  custoTotalCab: number;
  lucroAntes: number;
  lucroLiq: number;
  margemLiq: number;
  margemLiqMes: number;
}

export function calcular(B: BasePremissas, i: EntradaCalculo): ResultadoCalculo | null {
  const g = B.geral;
  const R = B.regras[i.regra];
  const F = B.fazendas[i.fazenda];
  if (!R || !F || !B.desempenho[i.fazenda + '|' + i.regra]) return null;
  const cd = custosDia(F);

  const pesoCompra = i.arroba * g.kgArroba;
  const pesoChegada = pesoCompra * (1 - F.quebra);
  const arrobaChegada = pesoChegada / g.kgArroba;
  const D = desempenhoDe(B, i.fazenda, i.regra, arrobaChegada)!;
  const diasRecria = Math.max(0, arred((R.pesoAlvo - pesoChegada) / D.gmdR));
  const pesoEngorda = Math.max(pesoChegada, R.pesoAlvo);
  const diasEngorda = R.diasEngorda;
  const pesoAbate = pesoEngorda + D.gmdE * diasEngorda;
  const dias = diasRecria + diasEngorda;
  const arrobaAbate = (pesoAbate * D.rc) / g.kgCarcaca;

  const custoRecria = diasRecria * ((pesoChegada + pesoEngorda) / 2) * D.consR * D.dietaR;
  const custoEngorda = diasEngorda * ((pesoEngorda + pesoAbate) / 2) * D.consE * D.dietaE;
  const custoIndireto = dias * cd.indireto;
  const custoSanit = dias * F.sanitario + F.recepcao;
  const custoMort = dias * cd.mortalidade;
  const custoManejo = dias * cd.manejo;
  const custoProducao = custoRecria + custoEngorda + custoIndireto + custoSanit + custoMort + custoManejo;
  const arrobaProduzida = arrobaAbate - arrobaChegada;

  const diasMes = g.diasMes || 30.4;
  const mp = margemPadrao(B, i.fazenda, i.regra, i.arroba, dias);
  const margemAuto = mp.valor;
  const margem = i.margem === null || i.margem === undefined ? margemAuto : i.margem;
  const venda = i.b3 * (1 + i.agio);
  const receita = venda * arrobaAbate;
  const imposto = receita * F.imposto;
  const metaLucro = margem * (receita - imposto);
  const fretePorArroba = i.cab > 0 ? (i.km * F.frete) / i.cab / i.arroba : 0;
  const semMargem = receita - imposto - custoProducao - i.comissao * i.arroba - fretePorArroba * i.arroba;
  const valorMax = arred((semMargem - metaLucro) / i.arroba);
  const valorCab = valorMax * i.arroba;

  // Simulador C55:C61 — juros de captação sobre a compra, capitalizados pelos dias na fazenda
  const jurosMes = g.juros || 0;
  const jurosCab = valorCab * (Math.pow(1 + jurosMes, dias / diasMes) - 1);
  const receitaLiq = receita - imposto;
  const lucroAntes =
    receitaLiq - (valorCab + i.comissao * i.arroba + fretePorArroba * i.arroba + custoProducao);
  const lucroLiq = lucroAntes - jurosCab;
  const margemLiq = receitaLiq ? lucroLiq / receitaLiq : 0;

  return {
    fazenda: i.fazenda,
    regra: i.regra,
    arroba: i.arroba,
    b3: i.b3,
    agio: i.agio,
    comissao: i.comissao,
    km: i.km,
    cab: i.cab,
    pesoCompra,
    pesoChegada,
    arrobaChegada,
    quebra: F.quebra,
    pesoAlvo: R.pesoAlvo,
    diasRecria,
    pesoEngorda,
    diasEngorda,
    pesoAbate,
    dias,
    arrobaAbate,
    rc: D.rc,
    gmdR: D.gmdR,
    gmdE: D.gmdE,
    consR: D.consR,
    consE: D.consE,
    dietaR: D.dietaR,
    dietaE: D.dietaE,
    faixaDesempenho: D.faixa,
    fonteDesempenho: D.fonte,
    custoRecria,
    custoEngorda,
    custoIndireto,
    custoSanit,
    custoMort,
    custoManejo,
    custoProducao,
    diaria: dias ? custoProducao / dias : 0,
    arrobaProduzida,
    custoArrobaProd: arrobaProduzida ? custoProducao / arrobaProduzida : 0,
    margemAuto,
    margemFonte: mp.fonte,
    margem,
    margemMes: dias ? margem / (dias / diasMes) : 0,
    venda,
    receita,
    imposto,
    impostoPct: F.imposto,
    metaLucro,
    taxaFrete: F.frete,
    fretePorArroba,
    // Simulador C47 = (custo de produção + valor por cabeça) ÷ @ de abate
    equilibrio: arrobaAbate ? (custoProducao + valorCab) / arrobaAbate : 0,
    valorMax,
    valorKg: valorMax / g.kgArroba,
    valorCab,
    relacao: venda ? valorMax / venda : 0,
    custoTotalArroba: valorMax + i.comissao + fretePorArroba,
    jurosMes,
    jurosCab,
    jurosArroba: i.arroba ? jurosCab / i.arroba : 0,
    custoTotalCab:
      valorCab + i.comissao * i.arroba + fretePorArroba * i.arroba + custoProducao + jurosCab,
    lucroAntes,
    lucroLiq,
    margemLiq,
    margemLiqMes: dias ? margemLiq / (dias / diasMes) : 0,
  };
}
