import { describe, expect, it } from 'vitest';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { motivoParaNaoAplicar } from './relatorio-robo';

const m = (nome: string, cabecas: number, em: string) => ({ nome, sexo: 'Macho', raca: 'NELORE', retrato: { em, cabecas, semSisbov: 0, fornecedores: [] } }) as LoteMultbovinos;
describe('relatório do robô', () => {
  it('entra sozinho só quando é novo e parece completo', () => {
    const antes = [m('A', 100, '2026-12-26'), m('B', 100, '2026-12-26'), m('SAIU', 900, '2026-11-01')];
    expect(motivoParaNaoAplicar([m('A', 10, '2026-12-27')], [], '2026-12-27')).toBeUndefined();
    expect(motivoParaNaoAplicar([m('A', 180, '2026-12-27')], antes, '2026-12-27')).toBeUndefined();
    expect(motivoParaNaoAplicar([m('A', 99, '2026-12-27')], antes, '2026-12-27')).toContain('incompleto');
    expect(motivoParaNaoAplicar([m('A', 200, '2026-12-25')], antes, '2026-12-25')).toContain('25/12/2026');
    expect(motivoParaNaoAplicar([], antes, '2026-12-27')).toContain('sem nenhum lote');
  });
});
