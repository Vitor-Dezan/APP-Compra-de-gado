/**
 * Ciclo de vida da compra e bloqueios.
 * Oportunidade aberta → Em pesagem → Pesagem concluída → Linhas ajustadas →
 * Compra Negociada (Sim) → Negociação aprovada → GTA vinculada →
 * Pedido SAP informado → Desembarque concluído → Compra finalizada.
 * Ou Compra Negociada = Não, com motivo.
 */
import type { StatusCompra } from './tipos';

export const ORDEM_STATUS: StatusCompra[] = [
  'oportunidade_aberta',
  'em_pesagem',
  'pesagem_concluida',
  'linhas_ajustadas',
  'compra_negociada',
  'negociacao_aprovada',
  'gta_vinculada',
  'pedido_sap_informado',
  'desembarque_concluido',
  'compra_finalizada',
];

export const ROTULO_STATUS: Record<StatusCompra, string> = {
  oportunidade_aberta: 'Oportunidade aberta',
  em_pesagem: 'Em pesagem',
  pesagem_concluida: 'Pesagem concluída',
  linhas_ajustadas: 'Linhas ajustadas',
  compra_negociada: 'Compra Negociada',
  negociacao_aprovada: 'Negociação aprovada',
  gta_vinculada: 'GTA vinculada',
  pedido_sap_informado: 'Pedido SAP informado',
  desembarque_concluido: 'Desembarque concluído',
  compra_finalizada: 'Compra finalizada',
  nao_negociada: 'Compra Negociada: Não',
};

/** Fatos que liberam (ou bloqueiam) cada passo. */
export interface SituacaoCompra {
  temAnimaisPesados: boolean;
  pesagemConcluida: boolean;
  linhasConferemComPesagem: boolean;
  todasLinhasComValor: boolean;
  /** algum R$/@ negociado acima do máximo da calculadora */
  acimaDoMaximo: boolean;
  aprovadoPeloGestor: boolean;
  temGTAVinculada: boolean;
  numeroPedidoSAP?: string;
  desembarqueConcluido: boolean;
}

export interface Bloqueio {
  para: StatusCompra;
  motivo: string;
}

/** O que impede avançar de `atual` para `destino`. Lista vazia = pode avançar. */
export function bloqueiosPara(
  atual: StatusCompra,
  destino: StatusCompra,
  s: SituacaoCompra,
): Bloqueio[] {
  const b: Bloqueio[] = [];
  const add = (motivo: string) => b.push({ para: destino, motivo });

  if (atual === 'compra_finalizada') add('A compra já está finalizada.');
  if (atual === 'nao_negociada' && destino !== 'oportunidade_aberta') add('A oportunidade foi marcada como não negociada.');
  if (destino === 'nao_negociada') return b;

  const iAtual = ORDEM_STATUS.indexOf(atual);
  const iDestino = ORDEM_STATUS.indexOf(destino);
  if (iDestino > iAtual + 1) add(`Conclua antes a etapa "${ROTULO_STATUS[ORDEM_STATUS[iAtual + 1]]}".`);

  switch (destino) {
    case 'pesagem_concluida':
      if (!s.temAnimaisPesados) add('Nenhum animal pesado.');
      break;
    case 'linhas_ajustadas':
      if (!s.pesagemConcluida) add('Conclua a pesagem.');
      if (!s.linhasConferemComPesagem) add('A soma das linhas tem que ser igual aos animais pesados.');
      break;
    case 'compra_negociada':
      if (!s.linhasConferemComPesagem) add('A soma das linhas tem que ser igual aos animais pesados.');
      if (!s.todasLinhasComValor) add('Informe o valor da @ negociado em todas as linhas.');
      break;
    case 'negociacao_aprovada':
      if (s.acimaDoMaximo && !s.aprovadoPeloGestor)
        add('Valor acima do máximo da calculadora: precisa da aprovação do Gestor.');
      break;
    case 'gta_vinculada':
      if (!s.temGTAVinculada) add('Cadastre a GTA.');
      break;
    case 'pedido_sap_informado':
      if (!s.numeroPedidoSAP) add('Informe o nº do pedido SAP.');
      break;
    case 'desembarque_concluido':
      if (!s.desembarqueConcluido) add('O desembarque ainda não foi sincronizado.');
      break;
    case 'compra_finalizada':
      if (!s.numeroPedidoSAP) add('Sem nº do pedido SAP.');
      if (!s.desembarqueConcluido) add('Sem desembarque concluído.');
      break;
  }
  return b;
}

/** O relatório de fechamento só é definitivo com a compra finalizada; antes sai como prévia. */
export function relatorioEhPrevia(status: StatusCompra): boolean {
  return status !== 'compra_finalizada';
}
