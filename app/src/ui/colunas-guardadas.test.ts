import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { colunasVisiveis, guardarColunas } from './colunas-guardadas';

const m = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => m.clear());
const cols = [{ id: 'a' }, { id: 'b' }, { id: 'c', visivel: false }];
const ver = (t: string, c = cols) => [...colunasVisiveis(t, c)];

describe('colunas guardadas', () => {
  it('a coluna ligada ou tirada continua assim ao voltar', () => {
    expect(ver('compras')).toEqual(['a', 'b']);
    guardarColunas('compras', cols, new Set(['a', 'c']));
    expect(ver('compras')).toEqual(['a', 'c']);
    expect(ver('lotes')).toEqual(['a', 'b']);
    guardarColunas('compras', cols, new Set(['a', 'b']));
    expect(m.size).toBe(0);
  });
  it('coluna nova do app aparece, coluna que deixou de existir não atrapalha', () => {
    guardarColunas('x', cols, new Set(['b', 'c']));
    expect(ver('x', [{ id: 'b' }, { id: 'nova' }])).toEqual(['b', 'nova']);
    expect(ver('x', [{ id: 'a' }])).toEqual(['a']);
  });
  it('vale para todos os mapas de pesagem e aguenta dado estragado', () => {
    guardarColunas('mapa-1044', cols, new Set(['a']));
    expect(ver('mapa-1045')).toEqual(['a']);
    m.set('colunas.y', '{ruim');
    expect(ver('y')).toEqual(['a', 'b']);
  });
});
