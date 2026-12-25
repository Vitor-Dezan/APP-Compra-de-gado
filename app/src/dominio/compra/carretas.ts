/**
 * Distribuição dos animais por carreta (aba Transportadora): em cada carreta,
 * uma linha por categoria com a quantidade. Placa e motorista são opcionais.
 */
import { quantidadePorCategoria } from './pesagem';
import type { Carreta, ItemOportunidade } from './tipos';

export function cabecasDaCarreta(c: Carreta): number {
  return c.linhas.reduce((s, l) => s + (l.quantidade || 0), 0);
}

export interface SaldoCategoria {
  categoriaGTA: string;
  negociado: number;
  distribuido: number;
  /** positivo = falta distribuir; negativo = passou do negociado */
  falta: number;
}

export function saldoCarretas(itens: ItemOportunidade[], carretas: Carreta[]): SaldoCategoria[] {
  const negociado = quantidadePorCategoria(itens);
  const distribuido: Record<string, number> = {};
  for (const c of carretas) for (const l of c.linhas) distribuido[l.categoriaGTA] = (distribuido[l.categoriaGTA] ?? 0) + (l.quantidade || 0);
  return [...new Set([...Object.keys(negociado), ...Object.keys(distribuido)])].map((categoriaGTA) => {
    const n = negociado[categoriaGTA] ?? 0;
    const d = distribuido[categoriaGTA] ?? 0;
    return { categoriaGTA, negociado: n, distribuido: d, falta: n - d };
  });
}

/** Erros que impedem salvar. Faltar distribuir não impede (pode salvar aos poucos). */
export function validarCarretas(itens: ItemOportunidade[], carretas: Carreta[], descricao: (cat: string) => string): string[] {
  const e: string[] = [];
  for (const c of carretas) {
    const cats = c.linhas.map((l) => l.categoriaGTA);
    if (new Set(cats).size !== cats.length) e.push(`Carreta ${c.numero}: categoria repetida.`);
    if (c.linhas.some((l) => l.quantidade < 0)) e.push(`Carreta ${c.numero}: quantidade inválida.`);
  }
  for (const s of saldoCarretas(itens, carretas))
    if (s.falta < 0) e.push(`${descricao(s.categoriaGTA)}: ${s.distribuido} nas carretas, mas a compra tem ${s.negociado}.`);
  return e;
}

/**
 * Sugestão de carretas: se as linhas já têm carga (da pesagem), uma carreta por
 * carga; senão, enche carretas de `cabPorCarreta` na ordem das linhas.
 */
export function sugerirCarretas(itens: ItemOportunidade[], cabPorCarreta: number, novoId: () => string): Carreta[] {
  const comAnimais = itens.filter((i) => i.quantidade > 0);
  const carretas: Carreta[] = [];
  const por = (c: Carreta, cat: string, q: number) => {
    const l = c.linhas.find((x) => x.categoriaGTA === cat);
    if (l) l.quantidade += q;
    else c.linhas.push({ categoriaGTA: cat, quantidade: q });
  };
  if (comAnimais.length && comAnimais.every((i) => i.carga != null)) {
    for (const carga of [...new Set(comAnimais.map((i) => i.carga!))].sort((a, b) => a - b)) {
      const c: Carreta = { id: novoId(), numero: carga, linhas: [] };
      for (const i of comAnimais) if (i.carga === carga) por(c, i.categoriaGTA, i.quantidade);
      carretas.push(c);
    }
    return carretas;
  }
  const cap = Math.max(1, Math.round(cabPorCarreta));
  for (const i of comAnimais) {
    let resta = i.quantidade;
    while (resta > 0) {
      let c = carretas.at(-1);
      if (!c || cabecasDaCarreta(c) >= cap) {
        c = { id: novoId(), numero: carretas.length + 1, linhas: [] };
        carretas.push(c);
      }
      const q = Math.min(resta, cap - cabecasDaCarreta(c));
      por(c, i.categoriaGTA, q);
      resta -= q;
    }
  }
  return carretas;
}
