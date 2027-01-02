import { nomeFrigorifico } from '../../src/dominio/venda/frigorificos';
import { MODO_TESTE } from '../../src/dados/sessao';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { doUltimoRelatorio } from '../../src/dominio/venda/relatorio-robo';
import { lotesCalculados } from '../../src/dominio/venda/lote-calculado';
import { banco } from '../../src/dados/banco-local';
import { comprasFinalizadas } from '../../src/dados/venda';
import { hojeISO } from '../../src/dominio/compra/datas';
import { comFechamentos } from '../../src/dominio/venda/derivativo';
import { comPrazo } from '../../src/dominio/venda/dia-embarque';
import { FAZENDAS_CADASTRO } from '../../src/dominio/compra/cadastros-padrao';
import type { LoteMultbovinos } from '../../src/integracoes/multbovinos-lotes';
import { comApartes, comEmbarques, comRelatorio, FAZENDAS_VENDA, juntarPosicoes, nomesDeLote, normalizarLote, posicoesDaCompra, type Posicao, type Trava } from '../../src/dominio/venda/plataforma';

/** endereço do app de compra (em teste, os dois rodam no mesmo servidor) */
export const URL_COMPRA = (import.meta.env.VITE_URL_COMPRA as string | undefined) ?? '';
export const URL_ORCAMENTO = (import.meta.env.VITE_URL_ORCAMENTO as string | undefined) || (MODO_TESTE ? '/orcamento/' : '');

/** Tudo da plataforma, sempre atualizado: muda sozinho quando a outra pessoa grava. */
export function useVenda() {
  const compras = useLiveQuery(() => comprasFinalizadas(banco), []);
  const gravadas = useLiveQuery(() => banco.posicoes.toArray(), []);
  const gravadasTravas = useLiveQuery(() => banco.travas.toArray(), []);
  const fechamentos = useLiveQuery(() => banco.fechamentosB3.orderBy('id').toArray(), []);
  const gravados = useLiveQuery(() => banco.lotes.toArray(), []);
  const lotesMb = useLiveQuery(() => banco.lotesMultbovinos.orderBy('id').toArray().then(doUltimoRelatorio), []);
  const embarques = useLiveQuery(() => banco.embarques.toArray().then((e) => e.filter((x) => x.cabecas > 0)), []);
  const avisosEmbarque = useLiveQuery(() => banco.avisosEmbarque.toArray(), []);
  const solicitacoes = useLiveQuery(() => banco.solicitacoes.toArray(), []);
  const frigorificos = useLiveQuery(() => banco.parceiros.where('tipos').equals('frigorifico').toArray().then((x) => x.sort((a, b) => nomeFrigorifico(a).localeCompare(nomeFrigorifico(b), 'pt-BR'))), []);
  return useMemo(() => {
    if (!compras || !gravadas || !gravadasTravas || !fechamentos || !gravados || !lotesMb || !frigorificos || !embarques || !avisosEmbarque || !solicitacoes) return null;
    const travas = gravadasTravas.map((t) => comFechamentos(t, fechamentos, hojeISO()));
    const originais = new Map<string, Posicao>(comApartes(compras, gravadas).flatMap((c) => posicoesDaCompra(c)).map((p) => [p.id, p]));
    // lote do Multbovinos sem cadastro entra com o plano da calculadora
    const posicoes = juntarPosicoes(compras, gravadas);
    const { lotes: calculados, semPlano } = lotesCalculados(lotesMb, gravados, fazendaDoMultbovinos, posicoes);
    const lotes = [...comRelatorio(comEmbarques(gravados, embarques, lotesMb), lotesMb), ...calculados].map((l) => comPrazo(l, avisosEmbarque));
    return { semPlano, gravados, compras, originais, gravadas, posicoes, travas, fechamentos, lotes, lotesMb, embarques, avisosEmbarque, solicitacoes, frigorificos, hoje: hojeISO() };
  }, [compras, gravadas, gravadasTravas, fechamentos, gravados, lotesMb, frigorificos, embarques, avisosEmbarque, solicitacoes]);
}
export type DadosVenda = NonNullable<ReturnType<typeof useVenda>>;

/** fazenda da trava: a dela, a da compra ligada ou a do lote */
export function fazendaDaTrava(d: DadosVenda, t: Trava): string | undefined {
  if (t.fazenda) return t.fazenda;
  const p = d.posicoes.find((x) => x.id === t.posicaoId);
  const nomes = nomesDeLote(t.lote);
  return p?.fazenda ?? d.lotes.find((l) => nomes.includes(normalizarLote(l.nome)))?.fazenda;
}

/** bancos e corretoras já usados; os que só aparecem em termo são frigoríficos */
export function bancosUsados(travas: Trava[]): string[] {
  const m = new Map<string, string>();
  for (const t of travas) { const n = t.contraparte.trim(); if (n && t.ferramenta !== 'termo' && n.toLowerCase() !== 'confirmar' && !m.has(n.toLowerCase())) m.set(n.toLowerCase(), n); }
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** nomes para escolher o lote finalidade: os daqui e os do último relatório do Multbovinos */
export const nomesParaLote = (d: DadosVenda) => [...new Set([...d.lotes.filter((l) => !l.embarcadoEm).map((l) => l.nome), ...d.lotesMb.map((m) => m.nome)])].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
export const noMultbovinos = (d: DadosVenda, nome?: string) => (nome ? d.lotesMb.find((m) => m.nome === normalizarLote(nome)) : undefined);
export const fazendaDoMultbovinos = (m: Pick<LoteMultbovinos, 'propriedade'>) => FAZENDAS_VENDA.find((f) => (m.propriedade ?? '').toLowerCase().includes(f === 'JB' ? 'jotabasso' : f.toLowerCase()));

export const nomeFazenda = (id?: string) => {
  const f = FAZENDAS_CADASTRO.find((x) => x.id === id);
  return f ? f.descricao : id ? `FAZENDA ${id.toUpperCase()}` : '—';
};
const CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (m: string) => `${CURTO[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
export const mesBR = (m?: string) => (m ? m.split('-').reverse().join('/') : '—');
