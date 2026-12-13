/**
 * Regras da negociação de compra (homologação AgriX, item 4.3).
 * A negociação não redigita nada: quantidades, @, valores, frete, comissão e
 * condição de pagamento vêm da oportunidade; dados bancários e testemunhas vêm
 * do cadastro do SAP. Aqui só se calcula o que a tela mostra e o que bloqueia
 * a aprovação.
 */
import { animaisAtivos, gerarParcelas } from './calculos';
import type { AnimalPesado, CondicaoPagamento, Negociacao, Oportunidade, Parcela } from './tipos';
import { aprovacaoGestorValida, type VisaoOportunidade } from './visao-oportunidade';

export interface LinhaResumoNegociacao {
  itemId: string;
  categoriaGTA: string;
  raca: string;
  carga?: number;
  quantidade: number;
  pesoMedioKg: number;
  arrobas: number;
  valorArroba: number;
  valor: number;
  senar: number;
}

export interface ResumoNegociacao {
  /** quantidade negociada (cabeças) */
  quantidade: number;
  valorPorAnimal: number;
  /** valor total da compra (valor dos animais, pago ao fornecedor) */
  valorTotal: number;
  /** preço por @ = Média Valor Negociado da oportunidade */
  precoArroba: number;
  totalArrobas: number;
  pesoMedioArrobas: number;
  /** peso médio inicial (kg): da pesagem na origem, ou o estimado */
  pesoMedioInicialKg: number;
  pesado: boolean;
  freteTotal: number;
  fretePorCabeca: number;
  fretePorArroba: number;
  /** nº de cargas (carretas) pesadas no mapa */
  cargas: number;
  comissaoTotal: number;
  comissaoPorCabeca: number;
  senarTotal: number;
  outrosCustos: number;
  custoTotalReal: number;
  valorTotalArroba: number;
  linhas: LinhaResumoNegociacao[];
}

export function resumoNegociacao(op: Oportunidade, v: VisaoOportunidade, animais: AnimalPesado[]): ResumoNegociacao {
  const ind = v.indicadores;
  const linhas = op.itens.map((it, k) => {
    const c = v.linhas[k].calculo;
    return {
      itemId: it.id,
      categoriaGTA: it.categoriaGTA,
      raca: it.raca,
      carga: it.carga,
      quantidade: c.quantidade,
      pesoMedioKg: c.pesoMedioKg,
      arrobas: c.arrobas,
      valorArroba: c.valorArroba,
      valor: c.valor,
      senar: c.senar,
    };
  });
  const pesoTotal = v.linhas.reduce((s, l) => s + l.calculo.pesoVivoTotal, 0);
  const ativos = animaisAtivos(animais);
  const cargas = new Set(ativos.map((a) => a.carga)).size || new Set(op.itens.map((i) => i.carga).filter((c) => c != null)).size;
  return {
    quantidade: ind.cabecas,
    valorPorAnimal: ind.valorPorAnimal,
    valorTotal: ind.valorAnimais,
    precoArroba: ind.mediaValorNegociado,
    totalArrobas: ind.totalArrobas,
    pesoMedioArrobas: ind.pesoMedioArrobas,
    pesoMedioInicialKg: ind.cabecas ? pesoTotal / ind.cabecas : 0,
    pesado: ativos.length > 0,
    freteTotal: ind.freteTotal,
    fretePorCabeca: ind.fretePorCabeca,
    fretePorArroba: ind.fretePorArroba,
    cargas,
    comissaoTotal: ind.comissaoTotal,
    comissaoPorCabeca: ind.comissaoPorCabeca,
    senarTotal: ind.senarTotal,
    outrosCustos: ind.outrosCustos,
    custoTotalReal: ind.custoTotalReal,
    valorTotalArroba: ind.valorTotalArroba,
    linhas,
  };
}

/**
 * Parcelas ao fornecedor pela condição de pagamento do SAP. Os dias contam a
 * partir da data de embarque (sem ela, não há como gerar os vencimentos).
 */
export function parcelasDaNegociacao(
  valorTotal: number,
  condicao: CondicaoPagamento | undefined,
  dataEmbarque: string | undefined,
): Parcela[] {
  if (!condicao || !dataEmbarque || !(valorTotal > 0)) return [];
  return gerarParcelas(valorTotal, condicao.parcelasDias, dataEmbarque);
}

/** O que impede aprovar a negociação. Lista vazia = pode aprovar. */
export function bloqueiosAprovacao(
  neg: Negociacao,
  op: Oportunidade,
  v: VisaoOportunidade,
  condicao: CondicaoPagamento | undefined,
): string[] {
  const b: string[] = [];
  if (neg.aprovadaEm) b.push('A negociação já está aprovada.');
  if (op.compraNegociada !== true) b.push('A oportunidade não está com "Compra Negociada = Sim".');
  if (!(v.indicadores.cabecas > 0)) b.push('A oportunidade não tem animais.');
  if (op.itens.some((i) => !(i.valorArrobaNegociado != null && i.valorArrobaNegociado > 0)))
    b.push('Falta o valor da @ negociado em alguma linha da oportunidade.');
  if (!neg.dataEmbarque) b.push('Informe a data de embarque (aba Geral).');
  if (!condicao) b.push('A oportunidade não tem condição de pagamento.');
  if (v.acimaDoMaximo && !aprovacaoGestorValida(op, v))
    b.push('Há linha com R$/@ acima do máximo da calculadora: precisa da aprovação do Gestor na oportunidade.');
  return b;
}

/** Status da negociação, para a lista. */
export function situacaoNegociacao(neg: Negociacao): 'Em negociação' | 'Aprovada' {
  return neg.aprovadaEm ? 'Aprovada' : 'Em negociação';
}
