import { describe, expect, it } from 'vitest';
import type { Celula } from '../venda/planilha';
import { calcularDesempenho, completo, consumoPorDiaria, custoDaDieta, custosPorGrupo, hectares, necessidades, pendencias, type OrcamentoCompleto } from './plano';
import { lerPlanilhaCompleta } from './planilha-plano';
import { precosVazios } from './mercado';
import { fazendasVazias } from './rebanho';

const doze = (...v: number[]) => Array.from({ length: 12 }, (_, i) => v[i] ?? 0);
/** números inventados */
function exemplo(): OrcamentoCompleto {
  const fazendas = fazendasVazias();
  fazendas.Verde = { macho: { inicial: 100, compra: doze(0, 50), abate: doze() }, femea: { inicial: 0, compra: doze(), abate: doze() }, mortalidade: 0 };
  const precos = precosVazios();
  precos.sp = doze().map(() => 300);
  precos.mercados[0].km = 0;
  return completo({
    precos,
    id: 'o', ano: 2027, nome: 'T', situacao: 'rascunho', fazendas, criadoEm: '', criadoPor: '',
    insumos: [
      { id: 'mi', nome: 'Milho', grupo: 'alimento', unidade: 'kg', ms: { Verde: 0.8 }, preco: { Verde: 1.6 } }, { id: 'si', nome: 'Silagem', grupo: 'alimento', unidade: 'kg', ms: { Verde: 0.4 }, preco: { Verde: 0.2 } },
      { id: 'va', nome: 'Vacina', grupo: 'medicamento', unidade: 'dose', preco: { Verde: 2 } }, { id: 'ad', nome: 'Adubo', grupo: 'fertilizante', unidade: 'kg', preco: { Verde: 3 } },
    ],
    dietas: [{ id: 'd', nome: 'Engorda', fazenda: 'Verde', itens: [{ insumoId: 'mi', inclusao: 0.25 }, { insumoId: 'si', inclusao: 0.75 }] }],
    desempenhos: [{ id: 'x', fazenda: 'Verde', categoria: 'macho', pesoInicial: 300, rc: 0.5, fases: [{ dietaId: 'd', gmd: 1, consumo: 0.02, pesoSaida: 400 }, { dietaId: 'd', gmd: 2, consumo: 0.02, pesoSaida: 600 }] }],
    areas: [{ id: 'a', fazenda: 'Verde', codigo: 'P1', ha: 10, uso: 'Pastejo' }, { id: 'b', fazenda: 'Verde', codigo: 'P2', ha: 5, uso: 'Pastejo' }],
    aplicacoes: [{ id: 'p', fazenda: 'Verde', insumoId: 'ad', dose: 100, meses: [2, 9], areaIds: ['a', 'b'], servicoHa: 20 }],
    protocolos: [{ id: 's', nome: 'Recepção', fazenda: 'Verde', categorias: ['macho'], dias: 30, itens: [{ insumoId: 'va', dose: 2 }] }],
  });
}

describe('dieta e desempenho', () => {
  it('custo por kg de matéria seca = preço ÷ MS × inclusão', () => {
    const o = exemplo();
    expect(custoDaDieta(o.dietas[0], o.insumos).custoMs).toBeCloseTo(0.875, 10);
  });
  it('cada fase começa onde a outra terminou', () => {
    const o = exemplo(), c = calcularDesempenho(o.desempenhos[0], o);
    expect(c.fases.map((f) => [f.pesoEntrada, f.dias, f.msDia])).toEqual([[300, 100, 7], [400, 100, 10]]);
    expect([c.dias, c.gmd, c.arrobas, c.arrobasProduzidas]).toEqual([200, 1.5, 20, 10]);
    expect(c.custo).toBeCloseTo(0.875 * 1700, 6);
  });
  it('consumo no cocho por diária, na média do ciclo', () => {
    const o = exemplo();
    // 8,5 kg de MS por dia × 25% ÷ 0,8
    expect(consumoPorDiaria(o.desempenhos[0], o).get('mi')).toBeCloseTo(2.65625, 8);
  });
});

describe('lista de compra e custo', () => {
  it('soma alimentação, protocolo, adubo e serviço nos meses certos', () => {
    const n = necessidades(exemplo());
    const de = (id: string) => n.find((x) => x.insumo.id === id)!;
    expect(de('mi').meses[0]).toBeCloseTo(100 * 30 * 2.65625, 4);
    expect(de('mi').meses[1]).toBeCloseTo(150 * 30 * 2.65625, 4);
    expect([de('va').meses[1], de('va').meses[2], de('va').custo]).toEqual([0, 100, 200]);
    expect([de('ad').meses[2], de('ad').meses[9], de('ad').total, de('ad').custo]).toEqual([1500, 1500, 3000, 9000]);
    expect(de('servico').custo).toBe(600);
    expect(custosPorGrupo(n).find((g) => g.grupo === 'fertilizante')).toMatchObject({ total: 9000, semPreco: 0 });
  });
  it('aplicação sem mês entra no ano, e sem preço vira pendência', () => {
    const o = exemplo();
    expect(pendencias(o)).toEqual([]);
    o.aplicacoes[0].meses = [];
    o.insumos[2].preco = {};
    o.precos.sp[3] = 0;
    o.dietas[0].itens[0].inclusao = 0.2;
    const g = custosPorGrupo(necessidades(o)).find((x) => x.grupo === 'fertilizante')!;
    expect([g.semMes, g.total]).toEqual([4500, 4500]);
    expect(pendencias(o).map((p) => p.aba).sort()).toEqual(['aplicacoes', 'dietas', 'insumos', 'precos']);
    expect(hectares(o.aplicacoes[0], o.areas)).toBe(15);
  });
});

describe('planilha completa', () => {
  const M = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const v = (fa: string | null, r: string, x: number[]): Celula[] => [null, fa, r, null, ...x];
  const abas: { nome: string; linhas: Celula[][] }[] = [
    { nome: 'Compra', linhas: [[null, null, null, null, ...M], v('Faz. Verde', 'Compra macho', doze(5)), v(null, 'Estoque', doze(105)), v('Faz. Serrinha', 'Compra macho', doze()), v(null, 'Estoque', doze()), v('Faz. Jotabasso', 'Compra fêmea', doze()), v(null, 'Estoque', doze())] },
    { nome: 'Alimentação Faz. Verde', linhas: [
      ['Engorda', 'Inclusão %', 'MS%', 'Macho', 'Fêmea', 'Custo R$/kg', 'Custo'], ['Milho', 0.4, 0.8, 1, 1, 2, 1], ['Silagem', 0.6, 0.4, 1, 1, 0.2, 1], ['Total', 1], [null, null, null, null, null, null, null, null, 'RC%', 0.56],
      ['Suplementação', 'GMD macho', 'Custo', 'Consumo', 'Diária', 'Peso entrada', 'Peso saída'], ['Recria', 1, 1, 0.02, 1, 300, 300], ['Engorda', 1.5, 1, 0.02, 1, 300, 600], ['Total', 1]] },
    { nome: 'Insumos', linhas: [[null, null, 'Calcario kg', 'FULANO L/há'], [null, 'Preço', 0.5, 9], ['Unidade', 'Formato trabalha', 'Pasto', 'Há', 'Retiro', 'Pastagem', 'Lotação UA', 'Total de peso', 'Calcario', '6000123 - FULANO L/há', 'Unidade', 'Calcario'],
      ['ROO', 'Capineira', 'X1', 10, 'R', 'CAPIM', 2, 0, 1000, 2, 'ROO', 10000], ['ROO', 'Pastejo', 'X2', 5, 'R', 'CAPIM', 2, 0, null, 2, 'ROO', 0]] },
    { nome: 'Sanidade', linhas: [[null, null, 'Faz. Verde', 'Compra'], [null, null, 'Recria', 'Engorda'], [null, 'Brinco - Marca', 1], [null, 'Vermífugo ml - Marca', 10, 20]] },
  ];
  it('lê dietas, desempenho, pastos, doses, preços e protocolos', () => {
    const o = lerPlanilhaCompleta(abas);
    expect(o.dietas[0]).toMatchObject({ nome: 'Engorda', fazenda: 'Verde' });
    expect(o.desempenhos).toHaveLength(1);
    expect(o.desempenhos[0]).toMatchObject({ pesoInicial: 300, rc: 0.56, fases: [{ dietaId: o.dietas[0].id, gmd: 1.5, pesoSaida: 600 }] });
    expect(o.areas.map((a) => [a.codigo, a.uso])).toEqual([['X1', 'Capineira'], ['X2', 'Pastejo']]);
    const p = (nome: string) => o.insumos.find((i) => i.nome === nome)!;
    expect([p('Calcario').preco.Verde, p('FULANO').preco.Verde, p('FULANO').unidade]).toEqual([0.5, 9, 'L']);
    expect(o.aplicacoes.map((a) => a.areaIds.length)).toEqual([1, 2]);
    expect(o.protocolos.map((x) => [x.nome, x.itens.length, x.categorias])).toEqual([['Recepção', 2, ['macho']], ['Entrada na engorda', 1, ['macho']]]);
  });
});
