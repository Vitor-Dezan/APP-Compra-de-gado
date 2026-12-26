/** Regras da GTA de compra e do desembarque por categoria. */
import { quantidadePorCategoria } from './pesagem';
import type { CategoriaGTA, Desembarque, GTA, ItemOportunidade, LinhaDesembarque, LinhaGTA } from './tipos';
import { quantidadeNaGTA, validarLinhasGTA, type ErroValidacao } from './validacoes';

export function cabecasDaGTA(g: Pick<GTA, 'linhas'>): number {
  return g.linhas.reduce((s, l) => s + quantidadeNaGTA(l), 0);
}

/** Categorias e quantidades negociadas que ainda não estão em nenhuma GTA. */
export function linhasPendentesGTA(itens: ItemOportunidade[], outras: Pick<GTA, 'linhas'>[], categorias: CategoriaGTA[]): LinhaGTA[] {
  const falta = quantidadePorCategoria(itens);
  for (const g of outras) for (const l of g.linhas) falta[l.categoriaGTA] = (falta[l.categoriaGTA] ?? 0) - quantidadeNaGTA(l);
  return Object.entries(falta).filter(([, n]) => n > 0).map(([categoriaGTA, n]) => {
    const femea = categorias.find((c) => c.codigo === categoriaGTA)?.sexo === 'F';
    return { categoriaGTA, machos: femea ? 0 : n, femeas: femea ? n : 0 };
  });
}

export function validarGTA(g: GTA, categorias: CategoriaGTA[], outras: GTA[]): ErroValidacao[] {
  const erros: ErroValidacao[] = [];
  const e = { push: (mensagem: string, campo?: string) => erros.push({ mensagem, campo }) };
  if (!g.numeroGTA.trim()) e.push('Informe o número da GTA.', 'numeroGTA');
  if (!g.serie.trim()) e.push('Informe a série da GTA.', 'serie');
  if (!g.uf) e.push('Informe a UF.', 'uf');
  if (!g.fornecedorBP) e.push('A oportunidade não tem fornecedor.');
  if (!g.dataEmissao) e.push('Informe a data de emissão.', 'dataEmissao');
  if (!g.dataValidade) e.push('Informe a data de validade.', 'dataValidade');
  if (g.dataEmissao && g.dataValidade && g.dataValidade < g.dataEmissao) e.push('A validade não pode ser antes da emissão.', 'dataValidade');
  const chave = (x: GTA) => [x.uf, x.serie, x.numeroGTA].map((s) => s.trim().toUpperCase()).join('|');
  if (g.numeroGTA.trim() && outras.some((o) => o.id !== g.id && chave(o) === chave(g))) e.push('Já existe uma GTA com esta UF, série e número.', 'numeroGTA');
  const cats = g.linhas.map((l) => l.categoriaGTA);
  if (new Set(cats).size !== cats.length) e.push('Há categoria repetida na GTA: some as quantidades numa linha só.', 'linhas');
  return [...erros, ...validarLinhasGTA(g.linhas, categorias)];
}

/** Diferença entre o negociado e a soma das GTAs, só como aviso (não bloqueia). */
export function avisosGTA(itens: ItemOportunidade[], gtas: Pick<GTA, 'linhas'>[], categorias: CategoriaGTA[]): string[] {
  const neg = quantidadePorCategoria(itens);
  const nas: Record<string, number> = {};
  for (const g of gtas) for (const l of g.linhas) nas[l.categoriaGTA] = (nas[l.categoriaGTA] ?? 0) + quantidadeNaGTA(l);
  return [...new Set([...Object.keys(neg), ...Object.keys(nas)])]
    .filter((c) => (neg[c] ?? 0) !== (nas[c] ?? 0))
    .map((c) => `${categorias.find((x) => x.codigo === c)?.descricao ?? c}: ${nas[c] ?? 0} nas GTAs, ${neg[c] ?? 0} na negociação`);
}

export interface TotalDesembarque extends LinhaDesembarque {
  naGTA: number;
  excedentes: number;
}

/** Vivos, mortos, faltantes e excedentes por categoria, somando os desembarques. */
export function totaisDesembarque(gtas: GTA[], desembarques: Desembarque[]): TotalDesembarque[] {
  const m = new Map<string, TotalDesembarque>();
  const de = (categoriaGTA: string) => {
    let t = m.get(categoriaGTA);
    if (!t) m.set(categoriaGTA, (t = { categoriaGTA, naGTA: 0, vivos: 0, mortos: 0, faltantes: 0, excedentes: 0 }));
    return t;
  };
  for (const g of gtas) for (const l of g.linhas) de(l.categoriaGTA).naGTA += quantidadeNaGTA(l);
  for (const d of desembarques) {
    for (const l of d.linhas) {
      const t = de(l.categoriaGTA);
      t.vivos += l.vivos;
      t.mortos += l.mortos;
      t.faltantes += l.faltantes;
    }
    for (const x of d.excedentes) de(x.categoriaGTA).excedentes += x.quantidade;
  }
  return [...m.values()];
}
