import { describe, expect, it } from 'vitest';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { comEscolhas, inicioFeito, lotesAtuais, montarInicio } from './inicio';
import { lerPlanilha } from './planilha';
import { comRelatorio, contaLote, entradasPossiveis, contratosAbertos, type Lote, type Posicao, type Trava } from './plataforma';
import { vencimentoTrava } from './trava';

const mb = (nome: string, cabecas = 100, x: Partial<LoteMultbovinos> = {}): LoteMultbovinos => ({ nome, propriedade: 'V', sexo: 'Macho', raca: 'NELORE', retrato: { em: '2026-12-27', cabecas, local: 'B1', semSisbov: 0, dataSisbov: '2026-10-01', fornecedores: [] }, ...x });
const trava = (x: Partial<Trava>): Trava => ({ id: 'pl-trv-1', data: '2026-10-01', mesVencimento: '2027-03', ferramenta: 'ndf', contraparte: 'X', contratos: 10, valorTravado: 380, liquidacoes: [], ...x });
const lote = (x: Partial<Lote>): Lote => ({ id: 'x', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 120, mortes: 2, engordaData: '2026-11-01', engordaPesoKg: 400, engordaGmd: 1.5, engordaDias: 100, rc: 0.55, ...x });
const pos = (x: Partial<Posicao>): Posicao => ({ id: 'pl-pos-1', origem: 'planilha', pedido: '1', fazenda: 'Verde', dataLancada: '2026-12-01', sexo: 'Macho', raca: 'Nelore', cabecas: 50, arrobasAbate: 22, dias: 150, percentual: 0.8, ...x });
const montar = (p: { lotes?: Lote[]; travas?: Trava[]; posicoes?: Posicao[] }, l: LoteMultbovinos[]) => montarInicio({ lotes: [], travas: [], posicoes: [], ...p }, l, () => 'Verde');
const liq = (contratos: number, tipo: 'liquidacao' | 'rolagem' = 'liquidacao') => [{ id: 'p', data: '2026-12-10', contratos, tipo }];

describe('carga inicial', () => {
  it('nome da planilha acha o lote que ganhou letra, sem confundir com outro número', () => {
    const s = new Set(['ROO-207 B', 'ROO-20', 'ROO-203 B', 'ROO-203 C', 'ROO-281']);
    expect(lotesAtuais('ROO-207*', s)).toEqual(['ROO-207 B']);
    expect(lotesAtuais('ROO-203 / ROO-2', s)).toEqual(['ROO-203 B', 'ROO-203 C']);
    expect(lotesAtuais('Guiratinga -> ROO-281', s)).toEqual(['ROO-281']);
  });
  it('trava: só o que falta executar, do dia 28/12 em diante', () => {
    const r = montar({ travas: [
      trava({ id: 'a', mesVencimento: '2026-12', lote: 'ROO-1 / ROO-9', contratos: 36, liquidacoes: liq(23) }),
      trava({ id: 'b', mesVencimento: '2026-11' }), trava({ id: 'c', liquidacoes: liq(10) }), trava({ id: 'd', liquidacoes: liq(10, 'rolagem') }), trava({ id: 'e', lote: 'ROO-9' }),
    ] }, [mb('ROO-1')]);
    expect(r.travas.map((t) => [t.id, t.contratos, contratosAbertos(t), t.lote])).toEqual([['a', 13, 13, 'ROO-1'], ['e', 10, 10, 'ROO-9']]);
    expect(r.travas[0].observacao).toContain('36 contratos, 23 já executados');
    expect(r.travasSemLote.map((t) => t.id)).toEqual(['e']);
    expect(r.ficaramDeFora.travasEncerradas).toBe(3);
  });
  it('lote: quem manda é o Multbovinos; plano é o da planilha', () => {
    const r = montar({ lotes: [lote({}), lote({ nome: 'ROO-2', embarcadoEm: '2026-12-01' }), lote({ nome: 'ROO-3' })] }, [mb('ROO-1', 117), mb('ROO-2', 1)]);
    expect(r.lotes).toHaveLength(1);
    expect(r.lotes[0]).toMatchObject({ id: 'mb-ROO-1', cabecas: 117, mortes: undefined, baia: 'B1', engordaDias: 100, dataSisbov: '2026-10-01' });
    expect(r.pelaCalculadora).toEqual(['ROO-2']);
  });
  it('entrada na engorda futura vira previsão, sem mudar embarque nem arrobas', () => {
    const l = lote({ recria: { data: '2026-06-09', pesoKg: 217.83, gmd: 0.9, dias: 210 }, engordaData: '2027-01-05', engordaPesoKg: 389.72, mortes: undefined, cabecas: 100 });
    const x = montar({ lotes: [l] }, [mb('ROO-1')]).lotes[0];
    expect(x.engordaData).toBeUndefined();
    expect(contaLote(x).dataEmbarque).toBe(contaLote(l).dataEmbarque);
    expect(contaLote(x).arrobas).toBeCloseTo(contaLote(l).arrobas, 0);
  });
  it('compra sem lote: sugere o único igual e leva a trava do mesmo pedido', () => {
    const c = montar({ posicoes: [pos({ cabecas: 132, pedido: '7', lote: 'Aguardando lote' }), pos({ id: 'velha', dataLancada: '2026-01-01' }), pos({ id: 'saiu', lote: 'ROO-9' }), pos({ id: 'ok', lote: 'ROO-2 (45)', precoPrevisto: 11.9 })], travas: [trava({ pedido: '7', lote: 'Aguardando l' })] }, [mb('ROO-1', 132), mb('ROO-2', 132)]);
    expect(c.posicoes.map((p) => [p.id, p.lote, p.precoPrevisto])).toEqual([['ok', 'ROO-2', undefined]]);
    expect(c.semLote.map((s) => s.sugestao)).toEqual(['ROO-1']);
    expect(c.ficaramDeFora.comprasAntigas).toBe(2);
    expect(comEscolhas(c, {}).posicoes).toHaveLength(1);
    const e = comEscolhas(c, { 'pl-pos-1': 'ROO-1' });
    expect([e.posicoes[1].lote, e.travas[0].lote]).toEqual(['ROO-1', 'ROO-1']);
  });
  it('depois de feita não aparece de novo', () => {
    expect([inicioFeito([{ id: 'pl-trv-x' }], []), inicioFeito([{ id: 'abc' }], [{ id: 'op-1' }])]).toEqual([true, false]);
  });
  it('termo sem situação, com a coluna Liquidação cheia, está encerrado', () => {
    const cab = ['Data da Negociação', 'Mês Vencimento', 'Ano', 'Quantidade @', 'Contratos', 'Operação', 'Liquidação', 'Valor @ travada', 'Lote de finalidade'];
    const r = lerPlanilha([{ nome: 'BOI FIXADO', linhas: [cab, ['26/10/2026', 'Dezembro', 2026, 1980, 6, 'Termo - Minerva', 6, 396, 'ROO-1'], ['26/10/2026', 'Dezembro', 2026, 3630, 11, 'Termo - Minerva', null, 404, 'ROO-2']] }]);
    expect(r.travas.map(contratosAbertos)).toEqual([0, 11]);
  });
});

it('vencimento é o último dia do mês', () => {
  expect(['2026-12', '2027-02', '2028-02', '2027-04'].map(vencimentoTrava)).toEqual(['2026-12-31', '2027-02-28', '2028-02-29', '2027-04-30']);
});
it('a última pesagem com pelo menos metade do lote é a de confirmar', () => {
  const r = { ...mb('ROO-1').retrato, cabecas: 100, todasPesagens: [{ data: '2026-07-04', pesoKg: 219, animais: 100 }, { data: '2026-09-04', pesoKg: 274.66, animais: 100 }, { data: '2026-11-17', pesoKg: 341, animais: 98 }, { data: '2026-12-01', pesoKg: 350, animais: 8 }] };
  expect(entradasPossiveis(r, '2026-12-16').map((x) => [x.ordem, x.pesoKg, x.dias, x.perto, x.sugerida])).toEqual([[1, 219, -165, false, false], [2, 274.7, -103, false, false], [3, 341, -29, true, true], [4, 350, -15, true, false]]);
  // só a recepção: nada a confirmar
  expect(entradasPossiveis({ ...r, todasPesagens: r.todasPesagens.slice(0, 1) }, '2026-12-16')[0].sugerida).toBe(false);
  // relatório antigo só tem a primeira e a última
  expect(entradasPossiveis({ ...mb('ROO-1').retrato, dataEntrada: '2026-12-14', pesoInicialKg: 379, dataUltimoPeso: '2027-01-30', ultimoPesoKg: 402 }, '2027-02-06').map((x) => x.sugerida)).toEqual([false, true]);
  expect(entradasPossiveis(undefined, '2027-02-06')).toEqual([]);
});
it('cabeças acompanham o relatório; queda de mais da metade espera o embarque ser registrado', () => {
  const l = lote({ mortes: undefined });
  expect(comRelatorio([l], [mb('ROO-1', 115)])[0].cabecas).toBe(115);
  expect(comRelatorio([l], [mb('ROO-1', 1)])[0].cabecas).toBe(120);
  expect(comRelatorio([lote({ embarcadoEm: '2026-12-01' })], [mb('ROO-1', 1)])[0].cabecas).toBe(120);
});
