import { expect, it } from 'vitest';
import { mesesDoCaixa } from './caixa';
import type { Lote } from './plataforma';

const lote = (x: Partial<Lote> = {}): Lote => ({ id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2026-11-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55, embarqueNegociado: '2027-02-10', precoVenda: 380, ...x });

it('o caixa mostra todos os meses até dezembro, mesmo sem recebimento', () => {
  const m = mesesDoCaixa([lote(), lote({ id: 'm', nome: 'ROO-2', precoVenda: undefined, embarqueNegociado: '2027-05-04' })], [], '2027-01');
  expect(m.map((x) => x.mes)).toHaveLength(12);
  expect(m.filter((x) => x.vendas).map((x) => x.mes)).toEqual(['2027-03']);
  expect(m.filter((x) => x.lotesSemPreco).map((x) => x.mes)).toEqual(['2027-06']);
  expect(mesesDoCaixa([], [], '2027-11').map((x) => x.mes)).toEqual(['2027-11', '2027-12']);
  expect(mesesDoCaixa([lote({ embarqueNegociado: '2027-12-20' })], [], '2027-11').at(-1)!.mes).toBe('2028-01');
});
