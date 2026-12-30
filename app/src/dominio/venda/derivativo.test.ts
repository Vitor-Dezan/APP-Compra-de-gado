import { describe, expect, it } from 'vitest';
import { acumular, codigoB3, comFechamentos, porcaoDoDia, pregoesDaTrava, precoFence, toqueDaBarreira, validarDerivativo, type FechamentoB3 } from './derivativo';
import { conferencias, contaLote, contratosAbertos, resultadoTrava, situacaoTrava, type Lote, type Trava } from './plataforma';

const base: Trava = { id: 't', data: '2027-01-04', mesVencimento: '2027-01', ferramenta: 'ndf', contraparte: 'BANCO', contratos: 10, valorTravado: 400, liquidacoes: [] };
const dia = (id: string, ajuste: number, maximo = ajuste, ultimo = ajuste): FechamentoB3 => ({ id, contratos: { BGIF27: { ajuste, maximo, ultimo } } });

describe('acumulador de venda', () => {
  // 4 a 8 de janeiro de 2027: cinco pregões, 1 contrato por dia, máximo de 10
  const t: Trava = { ...base, ferramenta: 'acumulador', inicio: '2027-01-04', expiracao: '2027-01-08', gatilho: 380, porDia: 1, contratos: 10 };
  const f = [dia('2027-01-04', 401), dia('2027-01-05', 400), dia('2027-01-06', 380), dia('2027-01-07', 380.05), dia('2027-01-08', 420)];
  it('dobra acima da fixação, uma porção até ela, nada no gatilho ou abaixo, e segue no próximo pregão', () => {
    const a = acumular(t, f, '2027-01-08');
    expect(a.dias.map((d) => [d.efeito, d.total])).toEqual([['dobra', 2], ['simples', 3], ['zero', 3], ['simples', 4], ['dobra', 6]]);
    expect(a).toMatchObject({ contratos: 6, maximo: 10, pregoes: 5, restam: 0, correndo: false, codigo: 'BGIF27' });
  });
  it('mínimo zero e máximo 2 × porção × pregões', () => {
    const todos = (p: number) => acumular(t, f.map((x) => dia(x.id, p)), '2027-01-08').contratos;
    expect([todos(300), todos(500)]).toEqual([0, 10]);
  });
  it('dia sem fechamento fica marcado e o total pode crescer', () => {
    const a = acumular(t, [f[0], f[2]], '2027-01-07');
    expect(a.faltam).toEqual(['2027-01-05']);
    expect(a.dias.at(-1)!.efeito).toBe('espera');
    expect(a).toMatchObject({ contratos: 2, restam: 3, podeChegar: 8, correndo: true });
  });
  it('a porção sai do contratado ÷ pregões da B3, e a previsão repete o último preço', () => {
    const x: Trava = { ...t, inicio: undefined, expiracao: undefined, porDia: undefined };
    // janeiro de 2027: 20 pregões de 04 a 29
    expect(pregoesDaTrava(x)).toHaveLength(20);
    expect(porcaoDoDia(x) * 330).toBeCloseTo(165, 6);
    const a = acumular(x, [dia('2027-01-04', 410), dia('2027-01-05', 370), dia('2027-01-06', 390)], '2027-01-06');
    expect(a).toMatchObject({ contratos: 1.5, saldo: 8.5, futuros: 17, podeChegar: 18.5, correndo: true });
    expect(a.previsao).toEqual({ data: '2027-01-06', preco: 390, porcoes: 1, contratos: 10, saldo: 0 });
    // fechou no gatilho: o que falta ficaria sem fixar; fechou acima: passa do contratado
    expect(acumular(x, [dia('2027-01-04', 380)], '2027-01-04').previsao).toMatchObject({ contratos: 0, saldo: 10 });
    expect(acumular(x, [dia('2027-01-04', 410)], '2027-01-04').previsao).toMatchObject({ contratos: 20, saldo: -10 });
    // dia passado sem preço não entra na previsão
    expect(acumular(x, [dia('2027-01-05', 390)], '2027-01-05')).toMatchObject({ faltam: ['2027-01-04'], futuros: 18, previsao: { contratos: 9.5 } });
  });
  it('conta os pregões sem fim de semana, feriado nacional e os dias sem B3 no fim do ano', () => {
    const p = pregoesDaTrava({ ...t, data: '2026-07-09', mesVencimento: '2026-12', inicio: undefined, expiracao: undefined });
    expect(p[0]).toBe('2026-07-09'); // feriado do estado de São Paulo tem pregão
    expect(p.at(-1)).toBe('2026-12-30');
    for (const d of ['2026-09-07', '2026-10-12', '2026-11-02', '2026-11-20', '2026-12-24', '2026-12-25', '2026-12-31']) expect(p).not.toContain(d);
    expect(p).toHaveLength(119);
  });
  it('só o que já fixou protege o lote; a trava aparece acumulando e não como encerrada', () => {
    const lote = { id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 200, engordaData: '2026-11-01', engordaPesoKg: 450, engordaGmd: 1.5, engordaDias: 80, rc: 0.55 } as Lote;
    const x = { ...t, lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 4, 'ROO-2': 6 } };
    const hoje = comFechamentos(x, f.slice(0, 2), '2027-01-05');
    expect(contratosAbertos(hoje)).toBe(3);
    expect(contaLote(lote, [hoje]).contratosTravados).toBeCloseTo(1.2, 6);
    expect(situacaoTrava(comFechamentos(x, [], '2027-01-04'), '2027-01-04')).toBe('Acumulando');
    const avisos = conferencias([], [], [comFechamentos(x, f.slice(0, 1), '2027-01-07')], '2027-01-07', [], f.slice(0, 1));
    expect(avisos.map((a) => a.texto).join()).toContain('Falta o fechamento da B3 de 05/01/2027, 06/01/2027');
  });
  it('usa o último negócio quando o contrato pede', () => {
    expect(acumular({ ...t, fechamento: 'ultimo' }, [dia('2027-01-04', 401, 401, 379)], '2027-01-04').contratos).toBe(0);
  });
});

describe('fence de baixa com KI na call vendida', () => {
  const t: Trava = { ...base, ferramenta: 'knockin', call: 430, barreira: 445 };
  it('preço final: put, mercado ou call', () => {
    expect([370, 415, 440].map((p) => precoFence(t, p, false))).toEqual([400, 415, 440]);
    expect([370, 415, 440].map((p) => precoFence(t, p, true))).toEqual([400, 415, 430]);
  });
  it('a máxima do dia toca a barreira, e vale até o fim mesmo se recuar', () => {
    expect(toqueDaBarreira(t, [dia('2026-12-30', 450), dia('2027-01-05', 440, 444.95)])).toBeUndefined();
    const f = [dia('2027-01-05', 440, 445), dia('2027-01-06', 410)];
    expect(toqueDaBarreira(t, f)).toBe('2027-01-05');
    expect(conferencias([], [], [comFechamentos(t, f, '2027-01-07')], '2027-01-07', [], f).some((a) => a.tipo === 'Barreira tocada')).toBe(true);
  });
  it('resultado da liquidação', () => {
    const l = (preco: number, data = '2027-01-20') => [{ id: 'a', data, contratos: 1, preco, tipo: 'liquidacao' as const }];
    expect(resultadoTrava({ ...t, liquidacoes: l(390) })).toBe(3300);
    expect(resultadoTrava({ ...t, liquidacoes: l(440) })).toBe(0);
    expect(resultadoTrava({ ...t, tocouEm: '2027-01-10', liquidacoes: l(440) })).toBe(-3300);
    // o toque depois da liquidação não muda o que já foi encerrado
    expect(resultadoTrava({ ...t, tocouEm: '2027-01-25', liquidacoes: l(440) })).toBe(0);
  });
  it('confere os campos', () => {
    expect(codigoB3('2027-10')).toBe('BGIV27');
    expect(validarDerivativo(t)).toEqual([]);
    expect(validarDerivativo({ ...t, call: 390, barreira: 380 })).toHaveLength(2);
    expect(validarDerivativo({ ...base, ferramenta: 'acumulador', gatilho: 410 })).toHaveLength(1);
    expect(validarDerivativo(base)).toEqual([]);
  });
});
