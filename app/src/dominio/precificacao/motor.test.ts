import { describe, expect, it } from 'vitest';
import * as original from './__referencia__/motor-original.js';
import { arred, BASE_PADRAO, calcular, custosDia, desempenhoDe, margemPadrao, regraDe } from './motor';

const FAZ = ['Verde', 'Serrinha', 'JB'];
const CATS = ['Macho', 'Macho Nelore', 'Macho Composto', 'Angus Macho', 'Angus', 'Fêmea'];

describe('motor de preço = calculadora Formação de Preço 2027', () => {
  it('ROUND do Excel: meio para longe do zero', () => {
    expect(arred(2.5)).toBe(3);
    expect(arred(-2.5)).toBe(-3);
    expect(arred(2.4999)).toBe(2);
    expect(arred(-0.5)).toBe(-1);
  });

  it('raça × sexo → categoria igual à tabela do Simulador V7', () => {
    for (const r of ['Nelore', 'Cruzado', 'Angus', 'Charolês'])
      for (const s of ['Macho inteiro', 'Macho castrado', 'Fêmea'])
        expect(regraDe(r, s)).toBe(original.regraDe(r, s));
  });

  it('custosDia igual em todas as fazendas', () => {
    for (const f of FAZ) expect(custosDia(BASE_PADRAO.fazendas[f])).toEqual(original.custosDia(BASE_PADRAO.fazendas[f]));
  });

  it('desempenhoDe e margemPadrao iguais em todas as faixas', () => {
    for (const f of FAZ)
      for (const c of CATS)
        for (let a = 3; a <= 22; a += 0.25) {
          expect(desempenhoDe(BASE_PADRAO, f, c, a)).toEqual(original.desempenhoDe(BASE_PADRAO, f, c, a));
          expect(margemPadrao(BASE_PADRAO, f, c, a, 180)).toEqual(original.margemPadrao(BASE_PADRAO, f, c, a, 180));
        }
  });

  it('calcular: resultado idêntico (todos os campos) numa grade de ~25 mil entradas', () => {
    let n = 0;
    for (const fazenda of FAZ)
      for (const regra of CATS)
        for (let arroba = 5; arroba <= 20; arroba += 0.37)
          for (const b3 of [300, 345.5, 395, 420.25])
            for (const [comissao, km, cab, margem] of [
              [0, 0, 0, null],
              [3, 250, 0, null],
              [2.5, 480, 22, null],
              [1, 1200, 18, 0.1],
            ] as [number, number, number, number | null][])
              for (const agio of [0, 0.15]) {
                const i = { fazenda, regra, arroba, b3, agio, comissao, km, cab, margem };
                expect(calcular(BASE_PADRAO, i)).toEqual(original.calcular(BASE_PADRAO, i));
                n++;
              }
    expect(n).toBeGreaterThan(20000);
  });

  it('combinação sem premissa devolve null nos dois', () => {
    const i = { fazenda: 'Verde', regra: 'Inexistente', arroba: 12, b3: 300, agio: 0, comissao: 0, km: 0, cab: 0 };
    expect(calcular(BASE_PADRAO, i)).toBeNull();
    expect(original.calcular(BASE_PADRAO, i)).toBeNull();
  });

  it('exemplo: Verde, Macho Nelore, 12 @, B3 R$ 345,50, comissão R$ 3/@, 480 km, 22 cab/carreta', () => {
    const r = calcular(BASE_PADRAO, {
      fazenda: 'Verde', regra: 'Macho Nelore', arroba: 12, b3: 345.5, agio: 0, comissao: 3, km: 480, cab: 22,
    })!;
    // conferência manual dos passos que a especificação resume
    expect(r.pesoCompra).toBe(360);
    expect(r.pesoChegada).toBeCloseTo(360 * 0.94, 10);
    expect(r.fretePorArroba).toBeCloseTo((480 * 16.73) / 22 / 12, 10);
    expect(Number.isInteger(r.valorMax)).toBe(true);
  });
});
