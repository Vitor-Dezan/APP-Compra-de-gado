import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { banco } from '../../src/dados/banco-local';
import { comprasFinalizadas } from '../../src/dados/venda';
import { hojeISO } from '../../src/dominio/compra/datas';
import { FAZENDAS_CADASTRO } from '../../src/dominio/compra/cadastros-padrao';
import { comApartes, juntarPosicoes, nomesDeLote, normalizarLote, posicoesDaCompra, type Posicao, type Trava } from '../../src/dominio/venda/plataforma';

/** endereço do app de compra (em teste, os dois rodam no mesmo servidor) */
export const URL_COMPRA = (import.meta.env.VITE_URL_COMPRA as string | undefined) ?? '';

/** Tudo da plataforma, sempre atualizado: muda sozinho quando a outra pessoa grava. */
export function useVenda() {
  const compras = useLiveQuery(() => comprasFinalizadas(banco), []);
  const gravadas = useLiveQuery(() => banco.posicoes.toArray(), []);
  const travas = useLiveQuery(() => banco.travas.toArray(), []);
  const lotes = useLiveQuery(() => banco.lotes.toArray(), []);
  return useMemo(() => {
    if (!compras || !gravadas || !travas || !lotes) return null;
    const originais = new Map<string, Posicao>(comApartes(compras, gravadas).flatMap((c) => posicoesDaCompra(c)).map((p) => [p.id, p]));
    return { compras, originais, gravadas, posicoes: juntarPosicoes(compras, gravadas), travas, lotes, hoje: hojeISO() };
  }, [compras, gravadas, travas, lotes]);
}
export type DadosVenda = NonNullable<ReturnType<typeof useVenda>>;

/** fazenda da trava: a dela, a da compra ligada ou a do lote */
export function fazendaDaTrava(d: DadosVenda, t: Trava): string | undefined {
  if (t.fazenda) return t.fazenda;
  const p = d.posicoes.find((x) => x.id === t.posicaoId);
  const nomes = nomesDeLote(t.lote);
  return p?.fazenda ?? d.lotes.find((l) => nomes.includes(normalizarLote(l.nome)))?.fazenda;
}

export const nomeFazenda = (id?: string) => {
  const f = FAZENDAS_CADASTRO.find((x) => x.id === id);
  return f ? f.descricao : id ? `FAZENDA ${id.toUpperCase()}` : '—';
};
const CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (m: string) => `${CURTO[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
export const mesBR = (m?: string) => (m ? m.split('-').reverse().join('/') : '—');
