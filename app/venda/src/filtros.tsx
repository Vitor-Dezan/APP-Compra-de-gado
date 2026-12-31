import { useEffect, useMemo, useRef, useState } from 'react';
import { mesCurto, nomeFazenda } from './dados';
import { diaSemana } from '../../src/dominio/venda/dia-embarque';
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
/** `so`: aparece só o que está na lista. `fora`: some só o que está na lista, e o que for novo aparece. */
type Marca = { so: string[] } | { fora: string[] };
const SEM = '-';
const valores = <T,>(f: Filtro<T>, l: T) => { const v = f.de(l).filter((x): x is string => !!x); return v.length ? v : [SEM]; };
const passaMarca = (m: Marca | undefined, v: string) => !m || ('so' in m ? m.so.includes(v) : !m.fora.includes(v));

function Lista(p: { r: string; op: [string, number][]; nome: (v: string) => string; m?: Marca; mudar: (m?: Marca) => void }) {
  const [aberta, setAberta] = useState(false);
  const [busca, setBusca] = useState('');
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) setAberta(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberta(false); caixa.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, [aberta]);
  const { m } = p;
  const lista = !m ? [] : 'so' in m ? m.so : m.fora;
  const resumo = !m ? 'Todos' : 'so' in m ? (lista.length === 1 ? p.nome(lista[0]) : lista.length ? `${lista.length} escolhidos` : 'Nenhum') : lista.length === 1 ? `Menos ${p.nome(lista[0])}` : `Menos ${lista.length} itens`;
  const alternar = (v: string) => {
    const x = lista.includes(v) ? lista.filter((y) => y !== v) : [...lista, v];
    p.mudar(m && 'so' in m ? { so: x } : x.length ? { fora: x } : undefined);
  };
  const vistas = p.op.filter(([v]) => p.nome(v).toLowerCase().includes(busca.trim().toLowerCase()));
  return (
    <div className={'filtro' + (m ? ' ativo' : '')} ref={caixa}>
      <span>{p.r}</span>
      <button type="button" className="abre-filtro" aria-label={`${p.r}: ${resumo}`} aria-expanded={aberta} onClick={() => { setAberta(!aberta); setBusca(''); }}>{resumo}</button>
      {aberta && <div className="lista-filtro" role="group" aria-label={p.r}>
        <div className="acoes-filtro"><button type="button" className="link" onClick={() => p.mudar(undefined)}>Marcar todos</button><button type="button" className="link" onClick={() => p.mudar({ so: [] })}>Desmarcar todos</button></div>
        {p.op.length > 12 && <input type="search" placeholder="Procurar" aria-label={`Procurar em ${p.r}`} value={busca} onChange={(e) => setBusca(e.target.value)} />}
        <ul>{vistas.map(([v, n]) => <li key={v}><label className="check"><input type="checkbox" checked={passaMarca(m, v)} onChange={() => alternar(v)} />{p.nome(v)} <small>({n})</small></label><button type="button" className="link" aria-label={`Só ${p.nome(v)}`} onClick={() => p.mudar({ so: [v] })}>Só este</button></li>)}</ul>
        {!vistas.length && <p className="sub">Nada encontrado.</p>}
      </div>}
    </div>
  );
}

/**
 * Barra de filtros sempre à vista. As opções saem das próprias linhas, com a
 * quantidade de cada uma: dá para ver só algumas ou tirar as que não
 * interessam. A escolha fica guardada enquanto a aba está aberta.
 */
export function useFiltros<T>(chave: string, linhas: T[], defs: Filtro<T>[]) {
  const k = 'venda.filtros.' + chave;
  const [f, setF] = useState<Record<string, Marca>>(() => { try { return JSON.parse(sessionStorage.getItem(k) ?? '{}'); } catch { return {}; } });
  const mudar = (n: Record<string, Marca>) => { setF(n); sessionStorage.setItem(k, JSON.stringify(n)); };
  const passa = (l: T, menos?: string) => defs.every((d) => d.id === menos || !f[d.id] || valores(d, l).some((v) => passaMarca(f[d.id], v)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filtradas = useMemo(() => linhas.filter((l) => passa(l)), [linhas, f]);
  const ativos = defs.filter((d) => f[d.id]).length;
  const barra = (
    <section className="barra-filtros" aria-label="Filtros">
      {defs.map((d) => {
        const conta = new Map<string, number>();
        for (const l of linhas) if (passa(l, d.id)) for (const v of new Set(valores(d, l))) conta.set(v, (conta.get(v) ?? 0) + 1);
        const m = f[d.id];
        // o que foi marcado ou tirado continua na lista, para poder voltar atrás
        for (const v of m ? ('so' in m ? m.so : m.fora) : []) if (!conta.has(v)) conta.set(v, 0);
        const nome = (v: string) => (v === SEM ? (d.sem ?? 'Sem informação') : d.nome ? d.nome(v) : v);
        // mês e dia em ordem de data; o resto em ordem alfabética; "sem informação" no fim
        const op = [...conta].sort(([a], [b]) => (a === SEM ? 1 : b === SEM ? -1 : d.id === 'mes' || d.id === 'dia' ? a.localeCompare(b) : nome(a).localeCompare(nome(b), 'pt-BR', { numeric: true })));
        return <Lista key={d.id} r={d.r} op={op} nome={nome} m={m} mudar={(x) => { const n = { ...f }; if (x) n[d.id] = x; else delete n[d.id]; mudar(n); }} />;
      })}
      <button type="button" className="btn-sec" disabled={!ativos} onClick={() => mudar({})}>Limpar{ativos ? ` (${ativos})` : ''}</button>
    </section>
  );
  /** o valor aparece com a escolha atual deste filtro? */
  const aceita = (id: string, v?: string) => passaMarca(f[id], v || SEM);
  return { filtradas, barra, ativos, aceita, temFiltro: (id: string) => !!f[id] };
}

export const fMes = <T,>(r: string, de: (l: T) => string | undefined): Filtro<T> => ({ id: 'mes', r, de: (l) => [de(l)?.slice(0, 7)], nome: mesCurto });
export const fMeses = <T,>(id: string, r: string, de: (l: T) => string[], sem: string): Filtro<T> => ({ id, r, de, nome: mesCurto, sem });
/** com o dia da semana no nome, para dar para procurar por "sexta" */
export const fDia = <T,>(r: string, de: (l: T) => string | undefined): Filtro<T> => ({ id: 'dia', r, de: (l) => [de(l)?.slice(0, 10)], nome: (v) => `${v.split('-').reverse().join('/')} ${diaSemana(v)}` });
export const fFazenda = <T,>(de: (l: T) => string | undefined): Filtro<T> => ({ id: 'fazenda', r: 'Fazenda', de: (l) => [de(l)], nome: nomeFazenda });
export const fTipo = <T,>(de: (l: T) => (Ferramenta | undefined)[]): Filtro<T> => ({ id: 'tipo', r: 'Tipo de trava', de, nome: (v) => nomeFerramenta(v as Ferramenta), sem: 'Sem trava definida' });
