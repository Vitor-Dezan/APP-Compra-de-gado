import { describe, expect, it } from 'vitest';
import { diaUtil, feriadoDe, feriadosEntre, pascoa, pregoesEntre, somarPrazo } from './calendario';
import { avisosDoDia, comPrazo, ID_DIAS, textoSemanas } from './venda/dia-embarque';
import { conferencias, contaLote, type Lote } from './venda/plataforma';

describe('feriados e dias úteis', () => {
  it('nacionais de 2027 iguais aos da BrasilAPI', () => {
    expect(feriadosEntre('2027-01-01', '2027-12-31').map((f) => f.data)).toEqual(['2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21', '2027-05-01',
      '2027-05-27', '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25']);
    expect([pascoa(2026), pascoa(2028), pascoa(2038)]).toEqual(['2026-04-05', '2028-04-16', '2038-04-25']);
  });
  it('12 dias úteis sem pregão em 2027', () => {
    let uteis = 0;
    for (let d = Date.UTC(2027, 0, 1); d < Date.UTC(2028, 0, 1); d += 864e5) if (![0, 6].includes(new Date(d).getUTCDay())) uteis++;
    expect(uteis - pregoesEntre('2027-01-01', '2027-12-31').length).toBe(12);
  });
  it('feriado do estado só vale para a fazenda daquele estado', () => {
    expect(feriadoDe('2027-10-11', 'MS')?.uf).toBe('MS');
    expect(feriadoDe('2027-10-11', 'MT')).toBeUndefined();
    const a = [{ id: ID_DIAS, dias: [1, 2, 3, 4], estados: { JB: 'MS' } }];
    expect(avisosDoDia('2027-10-11', a, { fazenda: 'JB' })[0]).toContain('Feriado em MS');
    expect(avisosDoDia('2027-10-11', a, { fazenda: 'Verde' })).toEqual([]);
  });
  it('prazo em dias úteis pula fim de semana e feriado', () => {
    expect(somarPrazo('2026-12-30', { dias: 2, uteis: true })).toBe('2027-01-04');
    expect(somarPrazo('2026-12-30', { dias: 2, uteis: false })).toBe('2027-01-01');
    expect(diaUtil('2027-02-10')).toBe(true);
  });
});

describe('avisos por semana e recebimento', () => {
  it('dia da semana e semana do mês', () => {
    const a = { id: 'x', texto: 'Não abate', semana: [2], semanas: [1, 3] };
    expect(['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-06'].map((d) => avisosDoDia(d, [a]).length)).toEqual([1, 0, 1, 0]);
    expect(textoSemanas(a)).toBe('terça, na 1ª e 3ª semana do mês');
    expect(avisosDoDia('2027-01-13', [{ id: 'y', texto: 'Parada', semanas: [2] }])).toEqual(['Parada']);
  });
  it('prazo do frigorífico muda o recebimento e avisa antes', () => {
    const lote = { id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 10, engordaData: '2026-10-01', engordaPesoKg: 400, engordaGmd: 1.5, engordaDias: 90, rc: 0.55, frigorifico: 'A', precoVenda: 400 } as Lote;
    const avisos = [{ id: 't', recebimento: { dias: 30, uteis: false } }, { id: 'a', frigorifico: 'A', recebimento: { dias: 3, uteis: true } }];
    const saiu: Lote = { ...lote, embarcadoEm: '2026-12-30', embarques: [{ id: 'e', lote: 'ROO-1', data: '2026-12-30', sexo: '', raca: '', cabecas: 10 }] };
    expect(contaLote(saiu).dataRecebimento).toBe('2027-01-30');
    expect(contaLote(comPrazo(saiu, avisos)).dataRecebimento).toBe('2027-01-05');
    expect(contaLote(comPrazo({ ...saiu, frigorifico: 'B' }, avisos)).dataRecebimento).toBe('2027-01-29');
    expect(contaLote(comPrazo({ ...saiu, recebimentoEm: '2027-02-02' }, avisos)).dataRecebimento).toBe('2027-02-02');
    const texto = (hoje: string) => conferencias([], [comPrazo(saiu, avisos)], [], hoje, avisos).filter((x) => x.tipo === 'Recebimento').map((x) => x.texto);
    expect(texto('2027-01-01')).toEqual([]);
    expect(texto('2027-01-04')[0]).toMatch(/A paga em 05\/01\/2027 \(terça\), previsto/);
    expect(texto('2027-01-05')[0]).toContain('paga hoje');
  });
});
