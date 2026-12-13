import { describe, expect, it } from 'vitest';
import { calcularOportunidade } from './calculos';
import { lerArquivoBalanca, linhasPelaPesagem, rcDaCategoria, resumoPesagem } from './pesagem';
import type { AnimalPesado, ItemOportunidade } from './tipos';
import { validarLinhasContraPesagem } from './validacoes';

const animal = (n: number, peso: number, cat = 'M13-24', carga = 1): AnimalPesado => ({
  id: 'a' + n, mapaId: 'm', idUsual: String(n), categoriaGTA: cat, pesoVivoKg: peso, carga, pesadoEm: '', pesadoPor: 'u',
});
const item = (p: Partial<ItemOportunidade>): ItemOportunidade => ({
  id: 'i', categoriaGTA: 'M13-24', raca: 'CO', quantidade: 0, rc: 0.5, ...p,
});

describe('resumo do mapa de pesagem', () => {
  it('mapa da homologação: 12.046 kg com RC 50% → Total de Arrobas 401,53', () => {
    // 40 animais somando 12.046 kg
    const animais = Array.from({ length: 40 }, (_, k) => animal(k + 1, k < 39 ? 301 : 12046 - 301 * 39));
    const r = resumoPesagem({ itens: [item({ quantidade: 38 })] }, animais);
    expect(r.pesoVivoTotal).toBe(12046);
    expect(r.totalArrobas.toFixed(2)).toBe('401.53');
    expect(r.cabecas).toBe(40);
    expect(r.previstas).toBe(38); // pode pesar mais do que o previsto
  });

  it('usa o RC da linha da categoria e agrupa por carga e categoria', () => {
    const itens = [item({ id: 'm', rc: 0.5 }), item({ id: 'f', categoriaGTA: 'F05-12', rc: 0.48 })];
    expect(rcDaCategoria({ itens }, 'F05-12')).toBe(0.48);
    expect(rcDaCategoria({ itens }, 'M25-36')).toBe(0.5); // sem linha: a primeira
    const r = resumoPesagem({ itens }, [
      animal(1, 300), animal(2, 330), animal(3, 240, 'F05-12', 2), { ...animal(4, 999), excluido: true },
    ]);
    expect(r.cabecas).toBe(3);
    expect(r.grupos.map((g) => [g.carga, g.categoriaGTA, g.cabecas, g.pesoMedio])).toEqual([
      [1, 'M13-24', 2, 315],
      [2, 'F05-12', 1, 240],
    ]);
    expect(r.totalArrobas).toBeCloseTo((630 * 0.5 + 240 * 0.48) / 15, 10);
    expect(r.porCarga).toEqual([
      { carga: 1, cabecas: 2, arrobas: 21 },
      { carga: 2, cabecas: 1, arrobas: expect.closeTo(7.68, 10) },
    ]);
  });
});

describe('ajuste das linhas pela pesagem', () => {
  const animais = [
    animal(1, 300, 'M13-24', 1), animal(2, 320, 'M13-24', 1), animal(3, 340, 'M13-24', 2),
    animal(4, 250, 'F05-12', 2), animal(5, 260, 'F05-12', 2),
  ];
  const originais = [
    item({ id: 'L1', quantidade: 4, valorArrobaNegociado: 330, raca: 'CO', castrado: true }),
    item({ id: 'L2', categoriaGTA: 'F05-12', quantidade: 2, raca: 'AN', valorArrobaNegociado: 310, rc: 0.48 }),
  ];
  let seq = 0;
  const ajust = linhasPelaPesagem(originais, animais, () => 'novo' + ++seq);

  it('uma linha por categoria × carga, soma = animais pesados', () => {
    expect(ajust.map((i) => [i.categoriaGTA, i.carga, i.quantidade])).toEqual([
      ['M13-24', 1, 2], ['F05-12', 2, 2], ['M13-24', 2, 1],
    ]);
    expect(validarLinhasContraPesagem(ajust, animais)).toEqual([]);
  });

  it('herda raça, RC e R$/@ da linha da categoria e reaproveita o id original', () => {
    const [m1, f2, m2] = ajust;
    expect(m1.id).toBe('L1');
    expect(f2.id).toBe('L2');
    expect(m2.id).toBe('novo1');
    expect(m2).toMatchObject({ raca: 'CO', valorArrobaNegociado: 330, rc: 0.5, castrado: true });
    expect(f2).toMatchObject({ raca: 'AN', valorArrobaNegociado: 310, rc: 0.48, castrado: undefined });
  });

  it('o peso médio de cada linha sai dos animais da carga e o valor recalcula', () => {
    const { linhas, indicadores } = calcularOportunidade(
      { itens: ajust } as Parameters<typeof calcularOportunidade>[0],
      animais,
    );
    expect(linhas.map((l) => l.pesoMedioKg)).toEqual([310, 255, 340]);
    // carga 1 machos: 620 kg × 50% ÷ 15 = 20,667 @ × R$ 330
    expect(linhas[0].valor).toBe(6820);
    expect(indicadores.cabecas).toBe(5);
    // mudar a @ depois da pesagem recalcula
    const mais = calcularOportunidade(
      { itens: ajust.map((i) => ({ ...i, valorArrobaNegociado: (i.valorArrobaNegociado ?? 0) + 10 })) } as Parameters<typeof calcularOportunidade>[0],
      animais,
    );
    expect(mais.indicadores.valorAnimais).toBeGreaterThan(indicadores.valorAnimais);
  });

  it('linha com mais animais do que os pesados é recusada', () => {
    const erros = validarLinhasContraPesagem([{ ...ajust[0], quantidade: 3 }, ajust[1], { ...ajust[2], quantidade: 0 }], animais);
    expect(erros.map((e) => e.mensagem).join(' ')).toMatch(/carga 1, mas só 2 foram pesados/);
  });
});

describe('arquivo da balança', () => {
  const cats = ['M13-24', 'F05-12'];
  it('uma coluna = só o peso, aceita vírgula decimal', () => {
    const r = lerArquivoBalanca('312\n298,5\n\nabc\n', cats);
    expect(r.leituras).toEqual([{ pesoVivoKg: 312 }, { pesoVivoKg: 298.5 }]);
    expect(r.ignoradas).toHaveLength(1);
  });
  it('duas colunas = ID e peso (; , tab ou espaço)', () => {
    expect(lerArquivoBalanca('622776;312\n622777,298\n622778\t301\n622779 305', cats).leituras).toEqual([
      { idUsual: '622776', pesoVivoKg: 312 }, { idUsual: '622777', pesoVivoKg: 298 },
      { idUsual: '622778', pesoVivoKg: 301 }, { idUsual: '622779', pesoVivoKg: 305 },
    ]);
  });
  it('cabeçalho com categoria e carga', () => {
    const r = lerArquivoBalanca('﻿Brinco;Peso (kg);Categoria;Carga\n10;312,4;MACHOS 13-24;1\n11;255;FEMEAS 05-12;2', cats);
    expect(r.leituras).toEqual([
      { idUsual: '10', pesoVivoKg: 312.4, categoriaGTA: 'M13-24', carga: 1 },
      { idUsual: '11', pesoVivoKg: 255, categoriaGTA: 'F05-12', carga: 2 },
    ]);
  });
});
