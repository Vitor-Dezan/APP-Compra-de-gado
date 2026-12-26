import { useMemo, useState } from 'react';
import { mesCurto, nomeFazenda } from './dados';
import { nomeFerramenta, type Ferramenta } from '../../src/dominio/venda/plataforma';

export interface Filtro<T> {
  id: string;
  r: string;
  /** valores da linha neste filtro; lista vazia = "sem informação" */
  de: (l: T) => (string | undefined)[];
  nome?: (v: string) => string;
  /** texto para as linhas sem informação */
  sem?: string;
}
const SEM = '-';
const valores = <T,>(f: Filtro<T>, l: T) => { const v = f.de(l).filter((x): x is string => !!x); return v.length ? v : [SEM]; };

/**
 * Barra de filtros sempre à vista, como no Fiori. As opções saem das próprias
 * linhas, com a quantidade de cada uma, e a escolha fica guardada enquanto a
 * aba está aberta: abrir um registro e voltar não perde o filtro.
 */
export function useFiltros<T>(chave: string, linhas: T[], defs: Filtro<T>[]) {
  const k = 'venda.filtro.' + chave;
  const [f, setF] = useState<Record<string, string>>(() => { try { return JSON.parse(sessionStorage.getItem(k) ?? '{}'); } catch { return {}; } });
  const mudar = (n: Record<string, string>) => { setF(n); sessionStorage.setItem(k, JSON.stringify(n)); };
  const passa = (l: T, menos?: string) => defs.every((d) => d.id === menos || !f[d.id] || valores(d, l).includes(f[d.id]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtradas = useMemo(() => linhas.filter((l) => passa(l)), [linhas, f]);
  const ativos = defs.filter((d) => f[d.id]).length;
  const barra = (
    <section className="barra-filtros" aria-label="Filtros">
      {defs.map((d) => {
        const conta = new Map<string, number>();
        for (const l of linhas) if (passa(l, d.id)) for (const v of new Set(valores(d, l))) conta.set(v, (conta.get(v) ?? 0) + 1);
        if (f[d.id] && !conta.has(f[d.id])) conta.set(f[d.id], 0);
        const nome = (v: string) => (v === SEM ? (d.sem ?? 'Sem informação') : d.nome ? d.nome(v) : v);
        // mês em ordem de data; o resto em ordem alfabética; "sem informação" no fim
        const op = [...conta].sort(([a], [b]) => (a === SEM ? 1 : b === SEM ? -1 : d.id === 'mes' ? a.localeCompare(b) : nome(a).localeCompare(nome(b), 'pt-BR')));
        return (
          <label key={d.id} className={f[d.id] ? 'ativo' : ''}>{d.r}
            <select value={f[d.id] ?? ''} onChange={(e) => mudar({ ...f, [d.id]: e.target.value })}>
              <option value="">Todos</option>
              {op.map(([v, n]) => <option key={v} value={v}>{nome(v)} ({n})</option>)}
            </select>
          </label>
        );
      })}
      <button type="button" className="btn-sec" disabled={!ativos} onClick={() => mudar({})}>Limpar{ativos ? ` (${ativos})` : ''}</button>
    </section>
  );
  return { filtradas, barra, f, ativos };
}

export const fMes = <T,>(r: string, de: (l: T) => string | undefined): Filtro<T> => ({ id: 'mes', r, de: (l) => [de(l)?.slice(0, 7)], nome: mesCurto });
export const fFazenda = <T,>(de: (l: T) => string | undefined): Filtro<T> => ({ id: 'fazenda', r: 'Fazenda', de: (l) => [de(l)], nome: nomeFazenda });
export const fTipo = <T,>(de: (l: T) => (Ferramenta | undefined)[]): Filtro<T> => ({ id: 'tipo', r: 'Tipo de trava', de, nome: (v) => nomeFerramenta(v as Ferramenta), sem: 'Sem trava definida' });
