import { describe, expect, it } from 'vitest';
import { dietaAtual, entradaPelaDieta, faseDaDieta, lerDieta } from './dieta';
import type { RetratoMultbovinos } from './plataforma';
import { animaisDoRelatorio, resumirLotes } from '../../integracoes/multbovinos-lotes';

const TERM = 'RIP (05) 22.09.2026 VERDE|10/09/2026|08/11/2026;Confinamento (09) 01.09.2026|09/11/2026|30/12/2026';
const retrato = (x: Partial<RetratoMultbovinos>): RetratoMultbovinos => ({ em: '2026-12-30', cabecas: 100, semSisbov: 0, fornecedores: [], ...x });

describe('dieta do lote', () => {
  it('reconhece a fase pelos nomes usados nas três fazendas', () => {
    const f = (n: string) => faseDaDieta(n);
    expect(['RECRIA SERR 05.12.2026', 'RIP (05)  22.09.2026 VERDE NUCLEO/ UREIA  (FV)', 'Dieta Recria (05) 03.03.26 WDG'].map(f)).toEqual(['recria', 'recria', 'recria']);
    expect(['TERM SERR 05.12.2026', 'DIETA TERMINAÇÃO JB 16.09.2026', 'Confinamento (09) 01.09.2026 VERDE', 'CONF TERM (06)'].map(f)).toEqual(Array(4).fill('terminacao'));
    expect(['DIETA RECEPÇÃO', 'RAÇÃO DE ESPERA (VERDE)', 'Adap (04) 23.07.2026 VERDE', 'DIETA TRANSIÇÃO (01)', 'SAL'].map(f)).toEqual(['recepcao', 'recepcao', 'adaptacao', 'adaptacao', 'outra']);
  });
  it('fórmula nova da mesma fase não reinicia a fase', () => {
    const d = lerDieta('RECEPÇÃO|13/08/2026|16/08/2026;RECRIA SERR 03.09.2026|03/09/2026|04/12/2026;RECRIA SERR 05.12.2026|05/12/2026|30/12/2026', '26.82|8.33|7|29/12/2026')!;
    expect(dietaAtual(d, '2026-12-30')).toMatchObject({ nome: 'RECRIA SERR 05.12.2026', de: '2026-12-05', fase: 'recria', faseDesde: '2026-09-03', parada: false });
    expect(d).toMatchObject({ kgDia: 26.82, msDia: 8.33, diasMedia: 7, consumoAte: '2026-12-29' });
    expect(entradaPelaDieta(retrato({ dieta: d }), 1)).toBeUndefined();
  });
  it('a entrada na engorda é o primeiro dia da terminação, com a pesagem mais perto', () => {
    const dieta = lerDieta(TERM);
    const p = (data: string, pesoKg: number, animais = 100) => ({ data, pesoKg, animais });
    expect(entradaPelaDieta(retrato({ dieta, todasPesagens: [p('2026-09-10', 300), p('2026-11-08', 361.24)] }))).toEqual({ data: '2026-11-09', pesoKg: 361.2, estimado: false });
    expect(entradaPelaDieta(retrato({ dieta, todasPesagens: [p('2026-10-10', 330), p('2026-11-09', 500, 10)] }), 1)).toEqual({ data: '2026-11-09', pesoKg: 360, estimado: true });
    expect(entradaPelaDieta(retrato({ dieta }), 1)).toEqual({ data: '2026-11-09', pesoKg: undefined, estimado: true });
  });
  it('sem trato há dias a dieta aparece como a última', () => {
    expect(dietaAtual(lerDieta('RIP|09/05/2026|19/05/2026'), '2026-12-30T12:00:00Z')?.parada).toBe(true);
    expect(lerDieta('', '')).toBeUndefined();
  });
  it('vem do relatório do robô, só na primeira linha do lote', () => {
    const r = resumirLotes(animaisDoRelatorio([{ nome: 'R', linhas: [['Lote Finalidade', 'Dietas do Lote', 'Consumo da Dieta'], ['ROO-1', TERM, '20.34|9.41|7|29/12/2026'], ['ROO-1', '', ''], ['ROO-2', null, null]] }]), 'x');
    expect(r[0].retrato.dieta).toMatchObject({ msDia: 9.41, trechos: [{ de: '2026-09-10' }, { de: '2026-11-09', ate: '2026-12-30' }] });
    expect(r[1].retrato.dieta).toBeUndefined();
  });
});
