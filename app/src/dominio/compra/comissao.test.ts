import { describe, expect, it } from 'vitest';
import { oportunidade1044 } from '../../dados/semente';
import { calcularOportunidade, tipoComissao } from './calculos';
import type { Oportunidade } from './tipos';

const op = (p: Partial<Oportunidade>): Oportunidade => ({ ...oportunidade1044(), comissaoTotal: undefined, ...p });
const total = (p: Partial<Oportunidade>) => calcularOportunidade(op(p), []).indicadores.comissaoTotal;

describe('tipo da comissão', () => {
  it('R$ por @ vindo da calculadora multiplica pelo total de @', () => {
    expect(total({ comissaoTipo: 'arroba', comissaoPorArroba: 5 })).toBe(8292); // 1.658,40 @ × 5
  });
  it('oportunidade antiga gravada como total só com R$/@ aparece e calcula por @', () => {
    const antiga = { comissaoTipo: 'total' as const, comissaoPorArroba: 5 };
    expect(tipoComissao(op(antiga))).toBe('arroba');
    expect(total(antiga)).toBe(8292);
  });
  it('trocar o tipo usa só o valor do tipo escolhido', () => {
    expect(tipoComissao(op({ comissaoTipo: 'total', comissaoTotal: 100, comissaoPorArroba: 5 }))).toBe('total');
    expect(total({ comissaoTipo: 'total', comissaoTotal: 100, comissaoPorArroba: 5 })).toBe(100);
    expect(total({ comissaoTipo: 'cabeca', comissaoPorCabeca: 10, comissaoPorArroba: 5 })).toBe(1500);
    expect(total({ comissaoTipo: 'total' })).toBe(0);
  });
});
