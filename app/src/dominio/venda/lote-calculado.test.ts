import { describe, expect, it } from 'vitest';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { BASE_PADRAO, calcular } from '../precificacao/motor';
import { castracaoMuda, ehCalculado, lotesCalculados, planoDaCalculadora } from './lote-calculado';
import { contaLote, travasDoLote, type Lote, type Posicao, type Trava } from './plataforma';

const mb = (x: Partial<LoteMultbovinos['retrato']> = {}, y: Partial<LoteMultbovinos> = {}): LoteMultbovinos => ({
  nome: 'ROO-900', sexo: 'Macho', raca: 'NELORE', ...y,
  retrato: { em: '2026-12-27', cabecas: 150, local: 'SC01', dataEntrada: '2026-09-01', pesoInicialKg: 300, ultimoPesoKg: 380, dataUltimoPeso: '2026-12-01', dataSisbov: '2026-09-02', semSisbov: 0, fornecedores: [], ...x },
});
const lote = (m: LoteMultbovinos): Lote => lotesCalculados([m], [], () => 'Verde').lotes[0];

describe('lote do Multbovinos com o plano da calculadora', () => {
  it('usa o mesmo GMD, dias de engorda, RC e peso de abate da calculadora', () => {
    const q = BASE_PADRAO.fazendas.Verde.quebra;
    const r = calcular(BASE_PADRAO, { fazenda: 'Verde', regra: 'Macho Nelore', arroba: 300 / (1 - q) / 30, b3: 350, agio: 0, comissao: 0, km: 0, cab: 60 })!;
    expect(r.pesoChegada).toBeCloseTo(300, 6); // a quebra não é descontada duas vezes
    const l = lote(mb()), c = contaLote(l);
    expect(l).toMatchObject({ engordaGmd: Math.round(r.gmdE * 1000) / 1000, engordaDias: r.diasEngorda, rc: Math.round(r.rc * 1e4) / 1e4 });
    expect(Math.abs(c.pesoSaidaKg - r.pesoAbate)).toBeLessThan(0.2);
    expect(c.arrobasPorCabeca).toBeCloseTo(r.arrobaAbate, 1);
    // 60 kg que faltam em 01/12 no GMD da recria, e depois a engorda
    const dia = Math.round(60 / r.gmdR);
    expect(c.dataEntradaEngorda).toBe(new Date(Date.UTC(2026, 11, 1 + dia)).toISOString().slice(0, 10));
    expect(l.custoDiaRecria).toBeCloseTo(r.custoRecria / r.diasRecria, 2);
    expect(l.custoDiaEngorda! * l.engordaDias).toBeCloseTo(r.custoProducao - r.custoRecria, 0);
  });
  it('já passou do peso de engorda: a engorda começou antes da última pesagem', () => {
    const c = contaLote(lote(mb({ ultimoPesoKg: 472 })));
    expect(c.dataEntradaEngorda < '2026-12-01').toBe(true);
    expect(c.pesoEntradaEngordaKg).toBeCloseTo(440, 0);
  });
  it('chegou pesado, ou o peso não combina com os dias: vai direto para a engorda', () => {
    expect(lote(mb({ pesoInicialKg: 451, ultimoPesoKg: 455 }))).toMatchObject({ recria: undefined, engordaData: '2026-09-01', engordaPesoKg: 451 });
    expect(lote(mb({ ultimoPesoKg: 450, dataUltimoPeso: '2026-09-08' })).recria).toBeUndefined();
  });
  it('Angus castrado usa a categoria Angus da calculadora; no Nelore não muda nada', () => {
    // pesos do ROO-238 B
    const angus = mb({ dataEntrada: '2026-07-09', pesoInicialKg: 210.2, ultimoPesoKg: 341.1, dataUltimoPeso: '2026-11-17' }, { raca: 'ABERDEEN ANGUS' });
    const q = BASE_PADRAO.fazendas.Verde.quebra;
    const conta = (regra: 'Angus' | 'Angus Macho') => calcular(BASE_PADRAO, { fazenda: 'Verde', regra, arroba: 210.2 / (1 - q) / 30, b3: 350, agio: 0, comissao: 0, km: 0, cab: 60 })!;
    for (const [castrado, regra] of [[true, 'Angus'], [false, 'Angus Macho'], [undefined, 'Angus Macho']] as const) {
      const plano = planoDaCalculadora(angus, 'Verde', castrado)!, r = conta(regra), c = contaLote({ ...lote(angus), ...plano });
      expect(plano).toMatchObject({ engordaDias: r.diasEngorda, engordaGmd: Math.round(r.gmdE * 1000) / 1000 });
      expect(Math.abs(c.pesoEntradaEngordaKg - r.pesoAlvo)).toBeLessThan(0.2);
    }
    expect(planoDaCalculadora(mb(), 'Verde', true)).toEqual(planoDaCalculadora(mb(), 'Verde'));
    expect([castracaoMuda('ABERDEEN ANGUS', 'Macho'), castracaoMuda('ABERDEEN ANGUS', 'Fêmea'), castracaoMuda('NELORE', 'Macho')]).toEqual([true, false, false]);
  });
  it('sem peso ou sem premissa não inventa número', () => {
    expect(planoDaCalculadora(mb({ pesoInicialKg: undefined, ultimoPesoKg: undefined }), 'Verde')).toBeNull();
    expect(planoDaCalculadora(mb(), 'Guiratinga')).toBeNull();
    expect(planoDaCalculadora(mb({}, { raca: 'OUTRA' }), 'Verde')).toBeNull();
    expect(lotesCalculados([mb()], [], () => undefined).semPlano).toHaveLength(1);
  });
  it('lote já cadastrado (mesmo embarcado) não aparece de novo', () => {
    expect(lotesCalculados([mb()], [{ nome: 'roo-900*' }], () => 'Verde').lotes).toEqual([]);
  });
  it('ligado a uma compra só do aplicativo, leva o valor pago e a castração dela', () => {
    const p = { id: 'op-1', origem: 'compra', fazenda: 'Verde', dataLancada: '2026-09-01', sexo: 'Macho', raca: 'ABERDEEN ANGUS', cabecas: 150, arrobasAbate: 20, dias: 200, percentual: 0.8, valorCompra: 400, arrobaMedia: 10, castrado: true, lote: 'roo-900',
      premissas: { pesoChegadaKg: 300, pesoEngordaKg: 440, gmdRecria: 1, gmdEngorda: 1.5, diasRecria: 140, diasEngorda: 100, rc: 0.55, custoDiaRecria: 5, custoDiaEngorda: 15 } } as Posicao;
    const m = mb({}, { raca: 'ABERDEEN ANGUS' });
    const com = (ps: Posicao[]) => lotesCalculados([m], [], () => 'Verde', ps).lotes[0];
    expect(com([p])).toMatchObject({ posicaoId: 'op-1', valorCompraCab: 4000, castrado: true, engordaDias: planoDaCalculadora(m, 'Verde', true)!.engordaDias, cabecas: 150 });
    // duas compras no mesmo lote: não dá para dizer qual é
    expect(com([p, { ...p, id: 'op-2' }]).posicaoId).toBeUndefined();
    expect(com([{ ...p, lote: 'ROO-901' }])).toEqual(com([]));
  });
  it('a trava lançada com o nome do lote já fica ligada, e gravar tira a marca de calculado', () => {
    const l = lote(mb());
    const t: Trava = { id: 't', data: '2026-12-20', mesVencimento: '2027-05', ferramenta: 'ndf', contraparte: 'X', contratos: 5, valorTravado: 350, lote: 'ROO-900', liquidacoes: [] };
    expect(travasDoLote(l, [t])).toHaveLength(1);
    expect(contaLote(l, [t]).contratosTravados).toBe(5);
    expect(ehCalculado(l)).toBe(true);
    expect(ehCalculado({ ...l, criadoEm: 'x' })).toBe(false);
  });
});
