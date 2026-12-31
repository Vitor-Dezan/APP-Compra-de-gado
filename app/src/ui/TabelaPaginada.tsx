import { useMemo, useState, type ReactNode } from 'react';
import { useGuardado } from './guardado';
import { Icone } from './Bloco';
import { colunasVisiveis, guardarColunas } from './colunas-guardadas';

export interface Coluna<T> {
  id: string;
  titulo: string;
  /** texto usado na busca, na ordenação e na exportação */
  texto: (l: T) => string;
  /** conteúdo da célula (padrão: o texto) */
  celula?: (l: T) => ReactNode;
  numero?: boolean;
  /** visível de início */
  visivel?: boolean;
}

/**
 * Listagem padrão do app (homologação AgriX): linhas em tabela, 10 por página,
 * contador de registros, busca rápida, filtros avançados, escolha de colunas e
 * exportação. Sem navegação de registro em registro.
 */
export function TabelaPaginada<T>(props: {
  linhas: T[];
  colunas: Coluna<T>[];
  chave: (l: T) => string;
  aoAbrir?: (l: T) => void;
  buscaPlaceholder?: string;
  filtros?: ReactNode;
  nomeExportacao: string;
  porPagina?: number;
  vazio?: string;
  /** título na barra da tabela, com o contador ao lado */
  titulo?: string;
  /** separa a página e a busca lembradas quando a mesma tela tem abas */
  aba?: string;
}) {
  const [tela] = useState(() => `${location.pathname}${location.hash.split('?')[0]}|${props.nomeExportacao}|${props.aba ?? ''}|`);
  const porPagina = props.porPagina ?? 10;
  const [busca, setBusca] = useGuardado(tela + 'busca', '');
  const [pagina, setPagina] = useGuardado(tela + 'pagina', 1);
  const [verFiltros, setVerFiltros] = useState(false);
  const [verColunas, setVerColunas] = useState(false);
  const [visiveis, setVisiveis] = useState(() => colunasVisiveis(props.nomeExportacao, props.colunas));
  const [ordem, setOrdem] = useGuardado<{ id: string; asc: boolean } | null>(tela + 'ordem', null);

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    let r = termo
      ? props.linhas.filter((l) => props.colunas.some((c) => normalizar(c.texto(l)).includes(termo)))
      : props.linhas;
    if (ordem) {
      const col = props.colunas.find((c) => c.id === ordem.id);
      if (col) {
        r = [...r].sort((a, b) => {
          const x = col.texto(a);
          const y = col.texto(b);
          const cmp = col.numero ? numeroDe(x) - numeroDe(y) : x.localeCompare(y, 'pt-BR');
          return ordem.asc ? cmp : -cmp;
        });
      }
    }
    return r;
  }, [props.linhas, props.colunas, busca, ordem]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pag = Math.min(pagina, paginas);
  const daPagina = filtradas.slice((pag - 1) * porPagina, pag * porPagina);
  const cols = props.colunas.filter((c) => visiveis.has(c.id));

  function exportar() {
    const sep = ';';
    const esc = (s: string) => (/[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
    const linhas = [cols.map((c) => esc(c.titulo)).join(sep), ...filtradas.map((l) => cols.map((c) => esc(c.texto(l))).join(sep))];
    // BOM para o Excel abrir com acentos; ";" é o separador do Excel em português
    const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = props.nomeExportacao + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  return (
    <div className="tabela-paginada">
      <div className="barra-tabela">
        {props.titulo && <h3 className="titulo-tabela">{props.titulo} <span>({filtradas.length})</span></h3>}
        <input
          type="search"
          className="busca"
          placeholder={props.buscaPlaceholder ?? 'Pesquisa rápida'}
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setPagina(1);
          }}
        />
        {props.filtros && (
          <button type="button" className="btn-sec" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}>
            <Icone n="filtro" /> Filtros
          </button>
        )}
        <button type="button" className="btn-sec" onClick={() => setVerColunas((v) => !v)} aria-expanded={verColunas}>
          <Icone n="colunas" /> Colunas
        </button>
        <button type="button" className="btn-sec" onClick={exportar}>
          <Icone n="exportar" /> Exportar
        </button>
        <label className="ordem-celular">Ordenar por
          <select value={ordem?.id ?? ''} onChange={(e) => setOrdem(e.target.value ? { id: e.target.value, asc: true } : null)}>
            <option value="">Padrão</option>
            {cols.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
          </select>
        </label>
      </div>
      {verFiltros && props.filtros && <div className="painel-filtros">{props.filtros}</div>}
      {verColunas && (
        <div className="painel-filtros colunas">
          {props.colunas.map((c) => (
            <label key={c.id} className="check">
              <input
                type="checkbox"
                checked={visiveis.has(c.id)}
                onChange={(e) => {
                  const s = new Set(visiveis);
                  if (e.target.checked) s.add(c.id);
                  else if (s.size > 1) s.delete(c.id);
                  setVisiveis(s);
                  guardarColunas(props.nomeExportacao, props.colunas, s);
                }}
              />
              {c.titulo}
            </label>
          ))}
        </div>
      )}
      <div className="tabela-rolagem">
        <table className={cols.length > 5 ? 'vira-cartao' : ''}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th
                  key={c.id}
                  className={c.numero ? 'n' : ''}
                  onClick={() => setOrdem((o) => (o?.id === c.id ? { id: c.id, asc: !o.asc } : { id: c.id, asc: true }))}
                  aria-sort={ordem?.id === c.id ? (ordem.asc ? 'ascending' : 'descending') : undefined}
                >
                  {c.titulo}
                  {ordem?.id === c.id ? (ordem.asc ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
              {props.aoAbrir && <th className="seta" aria-hidden="true" />}
            </tr>
          </thead>
          <tbody>
            {daPagina.map((l) => (
              <tr key={props.chave(l)} onClick={(e) => { if (!(e.target as Element).closest('a, button, input, select, label')) props.aoAbrir?.(l); }} className={props.aoAbrir ? 'clicavel' : ''}
                tabIndex={props.aoAbrir ? 0 : undefined} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) props.aoAbrir?.(l); }}>
                {cols.map((c) => (
                  <td key={c.id} className={c.numero ? 'n' : ''} data-r={c.titulo}>
                    {c.celula ? c.celula(l) : c.texto(l)}
                  </td>
                ))}
                {props.aoAbrir && <td className="seta" aria-hidden="true"><Icone n="avancar" /></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!filtradas.length && <div className="vazio-tabela">{props.vazio ?? 'Nenhum registro.'}</div>}
      </div>
      <div className="paginacao">
        <span className="contador">{filtradas.length ? `${(pag - 1) * porPagina + 1} a ${Math.min(pag * porPagina, filtradas.length)} de ` : ''}{filtradas.length} registro{filtradas.length === 1 ? '' : 's'}</span>
        <button type="button" disabled={pag <= 1} onClick={() => setPagina(1)} aria-label="Primeira página">«</button>
        <button type="button" disabled={pag <= 1} onClick={() => setPagina(pag - 1)} aria-label="Página anterior">‹</button>
        <span>
          {pag} / {paginas}
        </span>
        <button type="button" disabled={pag >= paginas} onClick={() => setPagina(pag + 1)} aria-label="Próxima página">›</button>
        <button type="button" disabled={pag >= paginas} onClick={() => setPagina(paginas)} aria-label="Última página">»</button>
      </div>
    </div>
  );
}

function normalizar(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
function numeroDe(s: string) {
  const n = Number(s.replace(/[^\d,-]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}
