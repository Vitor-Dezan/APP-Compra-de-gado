/** Os preços guardados em cada versão do orçamento. As contas ficam em precos.ts. */
import { CATEGORIAS, FAZENDAS_ORCAMENTO, type Categoria, type FazendaOrcamento, type Orcamento } from './rebanho';

/** O mercado de uma categoria em uma fazenda. Frações: 0,15 = 15%. */
export interface Mercado {
  id: string; fazenda: FazendaOrcamento; categoria: Categoria;
  /** R$/@ do estado menos o de São Paulo */
  base: number;
  /** a mais na venda (angus, por exemplo) */
  bonus: number;
  /** a mais na compra, sobre o boi gordo do estado */
  agio: number;
  /** peso perdido na viagem */
  quebra: number;
  km?: number;
  /** sem valor, valem os da calculadora */
  rsKm?: number; cabCarreta?: number;
  comissao?: number;
  /** categoria da calculadora, para a meta de margem */
  regra: string;
}
export interface Precos { sp: number[]; mercados: Mercado[] }

export const mercadosPadrao = (): Mercado[] => FAZENDAS_ORCAMENTO.flatMap((fazenda) => CATEGORIAS.map(({ id: categoria }) => ({
  id: `${fazenda}-${categoria}`, fazenda, categoria, base: 0, bonus: 0, agio: 0, quebra: 0, regra: categoria === 'macho' ? 'Macho' : 'Angus',
})));
export const precosVazios = (): Precos => ({ sp: Array.from({ length: 12 }, () => 0), mercados: mercadosPadrao() });

export const mercadoUsado = (o: Orcamento, m: Mercado) => { const x = o.fazendas[m.fazenda][m.categoria]; return x.inicial > 0 || [...x.compra, ...x.abate].some((q) => q > 0); };
