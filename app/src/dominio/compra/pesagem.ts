/**
 * Regras do mapa de pesagem na origem (curral do fornecedor).
 * O peso é individual: cada animal tem o seu, e a média de cada linha da
 * oportunidade sai dos animais daquela categoria/carga.
 * O RC não é pedido no curral: vem da linha da oportunidade da mesma categoria.
 */
import { animaisAtivos, arrobas } from './calculos';
import type { AnimalPesado, ItemOportunidade, Oportunidade } from './tipos';

/** RC usado para a categoria: o da primeira linha da oportunidade com aquela categoria. */
export function rcDaCategoria(op: Pick<Oportunidade, 'itens'>, categoriaGTA: string): number {
  return (op.itens.find((i) => i.categoriaGTA === categoriaGTA) ?? op.itens[0])?.rc ?? 0.5;
}

export interface GrupoPesagem {
  categoriaGTA: string;
  carga: number;
  cabecas: number;
  pesoVivoTotal: number;
  pesoMedio: number;
  arrobas: number;
}

export interface ResumoPesagem {
  cabecas: number;
  previstas: number;
  pesoVivoTotal: number;
  pesoMedio: number;
  /** Total de Arrobas = Σ peso vivo × RC ÷ 15 (RC da linha da categoria) */
  totalArrobas: number;
  pesoMedioArrobas: number;
  porCarga: { carga: number; cabecas: number; arrobas: number }[];
  porCategoria: { categoriaGTA: string; cabecas: number; pesoMedio: number; arrobas: number }[];
  /** categoria × carga: base do ajuste das linhas */
  grupos: GrupoPesagem[];
}

export function resumoPesagem(op: Pick<Oportunidade, 'itens'>, animais: AnimalPesado[]): ResumoPesagem {
  const ativos = animaisAtivos(animais);
  const grupos = new Map<string, GrupoPesagem>();
  for (const a of ativos) {
    const k = a.categoriaGTA + '|' + a.carga;
    const g = grupos.get(k) ?? { categoriaGTA: a.categoriaGTA, carga: a.carga, cabecas: 0, pesoVivoTotal: 0, pesoMedio: 0, arrobas: 0 };
    g.cabecas += 1;
    g.pesoVivoTotal += a.pesoVivoKg;
    grupos.set(k, g);
  }
  const lista = [...grupos.values()]
    .map((g) => ({ ...g, pesoMedio: g.pesoVivoTotal / g.cabecas, arrobas: arrobas(g.pesoVivoTotal, rcDaCategoria(op, g.categoriaGTA)) }))
    .sort((a, b) => a.carga - b.carga || a.categoriaGTA.localeCompare(b.categoriaGTA));

  const somar = <K extends 'carga' | 'categoriaGTA'>(chave: K) => {
    const m = new Map<GrupoPesagem[K], { cabecas: number; peso: number; arrobas: number }>();
    for (const g of lista) {
      const t = m.get(g[chave]) ?? { cabecas: 0, peso: 0, arrobas: 0 };
      t.cabecas += g.cabecas;
      t.peso += g.pesoVivoTotal;
      t.arrobas += g.arrobas;
      m.set(g[chave], t);
    }
    return m;
  };

  const cabecas = ativos.length;
  const pesoVivoTotal = lista.reduce((s, g) => s + g.pesoVivoTotal, 0);
  const totalArrobas = lista.reduce((s, g) => s + g.arrobas, 0);
  return {
    cabecas,
    previstas: op.itens.reduce((s, i) => s + (i.quantidade || 0), 0),
    pesoVivoTotal,
    pesoMedio: cabecas ? pesoVivoTotal / cabecas : 0,
    totalArrobas,
    pesoMedioArrobas: cabecas ? totalArrobas / cabecas : 0,
    porCarga: [...somar('carga')].map(([carga, t]) => ({ carga, cabecas: t.cabecas, arrobas: t.arrobas })),
    porCategoria: [...somar('categoriaGTA')].map(([categoriaGTA, t]) => ({
      categoriaGTA, cabecas: t.cabecas, pesoMedio: t.peso / t.cabecas, arrobas: t.arrobas,
    })),
    grupos: lista,
  };
}

/**
 * Peso médio (kg) da categoria informado na oportunidade: média das linhas da
 * categoria, ponderada pela quantidade. Referência do alerta de peso no curral.
 */
export function pesoMedioDaCategoria(op: Pick<Oportunidade, 'itens'>, categoriaGTA: string): number | undefined {
  const linhas = op.itens.filter((i) => i.categoriaGTA === categoriaGTA && (i.pesoMedioEstimadoKg ?? 0) > 0);
  const qtd = linhas.reduce((s, i) => s + (i.quantidade || 1), 0);
  return qtd ? linhas.reduce((s, i) => s + i.pesoMedioEstimadoKg! * (i.quantidade || 1), 0) / qtd : undefined;
}

/** Quantidade por categoria somando as linhas. */
export function quantidadePorCategoria(itens: ItemOportunidade[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const i of itens) r[i.categoriaGTA] = (r[i.categoriaGTA] ?? 0) + (i.quantidade || 0);
  return r;
}

/** Criado na oportunidade × pesado, por categoria (para mostrar no mapa e na oportunidade). */
export function previstoXPesado(op: Pick<Oportunidade, 'itens' | 'previstoPorCategoria'>, animais: AnimalPesado[]) {
  const previsto = op.previstoPorCategoria ?? quantidadePorCategoria(op.itens);
  const pesado: Record<string, number> = {};
  for (const a of animaisAtivos(animais)) pesado[a.categoriaGTA] = (pesado[a.categoriaGTA] ?? 0) + 1;
  const cats = [...new Set([...Object.keys(previsto), ...Object.keys(pesado)])];
  const porCategoria = cats.map((categoriaGTA) => ({
    categoriaGTA, previsto: previsto[categoriaGTA] ?? 0, pesado: pesado[categoriaGTA] ?? 0,
  }));
  return {
    previsto: porCategoria.reduce((s, c) => s + c.previsto, 0),
    pesado: porCategoria.reduce((s, c) => s + c.pesado, 0),
    porCategoria,
  };
}

/** Categorias em que já se pesou mais animais do que a soma das linhas da oportunidade. */
export function categoriasExcedidas(itens: ItemOportunidade[], animais: AnimalPesado[]): string[] {
  const pesados = new Map<string, number>();
  for (const a of animaisAtivos(animais)) pesados.set(a.categoriaGTA, (pesados.get(a.categoriaGTA) ?? 0) + 1);
  return [...pesados].filter(([cat, n]) => n > itens.filter((i) => i.categoriaGTA === cat).reduce((s, i) => s + (i.quantidade || 0), 0))
    .map(([cat]) => cat);
}

/**
 * Refaz pela pesagem só as linhas das categorias indicadas (uma por carga, com a
 * quantidade pesada), no lugar onde estavam; as outras linhas ficam como estão.
 */
export function ajustarCategorias(
  itens: ItemOportunidade[],
  animais: AnimalPesado[],
  categorias: Iterable<string>,
  novoId: () => string,
): ItemOportunidade[] {
  const alvo = new Set(categorias);
  if (!alvo.size) return itens;
  const novas = linhasPelaPesagem(itens, animaisAtivos(animais).filter((a) => alvo.has(a.categoriaGTA)), novoId);
  const feitas = new Set<string>();
  const saida: ItemOportunidade[] = [];
  for (const i of itens) {
    if (!alvo.has(i.categoriaGTA)) saida.push(i);
    else if (!feitas.has(i.categoriaGTA)) {
      feitas.add(i.categoriaGTA);
      saida.push(...novas.filter((n) => n.categoriaGTA === i.categoriaGTA));
    }
  }
  saida.push(...novas.filter((n) => !feitas.has(n.categoriaGTA)));
  return saida;
}

/**
 * Ajuste das linhas depois da pesagem: uma linha por categoria × carga, com a
 * quantidade pesada. Raça, qualidade, RC e valores da @ vêm da linha original
 * da mesma categoria (ou da primeira linha). A soma fica igual aos pesados.
 */
export function linhasPelaPesagem(
  itens: ItemOportunidade[],
  animais: AnimalPesado[],
  novoId: () => string,
): ItemOportunidade[] {
  const grupos = resumoPesagem({ itens }, animais).grupos;
  const usados = new Set<string>();
  return grupos.map((g) => {
    const sexo = g.categoriaGTA.charAt(0);
    const igual = itens.find((i) => i.categoriaGTA === g.categoriaGTA);
    // era que não estava na oportunidade: raça, RC e preço da linha do mesmo sexo
    const parecida = igual ?? itens.find((i) => i.categoriaGTA.startsWith(sexo));
    const modelo = parecida ?? (itens[0] && { ...itens[0], valorArrobaNegociado: undefined });
    // reaproveita o id da linha que já era desta categoria/carga (mantém auditoria)
    const mesma = itens.find((i) => i.categoriaGTA === g.categoriaGTA && i.carga === g.carga && !usados.has(i.id))
      ?? itens.find((i) => i.categoriaGTA === g.categoriaGTA && i.carga == null && !usados.has(i.id));
    const id = mesma?.id ?? novoId();
    usados.add(id);
    return {
      ...(modelo ?? { raca: 'NE', rc: 0.5 }),
      ...(mesma ?? {}),
      id,
      categoriaGTA: g.categoriaGTA,
      carga: g.carga,
      quantidade: g.cabecas,
      // fêmea não é castrada
      castrado: g.categoriaGTA.startsWith('F') ? undefined : (mesma ?? modelo)?.castrado,
    } as ItemOportunidade;
  });
}

// ---------------------------------------------------------------- arquivo da balança

export interface LeituraBalanca {
  idUsual?: string;
  pesoVivoKg: number;
  categoriaGTA?: string;
  carga?: number;
}

export interface ResultadoImportacao {
  leituras: LeituraBalanca[];
  ignoradas: { linha: number; texto: string; motivo: string }[];
}

const num = (s: string) => {
  let t = s.trim().replace(/\s/g, '').replace(/kg$/i, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return Number(t);
};

/**
 * Lê o arquivo exportado pela balança (CSV/TXT). O formato da balança ainda
 * não foi confirmado, então aceita:
 *  - separador ; , tab ou espaços;
 *  - cabeçalho opcional com colunas id/brinco, peso, categoria, carga;
 *  - sem cabeçalho: 1 coluna = peso; 2 colunas = ID e peso; 3+ = ID, peso, categoria, carga.
 */
export function lerArquivoBalanca(texto: string, codigosCategoria: string[] = []): ResultadoImportacao {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const sep = (l: string): string | RegExp => {
    if (l.includes(';')) return ';';
    if (l.includes('\t')) return '\t';
    if (/\s/.test(l)) return /\s+/;
    // "312,5" é peso com vírgula decimal; "622776,312" é ID e peso
    const p = l.split(',');
    return p.length > 2 || (p.length === 2 && p[1].length > 2) ? ',' : ';';
  };
  const leituras: LeituraBalanca[] = [];
  const ignoradas: ResultadoImportacao['ignoradas'] = [];
  let cols: { id?: number; peso: number; cat?: number; carga?: number } | null = null;

  linhas.forEach((bruta, idx) => {
    const l = bruta.trim();
    if (!l) return;
    const partes = l.split(sep(l)).map((p) => p.trim().replace(/^"|"$/g, ''));
    if (cols == null && partes.some((p) => /peso/i.test(p))) {
      const acha = (re: RegExp) => { const k = partes.findIndex((p) => re.test(p)); return k < 0 ? undefined : k; };
      cols = { id: acha(/^(id|brinco|animal|identifica|n[ºo°]?\b)/i), peso: acha(/peso/i)!, cat: acha(/categ/i), carga: acha(/carga|carreta/i) };
      return;
    }
    const c = cols ?? (partes.length === 1 ? { peso: 0 } : partes.length === 2 ? { id: 0, peso: 1 } : { id: 0, peso: 1, cat: 2, carga: 3 });
    const peso = num(partes[c.peso] ?? '');
    if (!(peso > 0)) {
      ignoradas.push({ linha: idx + 1, texto: l, motivo: 'peso inválido' });
      return;
    }
    const leitura: LeituraBalanca = { pesoVivoKg: peso };
    if (c.id != null && partes[c.id]) leitura.idUsual = partes[c.id];
    if (c.cat != null && partes[c.cat]) {
      const bruto = partes[c.cat].toUpperCase().replace(/\s+/g, ' ');
      const cod = codigosCategoria.find((k) => k === bruto) ?? normalizarCategoria(bruto);
      if (cod) leitura.categoriaGTA = cod;
    }
    if (c.carga != null && partes[c.carga]) {
      const n = Number(partes[c.carga]);
      if (Number.isInteger(n) && n > 0) leitura.carga = n;
    }
    leituras.push(leitura);
  });
  return { leituras, ignoradas };
}

/** "MACHOS 13-24" → "M13-24"; "FEMEAS ACIMA 36" → "FACIMA36" */
function normalizarCategoria(s: string): string | undefined {
  const m = /^(MACHOS?|FEMEAS?|FÊMEAS?|M|F)\s*(\d{2}-\d{2}|ACIMA\s*36|>36)$/.exec(s);
  if (!m) return undefined;
  const sexo = m[1].startsWith('M') ? 'M' : 'F';
  const faixa = m[2].replace(/\s/g, '').replace('>36', 'ACIMA36');
  return sexo + faixa;
}
