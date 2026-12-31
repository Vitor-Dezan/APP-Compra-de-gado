import { describe, expect, it } from 'vitest';
import { estimarAparte } from '../compra/aparte';
import { diasEntre } from '../compra/datas';
import { ajustesDoCaixa, dataNoCaixa, loteDaPosicao, comMultbovinos, apartesDaCompra, avaliarNivel, caixaPorMes, conferencias, contaLote, contaPosicao, contratosAbertos, exposicao, idEscolhaAparte, juntarPosicoes, mudancasDaPosicao, posicoesDaCompra, precoFinalTrava, repartir, resultadoTrava, situacaoTrava, type CompraDoApp, type Lote, type Posicao, type Trava } from './plataforma';
import { lerPlanilha } from './planilha';
import { animaisDoRelatorio, resumirLotes } from '../../integracoes/multbovinos-lotes';
import type { Oportunidade } from '../compra/tipos';

const trava = (x: Partial<Trava> = {}): Trava => ({ id: 't', data: '2026-12-08', mesVencimento: '2027-07', ferramenta: 'ndf', contraparte: 'X', contratos: 7, valorTravado: 364, liquidacoes: [], ...x });
const pos = (x: Partial<Posicao> = {}): Posicao => ({ id: 'p', origem: 'manual', fazenda: 'Verde', dataLancada: '2026-12-08', sexo: 'Macho', raca: 'Nelore', cabecas: 168, arrobasAbate: 22.54, dias: 233, percentual: 0.8, ...x });
const lote = (x: Partial<Lote> = {}): Lote => ({ id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55, ...x });

describe('travas', () => {
  it('SERR-74: liquidar 7 contratos a 405,50 dá -R$ 95.865', () => {
    const t = trava({ liquidacoes: [{ id: '1', data: '2027-07-01', contratos: 7, preco: 405.5, tipo: 'liquidacao' }] });
    expect(resultadoTrava(t)).toBeCloseTo(-95865, 6);
    expect(situacaoTrava(t)).toBe('Liquidada');
  });
  it('termo é entrega física; knock-in sem barreira não paga na alta', () => {
    const l = [{ id: '1', data: '2027-07-01', contratos: 7, preco: 405.5, tipo: 'liquidacao' as const }];
    expect(resultadoTrava(trava({ ferramenta: 'termo', liquidacoes: l }))).toBe(0);
    expect(resultadoTrava(trava({ ferramenta: 'knockin', liquidacoes: l }))).toBe(0);
    expect(resultadoTrava(trava({ ferramenta: 'knockin', tocouBarreira: true, liquidacoes: l }))).toBeLessThan(0);
  });
  it('parcial e rolada; no dia seguinte ao fim do mês está vencida', () => {
    const q = (tipo: 'rolagem', contratos: number) => [{ id: '1', data: '2027-07-01', contratos, tipo }];
    expect(situacaoTrava(trava({ liquidacoes: q('rolagem', 3) }))).toBe('Parcial');
    expect(contratosAbertos(trava({ liquidacoes: q('rolagem', 3) }))).toBe(4);
    expect(situacaoTrava(trava({ liquidacoes: q('rolagem', 7) }))).toBe('Rolada');
    expect(situacaoTrava(trava(), '2027-07-31')).toBe('Aberta');
    expect(situacaoTrava(trava(), '2027-08-01')).toBe('Vencida');
    expect(exposicao([], [], [trava()], '2027-08-01')).toEqual([]);
    expect(situacaoTrava(trava({ liquidacoes: q('rolagem', 7) }), '2027-08-01')).toBe('Rolada');
  });
  it('preço final soma base, bonificação e desconta a opção', () => {
    expect(precoFinalTrava(trava({ valorTravado: 400, base: -0.02, bonificacoes: 5, custoOpcao: 2.5 }))).toBeCloseTo(394.5, 6);
  });
  it('avalia contra o equilíbrio e o previsto', () => {
    const p = { equilibrio: 381, precoPrevisto: 402 };
    expect([370, 390, 402].map((x) => avaliarNivel(p, x).tipo)).toEqual(['ruim', 'atencao', 'bom']);
  });
});

describe('compras a travar', () => {
  it('ROO-288: 11,47 contratos, executar 9; rolar não conta duas vezes', () => {
    const velha = trava({ id: 'a', posicaoId: 'p', contratos: 9, liquidacoes: [{ id: '1', data: '2027-06-01', contratos: 9, tipo: 'rolagem' }] });
    const nova = trava({ id: 'b', posicaoId: 'p', contratos: 9, rolagemDe: 'a' });
    const c = contaPosicao(pos(), [velha, nova]);
    expect(c.contratosCalculados).toBeCloseTo(11.47, 2);
    expect(c.paraExecutar).toBe(9);
    expect(c.executados).toBe(9);
    expect(c.pendentes).toBe(0);
    expect(contaPosicao(pos(), []).pendentes).toBe(-9);
  });
  const op = {
    id: 'x', numero: 1, controle: 'C', fornecedorBP: '1', fazendaId: 'Verde', responsavelTecnicoId: 'r', tipoCompra: 'normal', status: 'compra_finalizada',
    numeroPedidoSAP: '4500000001', precoB3: 402, criadoEm: '2026-12-01T12:00:00Z', criadoPor: 'u', anexos: [], finalizadaEm: '2026-12-01T12:00:00Z',
    itens: [
      { id: '1', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 100, rc: 0.5, valorArrobaNegociado: 476, pesoMedioEstimadoKg: 330 },
      { id: '2', categoriaGTA: 'F13-24', raca: 'NE', quantidade: 50, rc: 0.5, valorArrobaNegociado: 440, pesoMedioEstimadoKg: 300 },
    ],
  } as unknown as Oportunidade;
  const compra = { op, animais: [], gtas: [], desembarques: [], fornecedor: 'F' } as CompraDoApp;

  it('compra finalizada vira uma linha por sexo e raça, com data e equilíbrio', () => {
    const ps = posicoesDaCompra(compra);
    expect(ps.map((p) => [p.sexo, p.cabecas])).toEqual([['Macho', 100], ['Fêmea', 50]]);
    for (const p of ps) {
      expect(p.dias).toBeGreaterThan(0);
      expect(p.arrobasAbate).toBeGreaterThan(10);
      expect(p.equilibrio).toBeGreaterThan(200);
      expect(p.precoPrevisto).toBe(402);
    }
  });
  it('grava só o que mudou e não duplica pedido que veio da planilha', () => {
    const [p] = posicoesDaCompra(compra);
    const g = mudancasDaPosicao(p, { ...p, percentual: 0.5 });
    expect(Object.keys(g).sort()).toEqual(['id', 'oportunidadeId', 'origem', 'percentual']);
    expect(juntarPosicoes([compra], [g])[0]).toMatchObject({ percentual: 0.5, cabecas: 100 });
    expect(juntarPosicoes([compra], [pos({ origem: 'planilha', pedido: '4500000001' })])).toHaveLength(1);
    expect(juntarPosicoes([], [g])).toHaveLength(0);
  });
});

describe('uma trava por aparte', () => {
  const animais = Array.from({ length: 150 }, (_, k) => ({ id: 'a' + k, mapaId: 'm', idUsual: String(k + 1), categoriaGTA: 'M13-24', pesoVivoKg: 260 + k })) as unknown as CompraDoApp['animais'];
  const op = { id: 'y', numero: 2, controle: 'C', fornecedorBP: '1', fazendaId: 'Verde', responsavelTecnicoId: 'r', tipoCompra: 'normal', status: 'compra_finalizada', numeroPedidoSAP: '4500000002', precoB3: 402,
    criadoEm: '2026-12-01T12:00:00Z', criadoPor: 'u', anexos: [], finalizadaEm: '2026-12-01T12:00:00Z', itens: [{ id: '1', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 150, rc: 0.5, valorArrobaNegociado: 476 }] } as unknown as Oportunidade;
  const base = { op, animais, gtas: [], desembarques: [], fornecedor: 'F', neg: { dataEmbarque: '2026-12-01' } } as unknown as CompraDoApp;
  const com = (n: number) => ({ ...base, aparte: { cabecasPorBaia: 150, diferencaKg: 30, quantidadeLotes: n } });

  it('3 apartes dão 3 linhas: mesma conta do app de compra e mesmo total de cabeças', () => {
    const ps = posicoesDaCompra(com(3));
    const e = estimarAparte({ op, animais, dataEmbarque: '2026-12-01', parametros: com(3).aparte });
    expect(ps).toHaveLength(3);
    expect(ps.map((p) => [p.aparte, p.apartes, p.cabecas])).toEqual([[1, 3, 50], [2, 3, 50], [3, 3, 50]]);
    expect(ps.map((p) => contaPosicao(p, []).dataVenda)).toEqual(e.lotes.map((l) => l.dataAbate));
    expect(ps.map((p) => contaPosicao(p, []).mesTrava)).toEqual(e.lotes.map((l) => l.contrato.mes));
    expect(ps[0].dias).toBeLessThan(ps[2].dias); // o pesado sai antes
    expect(new Set(ps.map((p) => p.id)).size).toBe(3);
    const [inteira] = posicoesDaCompra(base);
    expect(ps[0].id).toBe(inteira.id); // trava antiga continua ligada
    for (const p of ps) expect(Math.abs(p.equilibrio! - inteira.equilibrio!)).toBeLessThan(40);
  });
  it('usa o aparte da negociação e 1 aparte volta a ser uma linha só', () => {
    expect(posicoesDaCompra({ ...base, neg: { ...base.neg!, aparte: com(4).aparte } })).toHaveLength(4);
    expect(posicoesDaCompra(com(1))[0].apartes).toBeUndefined();
  });
  it('a escolha gravada vale, e números digitados antes dela não', () => {
    const escolha = { id: idEscolhaAparte('y'), origem: 'compra' as const, oportunidadeId: 'y', apartesEscolhidos: 3 };
    const [p] = posicoesDaCompra(base);
    const g = mudancasDaPosicao(p, { ...p, dias: 10, percentual: 0.5 });
    const js = juntarPosicoes([base], [escolha, g]);
    expect(js).toHaveLength(3);
    expect(js[0].dias).not.toBe(10);
    expect(js[0].percentual).toBe(0.5);
    // do que veio da compra, só trava e lote mudam aqui
    const g2 = mudancasDaPosicao(js[1], { ...js[1], dias: 300, cabecas: 999, lote: 'ROO-9', ferramenta: 'termo' });
    expect(juntarPosicoes([base], [escolha, g2])[1]).toMatchObject({ dias: js[1].dias, cabecas: 50, lote: 'ROO-9', ferramenta: 'termo' });
    // número gravado por uma versão antiga também não vale mais
    expect(juntarPosicoes([base], [escolha, { ...g2, cabecas: 172 }])[1].cabecas).toBe(50);
    expect(apartesDaCompra(js[2], js).map((x) => x.aparte)).toEqual([1, 2, 3]);
  });
  it('as cabeças são as da pesagem; o desembarque só tira mortos e faltantes, nunca soma', () => {
    const gtas = [{ id: 'g', linhas: [{ categoriaGTA: 'M13-24', machos: 200, femeas: 0 }] }];
    const des = (mortos: number) => [{ id: 'd', gtaId: 'g', criadoEm: '2026-12-02T12:00:00Z', excedentes: [{ categoriaGTA: 'M13-24', quantidade: 30 }], ocorrencias: [], linhas: [{ categoriaGTA: 'M13-24', vivos: 200 - mortos, mortos, faltantes: 0 }] }];
    const soma = (mortos: number) => posicoesDaCompra({ ...com(2), gtas, desembarques: des(mortos) } as unknown as CompraDoApp).reduce((s, p) => s + p.cabecas, 0);
    expect(soma(0)).toBe(150);
    expect(soma(2)).toBe(148);
  });
  it('lote do aparte nasce com o GMD, os dias e o rendimento da compra e fecha as mesmas @', () => {
    for (const p of posicoesDaCompra(com(2))) {
      const l = { ...loteDaPosicao(p), id: 'l' } as Lote;
      const c = contaLote(l);
      expect(l.recria!.gmd).toBeCloseTo(p.premissas!.gmdRecria, 3);
      expect(c.arrobasPorCabeca).toBeCloseTo(p.arrobasAbate, 0);
      expect(Math.abs(diasEntre(contaPosicao(p, []).dataVenda, c.dataEmbarque))).toBeLessThanOrEqual(1);
    }
  });
  it('peso do Multbovinos entra sem descontar a quebra de novo e os dias de recria se ajustam', () => {
    const l = loteDaPosicao(posicoesDaCompra(com(2))[0]);
    const alvo = l.recria!.pesoKg + l.recria!.gmd * l.recria!.dias;
    const n = comMultbovinos(l, { nome: 'ROO-5', sexo: 'Macho', raca: 'Nelore', retrato: { em: '2027-01-01', cabecas: 70, pesoInicialKg: l.recria!.pesoKg - 20, semSisbov: 0, fornecedores: [] } });
    expect(n).toMatchObject({ nome: 'ROO-5', cabecas: 70 });
    expect(n.recria!.pesoKg).toBeCloseTo(l.recria!.pesoKg - 20, 1);
    expect(n.recria!.dias).toBeGreaterThan(l.recria!.dias);
    expect(Math.abs(n.recria!.pesoKg + n.recria!.gmd * n.recria!.dias - alvo)).toBeLessThan(1);
  });
  it('mortes no desembarque baixam as cabeças sem sobrar nem faltar', () => {
    expect(repartir([50, 50, 50], 148)).toEqual([50, 49, 49]);
    expect(repartir([1, 1, 1], 0)).toEqual([0, 0, 0]);
  });
});

describe('lotes, exposição, avisos e caixa', () => {
  it('soma lote e compra sem lote, e separa travado de exposto', () => {
    const l = lote();
    const c = contaLote(l);
    const semLote = pos({ dataLancada: '2027-01-01', dias: 100, cabecas: 10, arrobasAbate: 20 });
    const comLote = pos({ id: 'q', lote: 'ROO-1', dataLancada: '2027-01-01', dias: 100 });
    const m = exposicao([semLote, comLote], [l], [trava({ mesVencimento: '2027-04', contratos: 2 })], '2027-01-10');
    expect(m).toHaveLength(1);
    expect(m[0].producao).toBeCloseTo(c.arrobas + 200, 6);
    expect(m[0].totalTravado).toBe(660);
    expect(m[0].semTrava).toBeCloseTo(c.arrobas + 200 - 660, 6);
  });
  it('avisa rolagem, noventena, quantidade e contratos que faltam', () => {
    const l = lote({ dataSisbov: '2027-03-01', multbovinos: { em: '2027-01-10', cabecas: 98, semSisbov: 0, fornecedores: [] } });
    const t = trava({ lote: 'ROO-1 / ROO-2', mesVencimento: '2027-03' });
    const tipos = conferencias([pos()], [l], [t], '2027-01-10').map((x) => x.tipo);
    for (const x of ['Rolar trava', 'Noventena', 'Quantidade', 'Falta travar']) expect(tipos).toContain(x);
    expect(contaLote(l, [t]).contratosTravados).toBe(3.5);
  });
  it('o caixa usa o acerto; sem ele, o preço da trava, 31 dias depois do embarque', () => {
    const t = trava({ lote: 'ROO-1', valorTravado: 400 });
    const l = lote();
    const [m] = caixaPorMes([l], [t], '2027-01');
    expect(m.mes).toBe('2027-05');
    expect(m.vendas).toBeCloseTo(contaLote(l).arrobas * 400, 4);
    expect(caixaPorMes([lote({ acerto: 5 })], [t], '2027-01')[0].vendas).toBe(5);
    expect(caixaPorMes([l], [], '2027-01')[0].lotesSemPreco).toBe(1);
  });
  it('o ajuste do derivativo entra no caixa no dia útil seguinte (D+1)', () => {
    expect(['2026-12-31', '2027-01-08', '2027-01-13', '2027-04-30'].map(dataNoCaixa)).toEqual(['2027-01-04', '2027-01-11', '2027-01-14', '2027-05-03']);
    const liq = (id: string, data: string) => ({ id, data, contratos: 1, preco: 374, tipo: 'liquidacao' as const });
    const t = trava({ liquidacoes: [liq('a', '2026-12-29'), liq('b', '2026-12-31')] });
    // vendido a 364 e encerrado a 374: 1 contrato de 330 @ paga R$ 3.300
    expect(caixaPorMes([], [t], '2026-12').map((m) => [m.mes, m.ajustes])).toEqual([['2026-12', -3300], ['2027-01', -3300]]);
    // executada em dezembro, aparece em janeiro mesmo com o caixa começando em janeiro
    expect(caixaPorMes([], [t], '2027-01')).toHaveLength(1);
    expect(ajustesDoCaixa([{ ...t, ferramenta: 'termo' }])).toEqual([]);
  });
});

describe('importações', () => {
  const d = (s: string) => new Date(s + 'T00:00:00Z');
  const abas = [
    { nome: 'Compras de Gado', linhas: [['título'], ['Pedido', 'Fornecedor', 'Unidade', 'Data', 'Sexo', 'Qtd. cab', '@ Abate', 'Data Venda', 'Para Executar', 'Termo', 'NDF', 'Lote Venda'],
      [4500000001, 'F', 'Faz. Verde', d('2026-12-08'), 'M - Nelore', 168, 22.54, d('2027-07-29'), 9, true, false, 'ROO-288'], ['Total']] },
    { nome: 'BOI FIXADO', linhas: [['Data da Negociação', 'Mês Vencimento', 'Ano', 'Operação', 'Contratos', 'Valor @ travada', 'Diferencial de Base R$', 'Situação', 'Liquidado / NDF', 'Lote de finalidade'],
      [d('2026-10-01'), 'Março', 2027, 'NDF - ABC', 7, 364, -0.02, 'NDF Liquidada', 405.5, 'ROO-288']] },
    { nome: 'Planejamento', linhas: [['Unidade', 'Lote Finalidade', 'Sexo', 'Raça', 'Baia', 'Data entrada (EN)', 'Peso (EN)', 'GMD (EN)', 'Dias (EN)', 'Qtd Cab. (EN)', 'RC%', 'Data de embarque', 'Embarcado'],
      ['Faz. Verde', 'ROO-288', 'Macho', 'Nelore', 'B1', d('2027-01-01'), 400, 1, 100, 168, 0.55, d('2027-04-11'), false],
      ['Faz. Verde', 'ROO-100', 'Macho', 'Nelore', 'B2', d('2026-01-01'), 400, 1, 100, 168, 0.55, d('2026-04-11'), true]] },
  ];
  it('lê as três abas, com caixa de seleção do Excel e códigos que se repetem', () => {
    const r = lerPlanilha(abas);
    expect(r.posicoes).toHaveLength(1);
    expect(r.posicoes[0]).toMatchObject({ pedido: '4500000001', fazenda: 'Verde', dias: 233, ferramenta: 'termo', paraExecutar: 9 });
    expect(r.travas[0]).toMatchObject({ mesVencimento: '2027-03', ferramenta: 'ndf', contraparte: 'ABC', contratos: 7 });
    expect(resultadoTrava(r.travas[0])).toBeCloseTo(-95865, 6);
    expect(r.lotes.map((l) => l.embarcadoEm)).toEqual([undefined, '2026-04-11']);
    expect(lerPlanilha(abas)).toEqual(r);
  });
  it('relatório do Multbovinos: um retrato por lote; o SISBOV mais novo segura a noventena', () => {
    const rel = [{ nome: 'Rel', linhas: [['Lote Finalidade', 'Sexo', 'Último Peso', 'Data Identificação SISBOV', 'Fornecedor'], ['roo-1', 'M', '400,5', '01/02/2027', 'A'], ['ROO-1', 'M', 410.5, d('2027-02-10'), 'B'], ['ROO-2', 'F', null, null, 'A'], ['', 'M', 1, null, '']] }];
    const [a, b] = resumirLotes(animaisDoRelatorio(rel), '2027-03-01');
    expect(a).toMatchObject({ nome: 'ROO-1', sexo: 'Macho', retrato: { cabecas: 2, ultimoPesoKg: 405.5, dataSisbov: '2027-02-10', semSisbov: 0, fornecedores: ['A', 'B'] } });
    expect(b.retrato.semSisbov).toBe(1);
    expect(() => animaisDoRelatorio([{ nome: 'x', linhas: [['a']] }])).toThrow(/Lote Finalidade/);
  });
});
