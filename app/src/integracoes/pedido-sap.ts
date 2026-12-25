/**
 * Pedido de compra do SAP. Ainda sem integração automática: gera as linhas
 * (com SENAR por linha) para lançar no SAP. A integração futura troca só este arquivo.
 */
import type { LinhaPedidoSAP, Oportunidade } from '../dominio/compra/tipos';
import { visaoOportunidade } from '../dominio/compra/visao-oportunidade';
import type { AnimalPesado } from '../dominio/compra/tipos';

export function linhasPedidoSAP(op: Oportunidade, animais: AnimalPesado[]): LinhaPedidoSAP[] {
  return visaoOportunidade(op, animais).linhas.map(({ calculo: l }, k) => ({
    categoriaGTA: op.itens[k].categoriaGTA,
    raca: op.itens[k].raca,
    quantidade: l.quantidade,
    arrobas: l.arrobas,
    valorArroba: l.valorArroba,
    valor: l.valor,
    senar: l.senar,
  }));
}

const n = (x: number, casas = 2) => x.toFixed(casas).replace('.', ',');

export function csvPedidoSAP(
  linhas: LinhaPedidoSAP[],
  cab: { oportunidade: number; fornecedorBP: string; centro: string; condicao: string },
  nomes: { categoria: (c: string) => string; raca: (c: string) => string },
): string[][] {
  return [
    ['Item', 'Oportunidade', 'Fornecedor (BP)', 'Centro', 'Condição de pagamento', 'Categoria', 'Raça', 'Quantidade', 'Total @', 'R$/@', 'Valor', 'SENAR 0,20%'],
    ...linhas.map((l, k) => [
      String((k + 1) * 10), String(cab.oportunidade), cab.fornecedorBP, cab.centro, cab.condicao, nomes.categoria(l.categoriaGTA), nomes.raca(l.raca),
      String(l.quantidade), n(l.arrobas, 4), n(l.valorArroba), n(l.valor), n(l.senar),
    ]),
  ];
}
