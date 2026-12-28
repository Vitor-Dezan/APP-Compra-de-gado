import { describe, expect, it } from 'vitest';
import { comNovaEntrada, engordaPorMes, entradasNaEngorda } from './entrada-engorda';
import { contaLote, type Lote, type RetratoMultbovinos } from './plataforma';

const hoje = '2026-12-28';
const retrato = (x: Partial<RetratoMultbovinos>): RetratoMultbovinos => ({ em: hoje, cabecas: 100, dataEntrada: '2026-07-01', pesoInicialKg: 250, dataUltimoPeso: '2026-11-28', ultimoPesoKg: 325, gpd: 0.5, semSisbov: 0, fornecedores: [], ...x });
// 250 kg + 200 dias x 0,75 = 400 kg em 17/01/2027
const recria: Lote = { id: 'a', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, recria: { data: '2026-07-01', pesoKg: 250, gmd: 0.75, dias: 200 }, engordaGmd: 1.5, engordaDias: 100, rc: 0.55, multbovinos: retrato({}) };
const dentro: Lote = { ...recria, id: 'b', nome: 'ROO-2', cabecas: 80, recria: undefined, engordaData: '2026-10-01', engordaPesoKg: 380, engordaDias: 120, multbovinos: undefined };

describe('programação da entrada na engorda', () => {
  it('compara o peso planejado com o da última pesagem', () => {
    const [e, ...resto] = entradasNaEngorda([dentro, recria], [], hoje);
    expect(resto).toEqual([]);
    expect(e).toMatchObject({ data: '2027-01-17', situacao: 'prevista', abaixo: true, gmdUsado: 0.5 });
    expect(e.pesoPlanoKg).toBeCloseTo(400, 6);
    expect(e.pesoEstimadoKg).toBeCloseTo(350, 6); // 325 + 50 dias x 0,5
    expect(e.chegaAoPesoEm).toBe('2027-04-27'); // faltam 75 kg = 150 dias
  });
  it('ganho medido em poucos dias não vale: usa o do plano', () => {
    const novo = { ...recria, multbovinos: retrato({ dataUltimoPeso: '2026-07-06', ultimoPesoKg: 260, gpd: 2 }) };
    expect(entradasNaEngorda([novo], [], hoje)[0]).toMatchObject({ gmdUsado: 0.75, abaixo: false });
  });
  it('data vencida pede confirmação, até uma pesagem ou alguém confirmar', () => {
    const l = { ...recria, engordaData: '2026-12-20', engordaPesoKg: 400 };
    const s = (x: Lote) => entradasNaEngorda([x], [], hoje).map((e) => e.situacao);
    expect(s(l)).toEqual(['confirmar']);
    expect(s({ ...l, engordaData: '2027-01-10' })).toEqual(['prevista']);
    expect(s({ ...l, terminacaoConfirmada: true })).toEqual([]);
    expect(s({ ...l, multbovinos: retrato({ dataUltimoPeso: '2026-12-20' }) })).toEqual([]);
    expect(s({ ...l, engordaData: '2026-10-20' })).toEqual([]);
    expect(s({ ...l, embarcadoEm: '2026-12-27' })).toEqual([]);
  });
  it('sobra de lote antigo não é programação: conta como já na engorda', () => {
    const sobra: Lote = { ...recria, cabecas: 3, recria: { ...recria.recria!, dias: 60 } };
    expect(entradasNaEngorda([sobra], [], hoje)).toEqual([]);
    expect(engordaPorMes([sobra], [], hoje).hoje).toBe(3);
    expect(entradasNaEngorda([{ ...sobra, cabecas: 100 }], [], hoje)[0].situacao).toBe('confirmar');
  });
  it('mudar a data mantém o peso planejado e leva o embarque junto', () => {
    const antes = contaLote(recria), depois = contaLote(comNovaEntrada(recria, '2027-04-27'));
    expect(depois.dataEntradaEngorda).toBe('2027-04-27');
    expect(depois.pesoEntradaEngordaKg).toBeCloseTo(400, 0);
    expect([antes.dataEmbarque, depois.dataEmbarque]).toEqual(['2027-04-27', '2027-08-05']);
    const e = entradasNaEngorda([comNovaEntrada(recria, '2027-04-27')], [], hoje)[0];
    expect(e.abaixo).toBe(false);
    expect(() => comNovaEntrada(recria, '2026-06-01')).toThrow('depois da entrada na recria');
    expect(() => comNovaEntrada(recria, '2026-07-10')).toThrow('Não dá tempo');
    expect(() => comNovaEntrada(recria, '')).toThrow('Informe a data');
  });
  it('soma quem entra, quem embarca e quem fica em cada mês', () => {
    const ls = [dentro, recria];
    // ROO-2 embarca em 29/01; ROO-1 entra em 17/01 e embarca em 27/04
    expect(engordaPorMes(ls, entradasNaEngorda(ls, [], hoje), hoje)).toEqual({ hoje: 80, meses: [
      { mes: '2026-12', entram: 0, embarcam: 0, noFim: 80 }, { mes: '2027-01', entram: 100, embarcam: 80, noFim: 100 },
      { mes: '2027-02', entram: 0, embarcam: 0, noFim: 100 }, { mes: '2027-03', entram: 0, embarcam: 0, noFim: 100 }, { mes: '2027-04', entram: 0, embarcam: 100, noFim: 0 },
    ] });
  });
});
