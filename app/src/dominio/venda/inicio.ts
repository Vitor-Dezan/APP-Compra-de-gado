/**
 * Carga inicial da plataforma: usada uma vez só, com a planilha de planejamento.
 * Regras: o lote que vale é o do Multbovinos; só entram as travas que ainda têm
 * contrato para executar e vencem do dia de início em diante. Depois dela, tudo
 * nasce no processo de compra.
 */
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { diasEntre } from '../compra/datas';
import { idLoteCalculado } from './lote-calculado';
import type { Importacao } from './planilha';
import { contratosAbertos, contratosLiquidados, normalizarLote, sisbovDoLote, type Lote, type Posicao, type Trava } from './plataforma';
import { vencimentoTrava } from './trava';

/** Também é o primeiro dia que aparece em Embarcados; o que saiu antes só mantém o lote fora da fazenda. */
export const INICIO = '2026-12-28';
export const desdeOInicio = <T extends { data: string }>(embarques: T[]) => embarques.filter((e) => e.data >= INICIO);

export interface CargaInicial {
  lotes: Lote[];
  travas: Trava[];
  posicoes: Posicao[];
  /** compras a vender que a planilha não liga a nenhum lote; `sugestao` = único lote sem compra com a mesma fazenda, sexo e quantidade */
  semLote: { posicao: Posicao; sugestao?: string }[];
  /** lotes do Multbovinos sem plano completo na planilha: seguem com a calculadora */
  pelaCalculadora: string[];
  /** travas em aberto de lotes que já não estão no Multbovinos */
  travasSemLote: Trava[];
  ficaramDeFora: { travasEncerradas: number; comprasAntigas: number };
}

/** "ROO-277* / ROO-278", "Guiratinga -> ROO-281", "ROO-285 (45)" → nomes limpos */
export const nomesDaPlanilha = (s?: string) => (s ?? '').split(/[/;,]|->| e /).map((x) => normalizarLote(x.replace(/\(.*?\)/g, ''))).filter(Boolean);
const ehCodigo = (n: string) => /^[A-Z]+-\d/.test(n);

/** Nome da planilha → lote(s) do Multbovinos: igual ou, no lote que ganhou letra na engorda, "ROO-207" → "ROO-207 B". */
export function lotesAtuais(texto: string | undefined, atuais: Set<string>): string[] {
  return [...new Set(nomesDaPlanilha(texto).flatMap((n) => (atuais.has(n) ? [n] : ehCodigo(n) ? [...atuais].filter((a) => a.startsWith(`${n} `)) : [])))];
}

export function montarInicio(imp: Pick<Importacao, 'lotes' | 'travas' | 'posicoes'>, lotesMb: LoteMultbovinos[], fazendaDe: (m: LoteMultbovinos) => string | undefined, inicio = INICIO): CargaInicial {
  const mb = new Map(lotesMb.map((m) => [m.nome, m]));
  const atuais = new Set(mb.keys());
  const fazendaDoLote = (nomes: string[]) => (nomes.length ? fazendaDe(mb.get(nomes[0])!) : undefined);

  const encerrada = (t: Trava) => contratosAbertos(t) <= 0 || vencimentoTrava(t.mesVencimento) < inicio;
  const vivas = imp.travas.filter((t) => !encerrada(t));
  const travas = vivas.map((t): Trava => {
    const nomes = lotesAtuais(t.lote, atuais);
    const antigos = nomesDaPlanilha(t.lote).filter(ehCodigo);
    const ja = contratosLiquidados(t);
    return {
      ...t, contratos: contratosAbertos(t), liquidacoes: [], lote: (nomes.length ? nomes : antigos).join(' / ') || undefined, fazenda: fazendaDoLote(nomes) ?? t.fazenda,
      // cabeças da trava inteira não servem para o que sobrou dela
      cabecas: ja ? undefined : t.cabecas,
      observacao: [t.observacao, ja && `Na planilha: ${t.contratos} contratos, ${ja} já executados antes do início.`].filter(Boolean).join(' · ') || undefined,
    };
  });

  const comTrava = new Set(travas.flatMap((t) => nomesDaPlanilha(t.lote)));
  const lotes = new Map<string, Lote>();
  for (const l of imp.lotes) {
    if (l.embarcadoEm) continue;
    for (const nome of nomesDaPlanilha(l.nome)) {
      const m = mb.get(nome);
      const fazenda = m && fazendaDe(m);
      if (!m || !fazenda || lotes.has(nome) || !(l.engordaDias > 0) || !(l.engordaGmd > 0)) continue;
      const x: Lote = {
        ...l, id: idLoteCalculado(nome), nome, fazenda, sexo: m.sexo || l.sexo, raca: m.raca || l.raca, cabecas: m.retrato.cabecas, mortes: undefined, enfermos: undefined,
        baia: m.retrato.local ?? l.baia, dataSisbov: sisbovDoLote(m.retrato), multbovinos: m.retrato,
        // com trava em aberto, o preço do lote é o dela
        precoVenda: comTrava.has(nome) ? undefined : l.precoVenda,
      };
      // entrada na engorda que ainda não chegou é previsão: fica na recria, chegando no mesmo dia e com o mesmo peso
      if (l.recria && l.engordaData && l.engordaPesoKg && l.engordaData >= inicio) {
        const dias = diasEntre(l.recria.data, l.engordaData);
        const gmd = (l.engordaPesoKg - l.recria.pesoKg) / dias;
        if (dias > 0 && gmd > 0 && gmd < 3) Object.assign(x, { recria: { ...l.recria, dias, gmd: Math.round(gmd * 1e4) / 1e4 }, engordaData: undefined, engordaPesoKg: undefined });
      }
      if (x.recria && m.retrato.local) x.recria = { ...x.recria, pasto: m.retrato.local };
      lotes.set(nome, x);
    }
  }

  // a trava do mesmo pedido diz o lote que a compra não disse
  const doPedido = new Map(travas.flatMap((t) => { const n = lotesAtuais(t.lote, atuais); return t.pedido && n.length ? [[t.pedido, n] as const] : []; }));
  const posicoes: Posicao[] = [], soltas: Posicao[] = [];
  let comprasAntigas = 0;
  for (const p of imp.posicoes) {
    const venda = Date.parse(p.dataLancada) + p.dias * 864e5;
    const nomes = lotesAtuais(p.lote, atuais);
    if (venda < Date.parse(inicio) || !(p.arrobasAbate > 0) || (!nomes.length && nomesDaPlanilha(p.lote).some(ehCodigo))) { comprasAntigas++; continue; }
    const ligados = nomes.length ? nomes : (p.pedido && doPedido.get(p.pedido)) || [];
    // na planilha há linhas com o ágio digitado no lugar do preço
    const x: Posicao = { ...p, precoPrevisto: p.precoPrevisto && p.precoPrevisto >= 100 ? p.precoPrevisto : undefined, lote: ligados.join(' / ') || undefined, fazenda: fazendaDoLote(ligados) ?? p.fazenda };
    (ligados.length ? posicoes : soltas).push(x);
  }
  const comCompra = new Set(imp.posicoes.flatMap((p) => lotesAtuais(p.lote, atuais)).concat(posicoes.flatMap((p) => nomesDaPlanilha(p.lote))));
  const semLote = soltas.map((posicao) => {
    const iguais = lotesMb.filter((m) => !comCompra.has(m.nome) && fazendaDe(m) === posicao.fazenda && m.sexo === posicao.sexo && Math.abs(m.retrato.cabecas - posicao.cabecas) <= 1);
    return { posicao, sugestao: iguais.length === 1 ? iguais[0].nome : undefined };
  });

  return {
    lotes: [...lotes.values()], travas, posicoes, semLote,
    pelaCalculadora: [...atuais].filter((n) => !lotes.has(n)),
    travasSemLote: travas.filter((t) => !lotesAtuais(t.lote, atuais).length),
    ficaramDeFora: { travasEncerradas: imp.travas.length - vivas.length, comprasAntigas },
  };
}

/** Junta as compras sem lote com o lote escolhido na tela. A trava do mesmo pedido vai junto. */
export function comEscolhas(c: CargaInicial, escolhas: Record<string, string | undefined>): Pick<Importacao, 'lotes' | 'travas' | 'posicoes'> {
  const ligadas = c.semLote.flatMap(({ posicao }) => (escolhas[posicao.id] ? [{ ...posicao, lote: escolhas[posicao.id] }] : []));
  const doPedido = new Map(ligadas.map((p) => [p.pedido, p.lote]));
  return { lotes: c.lotes, posicoes: [...c.posicoes, ...ligadas], travas: c.travas.map((t) => (!t.lote && t.pedido && doPedido.has(t.pedido) ? { ...t, lote: doPedido.get(t.pedido) } : t)) };
}

/** A carga já foi feita? Os registros dela têm código próprio. */
export const inicioFeito = (travas: Pick<Trava, 'id'>[], posicoes: { id: string }[]) => [...travas, ...posicoes].some((x) => /^pl-(trv|pos)-/.test(x.id));
