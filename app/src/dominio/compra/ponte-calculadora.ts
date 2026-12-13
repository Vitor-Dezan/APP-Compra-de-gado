/**
 * Liga uma linha da oportunidade à calculadora de Formação de Preço:
 * categoria da GTA (sexo) + raça → categoria da calculadora → valor máximo R$/@.
 */
import {
  calcular,
  regraDe,
  type BasePremissas,
  type ResultadoCalculo,
  type SexoCalculadora,
} from '../precificacao/motor';
import type { CategoriaGTA, ItemOportunidade, Raca } from './tipos';

export function sexoCalculadora(cat: CategoriaGTA, castrado?: boolean): SexoCalculadora {
  if (cat.sexo === 'F') return 'Fêmea';
  return castrado ? 'Macho castrado' : 'Macho inteiro';
}

export function categoriaCalculadora(cat: CategoriaGTA, raca: Raca, castrado?: boolean) {
  return regraDe(raca.racaCalculadora, sexoCalculadora(cat, castrado));
}

export interface ParametrosCotacao {
  fazendaId: string;
  precoB3: number;
  /** comissão em R$/@ comprada */
  comissaoPorArroba: number;
  distanciaKm: number;
  cabecasPorCarreta: number;
}

export interface CotacaoLinha {
  categoria: string | null;
  resultado: ResultadoCalculo | null;
  valorMaximo: number | null;
  /** margem projetada pagando o valor negociado (sem juros, mesma base da meta) */
  margemComNegociado: number | null;
  /** margem projetada pagando o R$/@ de referência (sem juros) */
  margemComReferencia: number | null;
  acimaDoMaximo: boolean;
}

/**
 * Margem projetada pagando `valorArroba` R$/@, SEM juros de captação: a mesma
 * base da meta de margem da calculadora (pagar o valor máximo ≈ meta).
 * (receita − imposto − compra − comissão − frete − custo de produção) ÷ (receita − imposto)
 */
export function margemSemJuros(r: ResultadoCalculo, valorArroba: number | undefined): number | null {
  if (!(valorArroba != null && valorArroba > 0)) return null;
  const receitaLiq = r.receita - r.imposto;
  if (!receitaLiq) return null;
  const custo = (valorArroba + r.comissao + r.fretePorArroba) * r.arroba + r.custoProducao;
  return (receitaLiq - custo) / receitaLiq;
}

/**
 * Valor máximo da calculadora para a linha, usando a @ média (peso vivo ÷ 30),
 * e a margem projetada se pagarmos o valor negociado.
 */
export function cotarLinha(
  B: BasePremissas,
  item: ItemOportunidade,
  arrobaMediaCompra: number,
  cat: CategoriaGTA,
  raca: Raca,
  p: ParametrosCotacao,
): CotacaoLinha {
  const categoria = categoriaCalculadora(cat, raca, item.castrado);
  if (!categoria || !(arrobaMediaCompra > 0) || !(p.precoB3 > 0)) {
    return { categoria, resultado: null, valorMaximo: null, margemComNegociado: null, margemComReferencia: null, acimaDoMaximo: false };
  }
  const agio = B.racas[raca.racaCalculadora]?.agio ?? 0;
  const resultado = calcular(B, {
    fazenda: p.fazendaId,
    regra: categoria,
    arroba: arrobaMediaCompra,
    b3: p.precoB3,
    agio,
    margem: null,
    comissao: p.comissaoPorArroba,
    km: p.distanciaKm,
    cab: p.cabecasPorCarreta,
  });
  if (!resultado) {
    return { categoria, resultado: null, valorMaximo: null, margemComNegociado: null, margemComReferencia: null, acimaDoMaximo: false };
  }
  const neg = item.valorArrobaNegociado;
  return {
    categoria,
    resultado,
    valorMaximo: resultado.valorMax,
    margemComNegociado: margemSemJuros(resultado, neg),
    margemComReferencia: margemSemJuros(resultado, item.valorArrobaReferencia),
    acimaDoMaximo: neg != null && neg > resultado.valorMax,
  };
}
