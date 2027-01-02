import { describe, expect, it } from 'vitest';
import { ajustesDasTravas, mesesDoCaixa } from './caixa';
import type { FechamentoB3 } from './derivativo';
import type { Lote, Trava } from './plataforma';

const hoje = '2027-01-05';
const trava = (x: Partial<Trava> = {}): Trava => ({ id: 't', data: '2026-12-08', mesVencimento: '2027-02', ferramenta: 'ndf', contraparte: 'X', contratos: 10, valorTravado: 360, lote: 'ROO-1', liquidacoes: [], ...x });
const lote = (x: Partial<Lote> = {}): Lote => ({ id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2026-11-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55, embarqueNegociado: '2027-02-10', ...x });
const fechamentos: FechamentoB3[] = [
  { id: '2026-12-30', contratos: { BGIZ26: { ajuste: 397 } } },
  { id: '2027-01-04', contratos: { BGIG27: { ajuste: 380 }, BGIF27: { ajuste: 390 } } },
  { id: '2027-01-05', contratos: { BGIG27: { ajuste: 370 } } },
];
const ver = (t: Trava, l = [lote()]) => ajustesDasTravas([t], l, [], fechamentos, hoje).map((a) => [a.execucao, a.data, a.contratos, a.valor]);

describe('ajuste das travas no caixa', () => {
  it('a trava aberta sai no embarque, pelo último pregão fechado, e entra no dia útil seguinte', () => {
    expect(ver(trava())).toEqual([['2027-02-10', '2027-02-11', 10, -33000]]);
  });
  it('a que vence antes do embarque sai no vencimento; com o embarque passado, sai hoje', () => {
    expect(ver(trava({ mesVencimento: '2026-12' }))).toEqual([['2026-12-31', '2027-01-04', 10, -122100]]);
    expect(ver(trava(), [lote({ embarcadoEm: '2026-12-29' })])[0].slice(0, 2)).toEqual(['2027-01-05', '2027-01-06']);
    expect(ver(trava({ lote: undefined }))[0][0]).toBe('2027-02-28');
  });
  it('divide entre os lotes, tira o que já foi liquidado e junta o lançado', () => {
    const t = trava({ lote: 'ROO-1 / ROO-2', liquidacoes: [{ id: 'q', data: '2027-01-04', contratos: 5, preco: 350, tipo: 'liquidacao', lote: 'ROO-1' }] });
    expect(ver(t, [lote(), lote({ id: 'm', nome: 'ROO-2', embarqueNegociado: '2027-02-17' })])).toEqual([['2027-01-04', '2027-01-05', 5, 16500], ['2027-02-17', '2027-02-18', 5, -16500]]);
  });
  it('termo não tem ajuste; sem preço na B3, fica sem valor; a fence só paga na alta se tocou a barreira', () => {
    expect(ver(trava({ ferramenta: 'termo' }))).toEqual([]);
    expect(ver(trava({ mesVencimento: '2027-09' }))[0][3]).toBeUndefined();
    const f = trava({ ferramenta: 'knockin', valorTravado: 340, call: 365, barreira: 375 });
    expect([f, { ...f, tocouBarreira: true }].map((t) => ver(t)[0][3])).toEqual([0, -16500]);
  });
  it('mostra todos os meses até dezembro, mesmo sem recebimento', () => {
    const t = trava(), m = mesesDoCaixa([lote()], [t], ajustesDasTravas([t], [lote()], [], fechamentos, hoje), '2027-01');
    expect(m.map((x) => x.mes)).toHaveLength(12);
    expect(m.filter((x) => x.vendas).map((x) => x.mes)).toEqual(['2027-03']);
    expect(m.filter((x) => x.ajustes).map((x) => [x.mes, x.ajustes])).toEqual([['2027-02', -33000]]);
    expect(mesesDoCaixa([], [], [], '2027-11').map((x) => x.mes)).toEqual(['2027-11', '2027-12']);
  });
});
