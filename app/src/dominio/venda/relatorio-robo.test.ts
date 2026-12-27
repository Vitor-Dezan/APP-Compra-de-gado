import { expect, it } from 'vitest';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { ultimoRelatorio } from './relatorio-robo';

const m = (nome: string, cabecas: number, em: string, alteradoEm: string) => ({ nome, sexo: 'Macho', raca: 'NELORE', alteradoEm, retrato: { em, cabecas, semSisbov: 0, fornecedores: [] } }) as LoteMultbovinos & { alteradoEm: string };
it('mostra o último relatório e avisa quando uma entrega faltou', () => {
  const v = [m('A', 100, '2026-12-27', '2026-12-27T16:00:00.001Z'), m('B', 50, '2026-12-27', '2026-12-27T16:00:00.002Z'), m('SAIU', 900, '2026-12-20', '2026-12-20T16:00:00Z')];
  expect(ultimoRelatorio(v, Date.parse('2026-12-28T16:10:00Z'))).toEqual({ em: '2026-12-27T16:00:00.002Z', lotes: 2, animais: 150, atrasado: false });
  expect(ultimoRelatorio(v, Date.parse('2026-12-29T05:00:00Z'))?.atrasado).toBe(true);
  expect(ultimoRelatorio([], 0)).toBeUndefined();
});
