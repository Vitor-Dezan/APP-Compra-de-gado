/** De qual lista a pessoa veio, para o "voltar" levar de volta a ela, na mesma altura da página. */
import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

const LISTAS: Record<string, string> = { '/': 'Página inicial', '/compras': 'Compras a travar', '/travas': 'Travas', '/mesa': 'Solicitações', '/lotes': 'Lotes e embarques', '/caixa': 'Caixa', '/orcamento': 'Orçamento' };
const CHAVE = 'venda.lista';
const altura: Record<string, number> = {};

export function ultimaLista(padrao: [string, string]): [string, string] {
  const p = sessionStorage.getItem(CHAVE);
  return p && LISTAS[p] ? [p, LISTAS[p]] : padrao;
}

/** Cada tela abre no topo; voltando para uma lista, na altura em que ela estava. */
export function useRastro() {
  const { pathname, state } = useLocation();
  useLayoutEffect(() => {
    const y = (state as { voltou?: boolean } | null)?.voltou ? altura[pathname] ?? 0 : 0;
    window.scrollTo(0, y);
    if (!LISTAS[pathname]) return;
    sessionStorage.setItem(CHAVE, pathname);
    const anotar = () => { altura[pathname] = window.scrollY; };
    window.addEventListener('scroll', anotar, { passive: true });
    return () => window.removeEventListener('scroll', anotar);
  }, [pathname, state]);
}
