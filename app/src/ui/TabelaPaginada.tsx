import { useMemo, useState, type ReactNode } from 'react';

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
}) {
  const porPagina = props.porPagina ?? 10;
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const [verFiltros, setVerFiltros] = useState(false);
  const [verColunas, setVerColunas] = useState(false);
  const [visiveis, setVisiveis] = useState(
    () => new Set(props.colunas.filter((c) => c.visivel !== false).map((c) => c.id)),
  );
  const [ordem, setOrdem] = useState<{ id: string; asc: boolean } | null>(null);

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
            Filtros
          </button>
        )}
        <button type="button" className="btn-sec" onClick={() => setVerColunas((v) => !v)} aria-expanded={verColunas}>
          Colunas
        </button>
        <button type="button" className="btn-sec" onClick={exportar}>
          Exportar
        </button>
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
                }}
              />
              {c.titulo}
            </label>
          ))}
        </div>
      )}
      <div className="tabela-rolagem">
        <table>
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
            </tr>
          </thead>
          <tbody>
            {daPagina.map((l) => (
              <tr key={props.chave(l)} onClick={() => props.aoAbrir?.(l)} className={props.aoAbrir ? 'clicavel' : ''}>
                {cols.map((c) => (
                  <td key={c.id} className={c.numero ? 'n' : ''}>
                    {c.celula ? c.celula(l) : c.texto(l)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!filtradas.length && <div className="vazio-tabela">{props.vazio ?? 'Nenhum registro.'}</div>}
      </div>
      <div className="paginacao">
        <button type="button" disabled={pag <= 1} onClick={() => setPagina(1)} aria-label="Primeira página">«</button>
        <button type="button" disabled={pag <= 1} onClick={() => setPagina(pag - 1)} aria-label="Página anterior">‹</button>
        <span>
          {pag} / {paginas}
        </span>
        <button type="button" disabled={pag >= paginas} onClick={() => setPagina(pag + 1)} aria-label="Próxima página">›</button>
        <button type="button" disabled={pag >= paginas} onClick={() => setPagina(paginas)} aria-label="Última página">»</button>
        <span className="contador">{filtradas.length} registro{filtradas.length === 1 ? '' : 's'}</span>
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
