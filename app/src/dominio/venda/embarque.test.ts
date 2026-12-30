import { desdeOInicio } from './inicio';
import { describe, expect, it } from 'vitest';
import { acertosDoRelatorio, animaisDoRelatorio, resumirEmbarques, resumirLotes } from '../../integracoes/multbovinos-lotes';
import { avisosDoDia, diaMaisPerto, diaSemana, ID_DIAS, textoDias } from './dia-embarque';
import { caixaPorMes, comEmbarques, comRelatorio, conferencias, contaLote, situacaoNoventena, type Lote, type Trava } from './plataforma';
import { noventena } from './trava';

const lote = (x: Partial<Lote> = {}): Lote => ({ id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 4, engordaData: '2026-09-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55, ...x });
const CAB = ['Lote Finalidade', 'Sexo', 'Raça', 'Data Certificação SISBOV', 'Data Peso Inicial', 'Peso Inicial', 'Data Penúltimo Peso', 'Penúltimo Peso', 'Data Último Peso', 'Último Peso', 'Data Venda', 'Peso Venda', 'Cliente'];
const ler = (linhas: (string | number | null)[][]) => animaisDoRelatorio([{ nome: 'R', linhas: [CAB, ...linhas] }], 'Data Certificação SISBOV');
const vendido = (x: { lote?: string; ini?: number; fim?: number; cliente?: string } = {}) => [x.lote ?? 'ROO-1', 'M', 'NELORE', '01/02/2026', '01/03/2026', x.ini ?? 300, '01/09/2026', 400, '10/12/2026', x.fim ?? 550, '10/12/2026', x.fim ?? 550, x.cliente ?? 'FRIGORIFICO A'];
const vivo = (sisbov: string | null, ultimo = '01/09/2026') => ['ROO-1', 'M', 'NELORE', sisbov, '01/03/2026', 300, '20/03/2026', 310, ultimo, 400, null, null, null];

describe('noventena pela certificação do SISBOV', () => {
  it('um animal certificado depois não segura os outros', () => {
    const r = resumirLotes(ler([...Array.from({ length: 39 }, () => vivo('12/05/2026')), vivo('13/11/2026')]), '2026-12-27')[0].retrato;
    expect(r).toMatchObject({ dataSisbov: '2026-05-12', sisbovDepois: { animais: 1, data: '2026-11-13' } });
    expect(noventena(r.dataSisbov!, '2026-12-28').liberadoEm).toBe('2026-08-10');
  });
  it('parte grande certificada depois segura o lote', () => {
    const r = resumirLotes(ler([...Array.from({ length: 30 }, () => vivo('03/08/2026')), ...Array.from({ length: 10 }, () => vivo('10/08/2026'))]), '2026-12-27')[0].retrato;
    expect(r).toMatchObject({ dataSisbov: '2026-08-10' });
    expect(r.sisbovDepois).toBeUndefined();
  });
  it('a data do Multbovinos vale sobre a antiga; faltando muito animal, fica a antiga', () => {
    const m = (semSisbov: number) => [{ nome: 'ROO-1', propriedade: 'V', sexo: 'Macho', raca: 'NELORE', retrato: { em: '2026-12-27', cabecas: 4, semSisbov, dataSisbov: '2026-05-12', fornecedores: [] } }];
    expect(comRelatorio([lote({ dataSisbov: '2026-11-13' })], m(0))[0].dataSisbov).toBe('2026-05-12');
    expect(comRelatorio([lote({ dataSisbov: '2026-11-13' })], m(3))[0].dataSisbov).toBe('2026-11-13');
  });
  it('liberado só depois que a data passa', () => {
    expect(situacaoNoventena(noventena('2026-05-12', '2026-12-28'), '2026-12-27')).toBe('liberado');
    expect(situacaoNoventena(noventena('2026-12-17', '2027-04-01'), '2026-12-27')).toBe('aguarda');
    expect(situacaoNoventena(noventena('2026-12-17', '2027-03-01'), '2026-12-27')).toBe('nao_atende');
    // embarque atrasado de lote que já liberou não é problema de noventena
    const atrasado = noventena('2026-09-04', '2026-02-25');
    expect([situacaoNoventena(atrasado, '2026-12-27'), situacaoNoventena(atrasado, '2026-12-27', true)]).toEqual(['liberado', 'nao_atende']);
  });
});

describe('pesagens e GPD', () => {
  it('lê recepção, segunda e terceira, na data da maioria', () => {
    const r = resumirLotes(ler([vivo('01/02/2026'), vivo('01/02/2026'), vivo('01/02/2026', '20/12/2026')]), '2026-12-27')[0].retrato;
    expect(r.pesagens).toEqual([{ data: '2026-03-01', pesoKg: 300, animais: 3 }, { data: '2026-03-20', pesoKg: 310, animais: 3 }, { data: '2026-09-01', pesoKg: 400, animais: 3 }]);
    expect(r.dataUltimoPeso).toBe('2026-09-01');
    expect(r.gpd).toBeCloseTo(300 / (184 * 2 + 294), 9);
  });
});

describe('todas as pesagens do lote', () => {
  const ler2 = (v: (string | null)[]) => resumirLotes(animaisDoRelatorio([{ nome: 'R', linhas: [['Lote Finalidade', 'Todas as Pesagens'], ...v.map((x) => ['ROO-1', x])] }]), 'x')[0].retrato.todasPesagens;
  it('junta dias seguidos com animais diferentes e separa quando o mesmo animal volta', () => {
    expect(ler2(['03/07/2026=240;05/07/2026=250;17/11/2026=341.5', '04/07/2026=200;05/07/2026=210;17/11/2026=300', '04/07/2026=220;05/07/2026=230;17/11/2026=310']))
      .toEqual([{ data: '2026-07-04', pesoKg: 220, animais: 3 }, { data: '2026-07-05', pesoKg: 230, animais: 3 }, { data: '2026-11-17', pesoKg: 317.1666666666667, animais: 3 }]);
  });
  it('pesagem de poucos animais não aparece, e o relatório sem a coluna segue valendo', () => {
    const lote30 = Array.from({ length: 30 }, (_x, k) => (k ? '01/03/2026=300' : '01/03/2026=300;20/03/2026=310'));
    expect(ler2(lote30)).toEqual([{ data: '2026-03-01', pesoKg: 300, animais: 30 }]);
    expect(ler2([null])).toBeUndefined();
  });
});

describe('embarques', () => {
  const es = resumirEmbarques(ler([vendido(), vendido({ ini: 320, fim: 570 }), vendido({ lote: 'ROO-2' })]));
  it('um por lote e dia, com GPD = ganho ÷ dias', () => {
    expect(es.map((e) => e.lote)).toEqual(['ROO-1', 'ROO-2']);
    expect(es[0]).toMatchObject({ data: '2026-12-10', cabecas: 2, pesoKg: 560, frigorifico: 'FRIGORIFICO A', pesoInicialKg: 310, dataEngorda: '2026-09-01', pesoEngordaKg: 400, dias: 284 });
    expect(es[0].gpd).toBeCloseTo(250 / 284, 9);
    expect(es[0].gpdEngorda).toBeCloseTo(160 / 100, 9);
  });
  it('saiu mais do que ficou: o lote embarcou com o peso real e guarda o plano', () => {
    const [l] = comEmbarques([lote()], es, []);
    expect(l).toMatchObject({ embarcadoEm: '2026-12-10', cabecas: 2, cabecasPlano: 4 });
    const c = contaLote(l, []);
    expect(c.plano).toMatchObject({ data: '2026-12-10', pesoKg: 500, cabecas: 4 });
    expect(c.arrobas).toBeCloseTo((2 * 560 * 0.55) / 15, 6);
  });
  it('sobra de lote embarcado antes do site não vira plano de cabeças', () => {
    const muitos = es.map((e) => ({ ...e, cabecas: 133 }));
    expect(contaLote(comEmbarques([lote({ cabecas: 2 })], muitos, [])[0], []).plano.cabecas).toBeUndefined();
  });
  it('embarque parcial e venda antes da entrada não encerram o lote', () => {
    const naFazenda = [{ nome: 'ROO-1', propriedade: 'V', sexo: 'Macho', raca: 'NELORE', retrato: { em: '2026-12-27', cabecas: 90, semSisbov: 0, fornecedores: [] } }];
    const [p] = comEmbarques([lote({ cabecas: 92 })], es, naFazenda);
    expect(p.embarcadoEm).toBeUndefined();
    expect(p.embarques).toHaveLength(1);
    expect(comEmbarques([lote({ engordaData: '2026-12-20' })], es, [])[0].embarques).toBeUndefined();
  });
  it('avisa trava em aberto de lote que já embarcou', () => {
    const t: Trava = { id: 't', data: '2026-10-01', mesVencimento: '2027-01', ferramenta: 'ndf', contraparte: 'X', contratos: 2, valorTravado: 350, base: -0.02, liquidacoes: [], lote: 'ROO-1' };
    const saiu = (data: string) => conferencias([], [{ ...comEmbarques([lote()], es, [])[0], embarcadoEm: data }], [t], '2026-12-29').map((a) => a.tipo);
    expect(saiu('2026-12-28')).toContain('Liquidar trava');
    // antes do início da plataforma nada é cobrado
    expect(saiu('2026-12-27')).toEqual([]);
    const programado = (data: string) => conferencias([], [{ ...lote(), embarcadoEm: undefined, embarqueNegociado: data }], [t], '2026-12-29').map((a) => a.tipo);
    expect(programado('2026-12-28')).toEqual(expect.arrayContaining(['Embarque atrasado', 'Liquidar trava']));
    expect(programado('2026-12-27')).toEqual([]);
    const c = contaLote(lote(), [t]);
    expect(c.precoTravado).toBe(350);
    expect(c.precoDerivativo).toBeCloseTo(343, 9);
  });
});

describe('liquidar trava um dia antes do embarque programado', () => {
  const t: Trava = { id: 't', data: '2026-10-01', mesVencimento: '2027-01', ferramenta: 'ndf', contraparte: 'X', contratos: 6, valorTravado: 350, liquidacoes: [], lote: 'ROO-1' };
  const l: Lote = { ...lote(), embarcadoEm: undefined, embarques: undefined, embarqueNegociado: '2027-01-15' };
  const avisos = (hoje: string, x = t, y = l) => conferencias([], [y], [x], hoje).filter((a) => a.tipo === 'Liquidar trava').map((a) => a.texto);
  it('aparece na véspera, não antes, e fica até liquidar', () => {
    expect(avisos('2027-01-13')).toEqual([]);
    expect(avisos('2027-01-14')).toEqual(['ROO-1 embarca amanhã, 15/01/2027 (sexta), e a trava (NDF) ainda tem 6 contratos em aberto.']);
    expect(avisos('2027-01-15')[0]).toContain('embarca hoje');
    expect(avisos('2027-01-16')[0]).toContain('tinha embarque programado para 15/01/2027');
    expect(avisos('2027-01-14', { ...t, liquidacoes: [{ id: 'q', data: '2027-01-14', contratos: 6, preco: 340, tipo: 'liquidacao' }] })).toEqual([]);
  });
  it('trava que vence antes do embarque é de rolar, não de liquidar', () => {
    expect(avisos('2026-12-31', { ...t, mesVencimento: '2026-12' }, { ...l, embarqueNegociado: '2027-01-01' })).toEqual([]);
  });
  it('trava com vários lotes mostra a parte deste', () => {
    expect(avisos('2027-01-14', { ...t, lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 4, 'ROO-2': 2 } })[0]).toContain('tem 4 contratos em aberto.');
    expect(avisos('2027-01-14', { ...t, lote: 'ROO-1 / ROO-2' })[0]).toContain('tem 3 contratos em aberto, dividindo por igual entre 2 lotes.');
  });
});

describe('acerto do frigorífico', () => {
  const cab = ['Lote Finalidade', 'SISBOV', 'Data Peso Inicial', 'Peso Inicial', 'Data Venda', 'Peso Venda'];
  const animais = (ids: string[]) => animaisDoRelatorio([{ nome: 'R', linhas: [cab, ...ids.map((s) => ['ROO-1', s, '01/03/2026', 300, '10/12/2026', 580])] }]);
  const venda = (linhas: (string | number | null)[][]) => acertosDoRelatorio([{ nome: 'V', linhas: [['Vendas de Animais (Analítico)'], ['Data', 'Documento', 'Nº SISBOV', 'Peso', 'Peso frigorífico (KG)', 'Peso frigorífico (@)', 'Valor Animal', 'Valor Desconto', 'Valor Bonificação', 'Valor Líquido', 'Valor Líquido Venda'], ...linhas] }]);
  const pago = (s: string, data = '10/12/2026') => [data, '22932', s, 584, 320, 21.333, 9653.16, 1158.38, 0, '8494.780', 99999];

  it('soma o líquido por animal, pelo SISBOV e dia da venda; valor zerado ainda não é acerto', () => {
    const [e] = resumirEmbarques(animais(['1', '2', '3']), venda([pago('1'), pago('2'), ['10/12/2026', '22932', '3', 584, 0, 0, null, 0, 0, null, 0], pago('3', '10/11/2025')])!);
    expect(e.acerto).toEqual({ animais: 2, liquido: 16989.56, bruto: 19306.32, desconto: 2316.76, bonificacao: 0, arrobas: 42.666, carcacaKg: 640, pesoVivoKg: 1168, documento: '22932' });
    // acerto pela metade aparece, mas o caixa segue no previsto
    expect(comEmbarques([lote({ cabecas: 3 })], [e], [])[0].acerto).toBeUndefined();
  });
  it('com todos acertados, o caixa usa o valor do Multbovinos', () => {
    const es = resumirEmbarques(animais(['1', '2']), venda([pago('1'), pago('2')])!);
    const [l] = comEmbarques([lote({ cabecas: 2, precoVenda: 300 })], es, []);
    expect(l.acerto).toBe(16989.56);
    expect(caixaPorMes([l], [], '2026-12')).toMatchObject([{ mes: '2027-01', vendas: 16989.56 }]);
  });
  it('data e acerto digitados no lote não valem', () => {
    expect(comEmbarques([lote({ embarcadoEm: '2027-04-07', acerto: 5 })], [], [])[0]).toMatchObject({ embarcadoEm: undefined, acerto: undefined, cabecas: 4 });
  });
  it('relatório de animais não é confundido com o do acerto', () => {
    expect(acertosDoRelatorio([{ nome: 'R', linhas: [cab] }])).toBeNull();
  });
});

it('Embarcados começa em 28/12/2026, mas o que saiu antes segue fora da fazenda', () => {
  const e = (data: string) => ({ id: data, lote: 'ROO-1', data, sexo: 'Macho', raca: 'NELORE', cabecas: 4 });
  expect(desdeOInicio([e('2026-12-27'), e('2026-12-28'), e('2027-01-05')]).map((x) => x.data)).toEqual(['2026-12-28', '2027-01-05']);
  expect(comEmbarques([lote({})], [e('2026-12-27')], [])[0].embarcadoEm).toBe('2026-12-27');
});

describe('dia do embarque', () => {
  it('segunda a quinta é o padrão; sexta avisa e sugere a quinta', () => {
    expect(diaSemana('2027-01-01')).toBe('sexta');
    expect(avisosDoDia('2026-12-28', [])).toEqual([]);
    expect(avisosDoDia('2027-01-01', []).join(' ')).toMatch(/Feriado: Confraternização.*sexta/);
    expect(avisosDoDia('2027-01-08', [])[0]).toContain('sexta');
    expect(diaMaisPerto('2027-01-01', [], {}, '2026-12-27')).toBe('2026-12-31');
    expect(diaMaisPerto('2027-01-01', [], {}, '2027-01-01')).toBe('2027-01-04');
  });
  it('aviso cadastrado vale para o frigorífico dele', () => {
    const a = [{ id: 'x', texto: 'Parada', de: '2026-12-28', ate: '2026-12-31', frigorifico: 'A' }];
    expect(avisosDoDia('2026-12-29', a, { frigorifico: 'A' })).toEqual(['Parada']);
    expect(avisosDoDia('2026-12-29', a, { frigorifico: 'B' })).toEqual([]);
    expect(diaMaisPerto('2027-01-01', a, { frigorifico: 'A' }, '2026-12-27')).toBe('2027-01-04');
  });
  it('dias escolhidos trocam o padrão', () => {
    expect(avisosDoDia('2027-01-08', [{ id: ID_DIAS, dias: [1, 5] }])).toEqual([]);
    expect([textoDias([1, 2, 3, 4]), textoDias([5, 1])]).toEqual(['segunda a quinta', 'segunda e sexta']);
  });
});
