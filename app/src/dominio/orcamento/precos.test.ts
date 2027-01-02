import { describe, expect, it } from 'vitest';
import { BASE_PADRAO, calcular, custosDia } from '../precificacao/motor';
import type { Celula } from '../venda/planilha';
import { completo } from './plano';
import { lerPrecos } from './planilha-plano';
import { contaDoAno, contaPorCabeca, curvaB3, gadoPorMes, precoCompra, precoVenda } from './precos';
import { precosVazios } from './mercado';
import { fazendasVazias } from './rebanho';

/** números inventados */
function exemplo() {
  const fazendas = fazendasVazias(), precos = precosVazios();
  fazendas.Verde.macho = { inicial: 50, compra: [10, 30, ...Array(10).fill(0)], abate: [0, 0, 5, ...Array(9).fill(0)] };
  precos.sp = Array.from({ length: 12 }, (_, i) => 300 + i);
  Object.assign(precos.mercados.find((m) => m.id === 'Verde-macho')!, { base: -10, bonus: 0.1, agio: 0.2, quebra: 0.05, km: 200, rsKm: 15, cabCarreta: 60, comissao: 2 });
  return completo({
    id: 'o', ano: 2027, nome: 'T', situacao: 'rascunho', fazendas, precos, criadoEm: '', criadoPor: '',
    insumos: [{ id: 'mi', nome: 'Milho', grupo: 'alimento', unidade: 'kg', ms: { Verde: 1 }, preco: { Verde: 1 } }],
    dietas: [{ id: 'd', nome: 'E', fazenda: 'Verde', itens: [{ insumoId: 'mi', inclusao: 1 }] }],
    desempenhos: [{ id: 'x', fazenda: 'Verde', categoria: 'macho', pesoInicial: 285, rc: 0.5, fases: [{ dietaId: 'd', gmd: 1.5, consumo: 0.02, pesoSaida: 555 }] }],
  });
}
const verde = (o: ReturnType<typeof exemplo>) => o.precos.mercados.find((m) => m.id === 'Verde-macho')!;

describe('preços do gado', () => {
  it('venda com base e bônus, compra com ágio sobre o boi gordo do estado', () => {
    const o = exemplo();
    expect([precoVenda(o.precos, verde(o), 0), precoCompra(o.precos, verde(o), 0)]).toEqual([319, 348]);
  });
  it('conta por cabeça: paga pelo peso antes da quebra e vende no mês do abate', () => {
    const o = exemplo(), c = contaPorCabeca(o, BASE_PADRAO, verde(o), 8)!, F = BASE_PADRAO.fazendas.Verde, dia = custosDia(F);
    expect([c.arrobaCompra, c.dias, c.mesVenda, c.frete, c.comissao]).toEqual([10, 180, 2, 50, 20]);
    expect(c.alimentacao).toBeCloseTo(420 * 0.02 * 180, 6);
    expect(c.outros).toBeCloseTo(180 * (dia.indireto + dia.mortalidade + dia.manejo + F.sanitario) + F.recepcao, 6);
    expect(c.resultado).toBeCloseTo(c.receita - c.imposto - c.compra - c.frete - c.comissao - c.alimentacao - c.outros, 6);
  });
  it('pagar o máximo deixa a meta de margem', () => {
    const o = exemplo(), c = contaPorCabeca(o, BASE_PADRAO, verde(o), 0)!, liquida = c.receita - c.imposto;
    const sobra = c.resultado + c.compra - c.maximo * c.arrobaCompra;
    expect(Math.abs(sobra / liquida - c.meta)).toBeLessThan(0.001);
    expect(c.maximoCalculadora).toBe(calcular(BASE_PADRAO, { fazenda: 'Verde', regra: 'Macho', arroba: 10, b3: 296, agio: 0.1, comissao: 2, km: 200, cab: 60 })!.valorMax);
  });
  it('média do ano pesada pelas cabeças, e totais do mês', () => {
    const o = exemplo(), a = contaDoAno(o, BASE_PADRAO, verde(o))!;
    expect(a.compraArroba).toBeCloseTo((10 * 348 + 30 * precoCompra(o.precos, verde(o), 1)) / 40, 8);
    const g = gadoPorMes(o, BASE_PADRAO, ['Verde']);
    expect(g[0]).toMatchObject({ faturamento: 0, compra: 34800, comissao: 200, frete: 500 });
    expect(g[2].faturamento).toBeCloseTo(5 * 18.5 * precoVenda(o.precos, verde(o), 2), 6);
  });
  it('B3: o ano; depois o mesmo mês do ano anterior; depois a média', () => {
    const c = curvaB3([{ id: '2026-12-01', contratos: { BGIF27: { ajuste: 300 }, BGIZ26: { ajuste: 320 } } }, { id: '2026-12-02', contratos: { BGIF27: { ultimo: 310 } } }], 2027);
    expect([c[0], c[11], c[5]]).toEqual([{ preco: 310, data: '2026-12-02', origem: 'ano' }, { preco: 320, data: '2026-12-01', origem: 'anterior' }, { preco: 315, origem: 'media' }]);
    expect(curvaB3([], 2027)[0]).toBeUndefined();
  });
  it('lê da planilha preço, ágio, bônus, quebra e a anotação do frete', () => {
    const M = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const l = (r: string, x: number): Celula[] => [null, r, ...M.map(() => x)];
    const p = lerPrecos([
      { nome: 'Compra e Venda', linhas: [[null, null, ...M], l('Valor @ do Garrote MT', 240), l('Valor @ do Bezerra MS', 300), l('Valor de venda @ do MT Macho', 200), l('Valor de venda @ do MS', 190), l('Valor de venda @ do MS Fêmea angus', 209), l('Valor venda @ de SP', 200)] },
      { nome: 'Alimentação Faz. JB', linhas: [[null, 'Quebra da viagem', 0.05], ['100km de distância a R$ 9,50 por km, hoje']] },
    ])!;
    expect(p.sp).toEqual(Array(12).fill(200));
    expect(p.mercados.find((m) => m.id === 'Verde-macho')).toMatchObject({ base: 0, agio: 0.2, bonus: 0 });
    expect(p.mercados.find((m) => m.id === 'JB-femea')).toMatchObject({ base: -10, agio: 0.579, bonus: 0.1, quebra: 0.05, km: 100, rsKm: 9.5 });
  });
});
