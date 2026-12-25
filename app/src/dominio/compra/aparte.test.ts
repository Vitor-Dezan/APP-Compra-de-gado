import { describe, expect, it } from 'vitest';
import { oportunidade1044 } from '../../dados/semente';
import { distribuirLotes, estimarAparte, formarBaias, animaisPorLinha } from './aparte';
import { cabecasDaCarreta, saldoCarretas, sugerirCarretas, validarCarretas } from './carretas';
import type { AnimalPesado, ItemOportunidade } from './tipos';
import { visaoOportunidade } from './visao-oportunidade';

const animal = (k: number, categoriaGTA: string, pesoVivoKg: number, carga = 1): AnimalPesado => ({
  id: 'a' + k, mapaId: 'm', idUsual: String(k), categoriaGTA, pesoVivoKg, carga, pesadoEm: '', pesadoPor: '',
});
const item = (id: string, categoriaGTA: string, raca: string, quantidade: number, extra: Partial<ItemOportunidade> = {}): ItemOportunidade => ({
  id, categoriaGTA, raca, quantidade, rc: 0.5, pesoMedioEstimadoKg: 330, valorArrobaNegociado: 400, ...extra,
});

describe('formação das baias', () => {
  const p = { cabecasPorBaia: 150, diferencaKg: 30 };
  // n pesos espalhados por igual entre min e max
  const gado = (n: number, min: number, max: number) => Array.from({ length: n }, (_, k) => ({ peso: min + ((max - min) * k) / (n - 1) }));
  const media = (l: { peso: number }[]) => l.reduce((s, a) => s + a.peso, 0) / l.length;

  it('250 animais de média 330 kg viram dois lotes: um pesado e um leve', () => {
    const b = formarBaias(gado(250, 285, 375), p);
    expect(b.map((l) => l.length)).toEqual([125, 125]);
    expect(media(b[0])).toBeGreaterThan(350);
    expect(media(b[1])).toBeLessThan(310);
  });
  it('animal fora do padrão não ganha baia própria', () => {
    expect(formarBaias([{ peso: 180 }, { peso: 480 }, ...gado(100, 320, 340)], p).map((l) => l.length)).toEqual([102]);
  });
  it('cabe numa baia: só separa se as médias diferem 30 kg e nenhum lote fica pequeno', () => {
    expect(formarBaias(gado(120, 300, 350), p)).toHaveLength(1);
    expect(formarBaias(gado(120, 280, 380), p).map((l) => l.length)).toEqual([60, 60]);
    expect(formarBaias(gado(80, 280, 380), p)).toHaveLength(1);
  });
  it('nunca passa da lotação nem perde animal', () => {
    for (const n of [1, 150, 151, 163, 400, 901]) {
      const b = formarBaias(gado(n + 1, 250, 420).slice(1), p);
      expect(b.flat()).toHaveLength(n);
      expect(Math.max(...b.map((l) => l.length))).toBeLessThanOrEqual(150);
    }
    expect(formarBaias([], p)).toEqual([]);
  });
  it('quantidade escolhida manda na divisão', () => {
    expect(formarBaias(gado(163, 300, 510), p, 4).map((l) => l.length)).toEqual([40, 41, 41, 41]);
    expect(formarBaias(gado(250, 285, 375), p, 1).map((l) => l.length)).toEqual([250]);
    expect(formarBaias(gado(3, 285, 375), p, 9)).toHaveLength(3);
    expect(distribuirLotes([100, 50], 3)).toEqual([2, 1]);
    expect(distribuirLotes([100, 50], 1)).toEqual([1, 1]);
    expect(distribuirLotes([2, 1], 9)).toEqual([2, 1]);
  });
});

describe('estimativa de aparte e mês de venda', () => {
  const op = {
    ...oportunidade1044(),
    precoB3: 400,
    itens: [item('m', 'M13-24', 'NE', 4), item('f', 'F13-24', 'NE', 2), item('c', 'M25-36', 'CO', 1)],
  };
  const animais = [
    animal(1, 'M13-24', 420), animal(2, 'M13-24', 410), animal(3, 'M13-24', 300), animal(4, 'M13-24', 290),
    animal(5, 'F13-24', 280), animal(6, 'F13-24', 275), animal(7, 'M25-36', 415),
  ];
  const parametros = { cabecasPorBaia: 2, diferencaKg: 30 };
  const e = estimarAparte({ op, animais, dataEmbarque: '2027-01-10', parametros });

  it('não mistura sexo nem raça, e separa leves de pesados', () => {
    expect(e.lotes.map((l) => [l.sexo, l.raca, l.cabecas].join()).sort()).toEqual([
      'Fêmea,NE,2', 'Macho inteiro,CO,1', 'Macho inteiro,NE,2', 'Macho inteiro,NE,2',
    ]);
    expect(e.cabecas).toBe(7);
    expect(e.minimoLotes).toBe(3);
    const q = (quantidadeLotes: number) => estimarAparte({ op, animais, dataEmbarque: '2027-01-10', parametros: { ...parametros, quantidadeLotes } }).lotes;
    expect(q(1)).toHaveLength(3);
    expect(q(5)).toHaveLength(5);
    expect(q(5).reduce((s, l) => s + l.cabecas, 0)).toBe(7);
    expect(e.estimados).toBe(0);
  });

  it('baia leve fica mais dias que a pesada e sai depois', () => {
    const ne = e.lotes.filter((l) => l.raca === 'NE' && l.sexo === 'Macho inteiro').sort((a, b) => b.pesoMedio - a.pesoMedio);
    expect(ne[1].resultado.dias).toBeGreaterThan(ne[0].resultado.dias);
    expect(ne[1].dataAbate > ne[0].dataAbate).toBe(true);
    expect(ne[0].pesoMedio).toBeCloseTo(415 * 0.94, 6);
  });

  it('custo da compra dos lotes soma o custo total real da oportunidade', () => {
    const total = e.lotes.reduce((s, l) => s + l.custoCompra, 0);
    expect(total).toBeCloseTo(visaoOportunidade(op, animais).indicadores.custoTotalReal, 1);
  });

  it('vender no preço de equilíbrio dá lucro zero; o preço do mês muda só aquele mês', () => {
    const m = e.meses[0];
    const eq = estimarAparte({ op, animais, dataEmbarque: '2027-01-10', parametros, precosB3: { [m.contrato.mes]: m.equilibrio } });
    expect(eq.meses[0].lucro).toBeCloseTo(0, 4);
    expect(eq.meses[1].lucro).toBe(e.meses[1].lucro);
    expect(m.equilibrioComJuros).toBeGreaterThan(m.equilibrio);
    expect(m.contratos).toBeCloseTo(m.arrobasAbate / 330, 10);
  });

  it('sem pesagem usa o peso médio da linha e avisa; com desembarque conta da entrada real', () => {
    const s = estimarAparte({ op, animais: [], dataEmbarque: '2027-01-10', dataEntradaReal: '2027-01-12' });
    expect(s.estimados).toBe(7);
    expect(s.dataEntrada).toBe('2027-01-12');
    expect(e.dataEntrada).toBe('2027-01-17');
  });

  it('linhas iguais sem carga não contam o mesmo animal duas vezes', () => {
    const r = animaisPorLinha({ itens: [item('x', 'M13-24', 'NE', 2), item('y', 'M13-24', 'AN', 2)] }, animais);
    expect(r.map((x) => x.animal!.idUsual)).toEqual(['1', '2', '3', '4']);
    expect(r.map((x) => x.item.raca)).toEqual(['NE', 'NE', 'AN', 'AN']);
  });
});

describe('carretas', () => {
  let n = 0;
  const id = () => 'c' + n++;
  it('pela carga da pesagem ou enchendo carretas', () => {
    const a = sugerirCarretas([item('1', 'M13-24', 'NE', 40, { carga: 1 }), item('2', 'F13-24', 'NE', 10, { carga: 1 }), item('3', 'M13-24', 'NE', 30, { carga: 2 })], 75, id);
    expect(a.map((c) => [c.numero, cabecasDaCarreta(c)])).toEqual([[1, 50], [2, 30]]);
    const b = sugerirCarretas([item('1', 'M13-24', 'NE', 100), item('2', 'F13-24', 'NE', 50)], 75, id);
    expect(b.map(cabecasDaCarreta)).toEqual([75, 75]);
    expect(b[1].linhas).toEqual([{ categoriaGTA: 'M13-24', quantidade: 25 }, { categoriaGTA: 'F13-24', quantidade: 50 }]);
  });
  it('mostra quanto falta e recusa passar do negociado', () => {
    const itens = [item('1', 'M13-24', 'NE', 50)];
    const c = (q: number) => [{ id: 'z', numero: 1, linhas: [{ categoriaGTA: 'M13-24', quantidade: q }] }];
    expect(saldoCarretas(itens, c(40))[0].falta).toBe(10);
    expect(validarCarretas(itens, c(40), String)).toEqual([]);
    expect(validarCarretas(itens, c(51), String)).toHaveLength(1);
  });
});
