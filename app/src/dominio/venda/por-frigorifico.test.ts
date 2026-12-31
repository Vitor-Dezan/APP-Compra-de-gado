import { describe, expect, it } from 'vitest';
import type { Lote } from './plataforma';
import { animaisPorFrigorifico } from './por-frigorifico';

const lote = (id: string, cabecas: number, embarqueNegociado: string, x: Partial<Lote> = {}): Lote => ({ id, nome: id, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas, engordaData: '2026-10-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55, embarqueNegociado, ...x });

describe('animais por frigorífico', () => {
  it('soma por mês, conta o atrasado no mês atual e deixa o indefinido por último', () => {
    const r = animaisPorFrigorifico([
      lote('a', 100, '2027-02-10', { frigorifico: 'F1' }), lote('b', 50, '2026-12-20', { frigorifico: 'F1', mortes: 2 }), lote('c', 120, '2027-02-01', { frigorifico: 'F2' }),
      lote('d', 900, '2027-02-01'), lote('e', 70, '2026-12-01', { frigorifico: 'F2', embarcadoEm: '2026-12-02' }),
    ], '2027-01-05');
    expect(r.meses).toEqual(['2027-01', '2027-02']);
    expect(r.linhas.map((x) => [x.nome, x.cabecas, x.porMes, x.lotes.map((l) => l.l.id)])).toEqual([
      ['F1', 148, { '2027-01': 48, '2027-02': 100 }, ['b', 'a']], ['F2', 120, { '2027-02': 120 }, ['c']], [undefined, 900, { '2027-02': 900 }, ['d']],
    ]);
    expect(r.total).toMatchObject({ cabecas: 1168, porMes: { '2027-01': 48, '2027-02': 1120 } });
  });
});
