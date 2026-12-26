import { describe, expect, it } from 'vitest';
import { conferirMes, contratosPendentes, necessidadeTrava, noventena, pontoEquilibrio, projetarLote, resultadoNDF, valorFinalArroba } from './trava';

describe('trava: exemplos do documento do processo', () => {
  it.each([
    ['ROO-288', 168, 22.54, 233, '2027-07-29', 3787, 11.47],
    ['ROO-289', 169, 22.69, 188, '2027-06-14', 3835, 11.62],
  ])('pedido 4500100016, lote %s', (_l, cabecas, arrobasPorCabeca, dias, data, arrobas, contratos) => {
    const r = necessidadeTrava({ dataLancada: '2026-12-08', dias, cabecas, arrobasPorCabeca, percentual: 0.8 });
    expect(r.dataVenda).toBe(data);
    expect(Math.round(r.arrobas)).toBe(arrobas);
    expect(r.contratosCalculados).toBeCloseTo(contratos, 2);
    expect(r.contratosParaExecutar).toBe(9);
  });
  it('pendentes: 9 executados = 0; nenhum = -9', () => {
    expect(contratosPendentes(9, 9)).toBe(0);
    expect(contratosPendentes(9, 0)).toBe(-9);
  });
  it('valor final: base é percentual, soma bonificação e desconta a opção', () => {
    expect(valorFinalArroba({ valorTravado: 402 })).toBe(402);
    expect(valorFinalArroba({ valorTravado: 400, base: -0.02, bonificacoes: 5, custoOpcao: 2.5 })).toBeCloseTo(394.5, 6);
  });
  it('resultado do NDF do SERR-74: -R$ 95.865', () => {
    expect(resultadoNDF(364, 405.5, 7)).toBeCloseTo(-95865, 6);
  });
});

describe('lote finalidade', () => {
  const plano = (cabecas: number, pesoEntradaKg: number, dias: number) => ({
    dataEntradaRecria: '2026-11-11', pesoEntradaKg, recria: { dias, gmd: 0.98 }, engorda: { dias: 135, gmd: 1.08 }, rc: 0.545, cabecas,
  });
  it.each([
    ['SERR-87', 152, 217.39, 184, '2027-05-14', 397.71, 543.51, 19.75, '2027-09-26', '2027-10-27'],
    ['SERR-88', 150, 214.19, 187, '2027-05-17', 397.45, 543.25, 19.74, '2027-09-29', '2027-10-30'],
    ['SERR-90', 161, 217.53, 184, '2027-05-14', 397.85, 543.65, 19.75, '2027-09-26', '2027-10-27'],
  ])('%s', (_l, cab, peso, dias, engorda, pesoEng, saida, arroba, embarque, receb) => {
    const r = projetarLote(plano(cab, peso, dias));
    expect(r.dataEntradaEngorda).toBe(engorda);
    expect(r.pesoEntradaEngordaKg).toBeCloseTo(pesoEng, 2);
    expect(r.pesoSaidaKg).toBeCloseTo(saida, 2);
    expect(r.arrobasPorCabeca).toBeCloseTo(arroba, 2);
    expect(r.dataEmbarque).toBe(embarque);
    expect(r.dataRecebimento).toBe(receb);
  });
  it('os três lotes: cerca de 9.143 @ e 27,7 contratos', () => {
    const rs = [plano(152, 217.39, 184), plano(150, 214.19, 187), plano(161, 217.53, 184)].map(projetarLote);
    expect(Math.abs(rs.reduce((s, r) => s + r.arrobas, 0) - 9143)).toBeLessThan(1);
    expect(rs.reduce((s, r) => s + r.contratos, 0)).toBeCloseTo(27.7, 1);
  });
  it('o realizado muda o embarque, e a trava do mês antigo pede rolagem', () => {
    const p = { ...plano(152, 217.39, 184), engordaReal: { data: '2027-05-24', pesoKg: 390 } };
    const r = projetarLote(p);
    expect(r.dataEmbarque).toBe('2027-10-06');
    expect(r.pesoSaidaKg).toBeCloseTo(535.8, 6);
    expect(conferirMes('2027-09', r.dataEmbarque)).toBe('rolar');
    expect(conferirMes('2027-10', r.dataEmbarque)).toBe('casada');
    expect(conferirMes('2027-11', r.dataEmbarque)).toBe('vence_depois');
  });
  it('noventena: libera 90 dias depois do SISBOV', () => {
    expect(noventena('2027-01-01', '2027-04-01')).toEqual({ liberadoEm: '2027-04-01', atende: true });
    expect(noventena('2027-01-01', '2027-03-31').atende).toBe(false);
  });
  it('ponto de equilíbrio do exemplo de compra: perto de R$ 381/@', () => {
    // 476 × 11 @ + produção 2.271,02 + juros 625,13 + frete 133,84 + comissão 44,00; imposto 3,25%
    const pe = pontoEquilibrio({ compra: 476 * 11, producao: 2271.02, juros: 625.13, frete: 133.84, comissao: 44, imposto: 0.0325, arrobas: 9127.45 / 405 });
    expect(pe).toBeCloseTo(381.1, 1);
  });
  it('sem custo de produção não inventa ponto de equilíbrio', () => {
    expect(pontoEquilibrio({ compra: 5236, producao: 0, arrobas: 22.54 })).toBeNull();
  });
});
