/**
 * Regras da negociação de compra (homologação AgriX, item 4.3).
 * A negociação não redigita nada: quantidades, @, valores, frete, comissão e
 * condição de pagamento vêm da oportunidade; dados bancários e testemunhas vêm
 * do cadastro do SAP. Aqui só se calcula o que a tela mostra e o que bloqueia
 * a aprovação.
 */
import { animaisAtivos, gerarParcelas } from './calculos';
import { saldoCarretas } from './carretas';
import type { AnimalPesado, CondicaoPagamento, Negociacao, Oportunidade, Parcela } from './tipos';
import type { ErroValidacao } from './validacoes';
import { pendenciasDosItens, type VisaoOportunidade } from './visao-oportunidade';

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

export interface EtapaNegociacao {
  aba: string;
  faltam: ErroValidacao[];
}

/**
 * O que falta em cada aba para finalizar a negociação. As GTAs não entram:
 * podem ser lançadas depois.
 */
export function conferirNegociacao(
  neg: Negociacao,
  op: Oportunidade,
  v: VisaoOportunidade,
  condicao: CondicaoPagamento | undefined,
  animais: AnimalPesado[] = [],
): EtapaNegociacao[] {
  const rota = '/oportunidades/' + op.id;
  /** campo que é preenchido na oportunidade */
  const naOp = (campo: string, mensagem: string): ErroValidacao => ({ campo, mensagem, rota });
  const etapa = (aba: string, faltam: (ErroValidacao | false | undefined)[]): EtapaNegociacao => ({
    aba, faltam: faltam.flatMap((f) => (f ? [f.rota ? f : { ...f, aba }] : [])),
  });
  const semCarreta = saldoCarretas(op.itens, neg.carretas ?? []).reduce((s, x) => s + Math.max(0, x.falta), 0);
  const temB3 = (op.precoB3 ?? 0) > 0 || Object.values(neg.precosB3 ?? {}).some((x) => x > 0);
  return [
    etapa('Geral', [
      op.compraNegociada !== true && naOp('compraNegociada', 'A oportunidade não está com "Compra Negociada = Sim".'),
      !(v.indicadores.cabecas > 0) && naOp('itens', 'A oportunidade não tem animais.'),
      ...pendenciasDosItens(op, v, animais).map((e) => ({ ...e, rota })),
      !neg.dataEmbarque && { campo: 'dataEmbarque', mensagem: 'Informe a data de embarque.' },
    ]),
    etapa('Transportadora', [
      op.freteTotal == null && naOp('freteTotal', 'Informe o valor do frete (0 se não houver).'),
      !op.transportadorBP && op.freteTotal !== 0 && naOp('transportadorBP', 'Escolha o transportador.'),
      semCarreta > 0 && { campo: 'carretas', mensagem: `Falta colocar ${semCarreta} animais nas carretas.` },
    ]),
    etapa('Dados financeiros', [
      !condicao && naOp('condicaoPagamento', 'Escolha a condição de pagamento.'),
      !op.formaPagamento && naOp('formaPagamento', 'Escolha a forma de pagamento.'),
      !neg.dataPagamento && { campo: 'dataPagamento', mensagem: 'Informe a data de pagamento.' },
    ]),
    etapa('Comissionado', op.corretorBP ? [
      !(v.indicadores.comissaoTotal > 0) && naOp('comissao', 'Informe a comissão do corretor.'),
      v.indicadores.comissaoTotal > 0 && !neg.dataPagamentoComissao && { campo: 'dataPagamentoComissao', mensagem: 'Informe a data de pagamento da comissão.' },
    ] : []),
    etapa('Aparte e venda', [!temB3 && naOp('precoB3', 'Informe o preço da @ na B3.')]),
  ];
}

/** O que impede finalizar a negociação. Lista vazia = pode finalizar. */
export function bloqueiosAprovacao(...p: Parameters<typeof conferirNegociacao>): ErroValidacao[] {
  if (p[0].aprovadaEm) return [{ mensagem: 'A negociação já está finalizada.' }];
  return conferirNegociacao(...p).flatMap((e) => e.faltam);
}

/** Situação da negociação, para a lista. */
export function situacaoNegociacao(neg: Negociacao): 'Em negociação' | 'Finalizada' {
  return neg.aprovadaEm ? 'Finalizada' : 'Em negociação';
}
