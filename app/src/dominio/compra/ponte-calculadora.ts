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
  /** margem líquida projetada pagando o valor negociado (mesma conta do Simulador) */
  margemComNegociado: number | null;
  acimaDoMaximo: boolean;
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
    return { categoria, resultado: null, valorMaximo: null, margemComNegociado: null, acimaDoMaximo: false };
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
    return { categoria, resultado: null, valorMaximo: null, margemComNegociado: null, acimaDoMaximo: false };
  }
  let margemComNegociado: number | null = null;
  const neg = item.valorArrobaNegociado;
  if (neg != null && neg > 0) {
    const receitaLiq = resultado.receita - resultado.imposto;
    const custo =
      neg * resultado.arroba +
      resultado.comissao * resultado.arroba +
      resultado.fretePorArroba * resultado.arroba +
      resultado.custoProducao;
    const juros =
      neg * resultado.arroba *
      (Math.pow(1 + resultado.jurosMes, resultado.dias / (B.geral.diasMes || 30.4)) - 1);
    margemComNegociado = receitaLiq ? (receitaLiq - custo - juros) / receitaLiq : null;
  }
  return {
    categoria,
    resultado,
    valorMaximo: resultado.valorMax,
    margemComNegociado,
    acimaDoMaximo: neg != null && neg > resultado.valorMax,
  };
}
