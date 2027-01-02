import { describe, expect, it } from 'vitest';
import type { Celula } from '../venda/planilha';
import { avisosDoRebanho, CATEGORIAS, FAZENDAS_ORCAMENTO, fazendasVazias, lerPlanilhaVolume, orcadoPorMes, previstoPorMes, projetar, realizadoPorMes, rebanhoDoRelatorio, totalDoAno, validarOrcamento, type Orcamento } from './rebanho';

const doze = (...v: number[]) => Array.from({ length: 12 }, (_, i) => v[i] ?? 0);
const todas = { fazendas: FAZENDAS_ORCAMENTO, categorias: CATEGORIAS.map((c) => c.id) };
/** números inventados */
function orcamento(): Orcamento {
  const f = fazendasVazias();
  f.Verde = { macho: { inicial: 1000, compra: doze(200, 100), abate: doze(0, 50) }, femea: { inicial: 500, compra: doze(0, 50), abate: doze(100) }, mortalidade: 0.01 };
  f.JB = { macho: { inicial: 0, compra: doze(), abate: doze() }, femea: { inicial: 300, compra: doze(0, 100), abate: doze() }, mortalidade: 0.01 };
  return { id: 'o', ano: 2027, nome: 'Teste', situacao: 'vigente', fazendas: f, criadoEm: '', criadoPor: '' };
}
const CAB = ['Mês', 'Até', 'Fazenda', 'Categoria', 'Estoque Inicial', 'Compra', 'Outras Entradas', 'Abate', 'Morte', 'Estoque Final', 'Diárias'];
const rel = (...l: Celula[][]) => [{ nome: 'Rebanho', linhas: [CAB, ...l] }];
const jan = (final = 1130): Celula[] => ['2027-01', '31/01/2027', 'Fazenda Verde Máximo', 'M', 900, 250, 0, 0, 20, final, 31000];

describe('rebanho orçado', () => {
  it('o estoque desconta a morte do mês anterior, e ela sai dos machos', () => {
    const v = projetar(orcamento().fazendas.Verde);
    expect([v[0].macho.fim, v[0].femea.fim, v[0].macho.morte, v[0].femea.morte]).toEqual([1200, 400, 16, 0]);
    expect([v[1].macho.fim, v[1].femea.fim]).toEqual([1234, 450]);
    expect(v[0].macho.diarias).toBe(36000);
  });
  it('na fazenda que só tem fêmea, a morte sai delas', () => {
    const v = projetar(orcamento().fazendas.JB);
    expect([v[0].femea.morte, v[1].femea.fim, v[1].macho.fim]).toEqual([3, 397, 0]);
  });
  it('soma fazendas e categorias', () => {
    const v = orcadoPorMes(orcamento(), todas);
    expect([v[0].inicial, v[0].fim, totalDoAno(v)!.compra, totalDoAno(v)!.abate]).toEqual([1800, 1900, 450, 150]);
  });
  it('recusa abate maior que o estoque', () => {
    const o = orcamento();
    expect(validarOrcamento(o)).toEqual([]);
    o.fazendas.JB.femea.abate = doze(0, 0, 900);
    expect(validarOrcamento(o)[0]).toMatch(/JB.*03\/2027/);
  });
});

describe('realizado e previsão', () => {
  it('lê o relatório, zera a fazenda sem linha e recusa estoque que não fecha', () => {
    const r = rebanhoDoRelatorio(rel(jan()))!;
    expect(r).toHaveLength(3);
    expect(r.find((x) => x.fazenda === 'Verde')!.macho).toMatchObject({ compra: 250, morte: 20, fim: 1130 });
    expect(r.find((x) => x.fazenda === 'Serrinha')!.macho.fim).toBe(0);
    expect(() => rebanhoDoRelatorio(rel(jan(1)))).toThrow(/não fecha/);
    expect(rebanhoDoRelatorio([{ nome: 'x', linhas: [['Lote Finalidade']] }])).toBeNull();
  });
  it('mês fechado vale o realizado; os próximos seguem o orçado a partir dele', () => {
    const r = rebanhoDoRelatorio(rel(jan()))!;
    const so = { fazendas: ['Verde'] as const, categorias: ['macho'] as const };
    expect(realizadoPorMes(r, 2027, so)[1]).toBeUndefined();
    const p = previstoPorMes(orcamento(), r, '2027-02-10', so);
    expect(p[0]).toMatchObject({ compra: 250, fim: 1130 });
    // 1130 + 100 − 50 − 11 mortes
    expect(p[1]).toMatchObject({ inicial: 1130, compra: 100, abate: 50, morte: 11, fim: 1169 });
  });
  it('mês em andamento vale o maior entre realizado e orçado', () => {
    const p = previstoPorMes(orcamento(), rebanhoDoRelatorio(rel(jan()))!, '2027-01-20', { fazendas: ['Verde'], categorias: ['macho'] });
    expect(p[0].compra).toBe(250);
  });
  it('avisa quando o abate orçado passa do rebanho que existe', () => {
    const o = orcamento();
    o.fazendas.Verde.macho.abate = doze(0, 1250);
    const a = avisosDoRebanho(o, rebanhoDoRelatorio(rel(jan()))!, '2027-02-10').find((x) => x.fazenda === 'Verde' && x.categoria === 'macho');
    expect(a).toMatchObject({ tipo: 'falta', cabecas: 31, mes: '2027-02' });
  });
});

describe('planilha de volume', () => {
  const M = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const l = (fazenda: string | null, r: string, v: number[]): Celula[] => [null, fazenda, r, null, ...v];
  const aba = { nome: 'Compra e Venda Gado', linhas: [[null, null, null, null, ...M],
    l('Faz. Verde', 'Compra macho 13-24', doze(200, 100)), l(null, 'Compra fêmea 05-12', doze(0, 50)), l(null, 'Abate macho', doze(0, 50)), l(null, 'Abate fêmea', doze(100)),
    l(null, 'Estoque garrote', doze(1200, 1234)), l(null, 'Estoque bezerra', doze(400, 450)), l(null, 'Morte', doze(16, 17)),
    l('Faz. Serrinha', 'Compra macho', doze(10)), l(null, 'Abate macho', doze(0)), l(null, 'Estoque', doze(110)),
    l('Faz. Jotabasso', 'Compra fêmea', doze(0, 100)), l(null, 'Abate fêmea', doze(0)), l(null, 'Estoque', doze(300, 397))] as Celula[][] };
  it('tira o estoque inicial e a mortalidade da conta de janeiro', () => {
    const f = lerPlanilhaVolume([aba]);
    expect([f.Verde.macho.inicial, f.Verde.femea.inicial, f.Verde.mortalidade, f.Serrinha.macho.inicial, f.JB.femea.inicial]).toEqual([1000, 500, 0.01, 100, 300]);
    expect(f.Verde.femea.compra[1]).toBe(50);
  });
  it('explica quando não é a planilha certa', () => {
    expect(() => lerPlanilhaVolume([{ nome: 'x', linhas: [['a']] }])).toThrow(/Jan a Dez/);
  });
});
