/** O que congela na compra depois de cada etapa. */
import { congelar, type Congelados } from '../congelar';
import type { Negociacao, Oportunidade } from './tipos';

const FECHADA = ['negociacao_aprovada', 'gta_vinculada', 'pedido_sap_informado', 'desembarque_concluido', 'compra_finalizada'];
/** Negociação finalizada: a oportunidade inteira fica como está até o Gestor reabrir. */
export const negociacaoFechada = (op: Pick<Oportunidade, 'status'>) => FECHADA.includes(op.status);

const FIXOS = { fornecedorBP: 'Fornecedor', fazendaId: 'Fazenda', tipoCompra: 'Tipo da compra' };
const CABECALHO = {
  corretorBP: 'Corretor', transportadorBP: 'Transportador', responsavelTecnicoId: 'Responsável técnico',
  condicaoPagamento: 'Condição de pagamento', formaPagamento: 'Forma de pagamento',
  freteTotal: 'Frete total', outrosCustos: 'Outros custos', precoB3: 'Preço da @ na B3', distanciaKm: 'Distância',
};
const COMISSAO = { comissaoTipo: 'Comissão', comissaoTotal: 'Comissão', comissaoPorCabeca: 'Comissão', comissaoPercentual: 'Comissão', comissaoPorArroba: 'Comissão' };
const ITEM = { raca: 'Raça', rc: 'RC', valorArrobaReferencia: 'R$/@ B3', valorArrobaNegociado: 'R$/@ negociado' };

const motivoCompra = (op: Oportunidade) => (negociacaoFechada(op) ? 'a negociação já foi finalizada' : 'a compra já foi negociada');

/** Campos do cabeçalho e dos custos. `op` é a versão gravada. */
export function congeladosOportunidade(op: Oportunidade | undefined): Congelados {
  const c: Congelados = {};
  if (!op || (op.compraNegociada !== true && !negociacaoFechada(op))) return c;
  const m = motivoCompra(op);
  const fechada = negociacaoFechada(op);
  congelar(c, op, { ...FIXOS, compraNegociada: 'Compra Negociada' }, m, true);
  congelar(c, op, CABECALHO, m, fechada);
  // a comissão é uma informação só: com valor em qualquer forma, congela inteira
  const temComissao = !!(op.comissaoTotal || op.comissaoPorCabeca || op.comissaoPercentual || op.comissaoPorArroba);
  if (temComissao || fechada) congelar(c, op, COMISSAO, m, true);
  if (fechada) congelar(c, op, { itens: 'Itens' }, m, true);
  return c;
}

/** Preço, RC e raça da linha já negociada. Quantidade e era seguem a pesagem até finalizar. */
export function congeladosItem(op: Oportunidade | undefined, itemId: string): Congelados {
  const i = op?.itens.find((x) => x.id === itemId);
  if (!op || !i || (op.compraNegociada !== true && !negociacaoFechada(op))) return {};
  return congelar({}, i, ITEM, motivoCompra(op), negociacaoFechada(op));
}

/** `op` = a oportunidade da negociação: com o pedido no SAP, as carretas também fecham. */
export function congeladosNegociacao(n: Negociacao | undefined, op: Oportunidade | undefined): Congelados {
  const c: Congelados = {};
  if (!n) return c;
  if (op?.status === 'compra_finalizada')
    congelar(c, n, { dataPagamento: 'Data de pagamento', observacoesFinanceiro: 'Observações financeiras', dataPagamentoComissao: 'Data de pagamento da comissão', aparte: 'Aparte', precosB3: 'Preços da B3', carretas: 'Carretas' }, 'a compra já foi finalizada', true);
  if (op?.numeroPedidoSAP) congelar(c, n, { carretas: 'Carretas' }, 'o pedido SAP já foi informado', true);
  if (n.aprovadaEm) congelar(c, n, { dataEmbarque: 'Data de embarque', observacoes: 'Observações', boitel: 'Boitel', observacoesTransportadora: 'Observações da transportadora' }, 'a negociação já foi finalizada', true);
  return c;
}

/** Compra negociada e pesagem concluída: os pesos são a base do negócio. */
export const pesagemCongelada = (op: Pick<Oportunidade, 'compraNegociada'>, mapa: { concluidoEm?: string } | undefined) => op.compraNegociada === true && !!mapa?.concluidoEm;
