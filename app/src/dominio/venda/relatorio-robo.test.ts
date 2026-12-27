import { expect, it } from 'vitest';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { textoRobo, trabalhando, ultimoRelatorio, type EstadoRobo } from './relatorio-robo';

const m = (nome: string, cabecas: number, em: string, alteradoEm: string) => ({ nome, sexo: 'Macho', raca: 'NELORE', alteradoEm, retrato: { em, cabecas, semSisbov: 0, fornecedores: [] } }) as LoteMultbovinos & { alteradoEm: string };
it('mostra o último relatório e lembra quando ficou velho', () => {
  const v = [m('A', 100, '2026-12-27', '2026-12-27T16:00:00.001Z'), m('B', 50, '2026-12-27', '2026-12-27T16:00:00.002Z'), m('SAIU', 900, '2026-12-20', '2026-12-20T16:00:00Z'), m('SAIU HOJE', 170, '2026-12-27', '2026-12-27T13:58:00Z')];
  expect(ultimoRelatorio(v, Date.parse('2026-12-28T16:10:00Z'))).toEqual({ em: '2026-12-27T16:00:00.002Z', lotes: 2, animais: 150, velho: false });
  expect(ultimoRelatorio(v, Date.parse('2026-12-29T05:00:00Z'))?.velho).toBe(true);
  expect(ultimoRelatorio([], 0)).toBeUndefined();
});

it('conta o andamento do pedido e avisa quando o computador está desligado', () => {
  const agora = Date.parse('2026-12-27T16:00:00Z');
  const e = (p: Partial<EstadoRobo>): EstadoRobo => ({ situacao: 'parado', ligado: true, ...p });
  const tom = (p: Partial<EstadoRobo>) => textoRobo(e(p), agora)?.tom;
  expect(tom({})).toBeUndefined();
  expect(tom({ situacao: 'pedido' })).toBe('andando');
  expect(textoRobo(e({ situacao: 'pedido', ligado: false }), agora)?.texto).toContain('desligado');
  expect(tom({ situacao: 'buscando' })).toBe('andando');
  expect(tom({ situacao: 'enviando', ligado: false })).toBe('ruim');
  expect(tom({ situacao: 'pronto', terminouEm: '2026-12-27T15:59:00Z' })).toBe('ok');
  expect(tom({ situacao: 'pronto', terminouEm: '2026-12-27T15:50:00Z' })).toBeUndefined();
  expect(textoRobo(e({ situacao: 'erro', mensagem: 'O login venceu.', terminouEm: '2026-12-27T15:50:00Z' }), agora)).toEqual({ tom: 'ruim', texto: 'O login venceu.' });
  expect([trabalhando(e({ situacao: 'pedido', ligado: false })), trabalhando(e({ situacao: 'buscando' })), trabalhando(e({ situacao: 'buscando', ligado: false })), trabalhando(undefined)]).toEqual([true, true, false, false]);
});
