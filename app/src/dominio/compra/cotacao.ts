/**
 * Cotação da calculadora (previsto) × oportunidade negociada (realizado).
 * A cotação salva vira o ponto de partida da oportunidade: fazenda, B3,
 * distância, comissão e uma linha com a raça, o sexo e o peso da cotação.
 */
import { BASE_PADRAO, calcular, regraDe, type BasePremissas } from '../precificacao/motor';
import { CATEGORIAS_GTA } from './cadastros-padrao';
import { somarDias } from './datas';
import type { AnimalPesado, Cotacao, ItemOportunidade, Oportunidade } from './tipos';
import { visaoOportunidade } from './visao-oportunidade';

/** Entrada na fazenda = embarque + 7 dias (premissa da calculadora). */
export function dataEntrada(embarque: string, B: BasePremissas = BASE_PADRAO): string {
  return somarDias(embarque, B.geral.diasAteCompra || 0);
}

/** Abate = entrada (embarque + 7 dias) + dias na fazenda, como na calculadora original. */
export function dataAbate(embarque: string, dias: number, B: BasePremissas = BASE_PADRAO): string {
  return somarDias(dataEntrada(embarque, B), dias);
}

/** Categoria da GTA sugerida pelo sexo da calculadora (o usuário troca se precisar). */
export function categoriaGTAPadrao(sexo: Cotacao['sexo']): string {
  return sexo === 'Fêmea' ? 'F13-24' : 'M13-24';
}

const RACA_OPORTUNIDADE: Record<Cotacao['raca'], string> = { Nelore: 'NE', Cruzado: 'CZ', Angus: 'AN' };

export type EntradaCotacao = Pick<
  Cotacao,
  'fazendaId' | 'raca' | 'sexo' | 'categoriaGTA' | 'quantidade' | 'arroba' | 'precoB3' | 'comissaoPorArroba' |
  'distanciaKm' | 'cabecasPorCarreta' | 'dataCompra'
>;

/** Roda o motor e monta a cotação (sem id/carimbo). null se faltar dado. */
export function calcularCotacao(e: EntradaCotacao, B: BasePremissas = BASE_PADRAO) {
  const categoria = regraDe(e.raca, e.sexo);
  if (!categoria || !(e.arroba > 0) || !(e.precoB3 > 0)) return null;
  const r = calcular(B, {
    fazenda: e.fazendaId,
    regra: categoria,
    arroba: e.arroba,
    b3: e.precoB3,
    agio: B.racas[e.raca]?.agio ?? 0,
    comissao: e.comissaoPorArroba,
    km: e.distanciaKm,
    cab: e.cabecasPorCarreta ?? 0,
  });
  if (!r) return null;
  return {
    resultado: r,
    cotacao: {
      ...e,
      categoria,
      valorMaximo: r.valorMax,
      valorPorCabeca: r.valorCab,
      margemMeta: r.margem,
      dias: r.dias,
      arrobaAbate: r.arrobaAbate,
      fretePorArroba: r.fretePorArroba,
      dataAbatePrevista: dataAbate(e.dataCompra, r.dias, B),
    } satisfies Omit<Cotacao, 'id' | 'criadoEm' | 'criadoPor'>,
  };
}

/** Linha da oportunidade criada a partir da cotação. */
export function itemDaCotacao(c: Cotacao, id: string): ItemOportunidade {
  const cat = CATEGORIAS_GTA.find((x) => x.codigo === c.categoriaGTA);
  return {
    id,
    categoriaGTA: c.categoriaGTA,
    raca: RACA_OPORTUNIDADE[c.raca],
    castrado: cat?.sexo === 'M' ? c.sexo === 'Macho castrado' : undefined,
    quantidade: c.quantidade ?? 0,
    rc: 0.5,
    pesoMedioEstimadoKg: c.arroba * 30,
    valorArrobaReferencia: c.precoB3,
  };
}

/** Campos da oportunidade nova que vêm da cotação. */
export function oportunidadeDaCotacao(c: Cotacao, idItem: string): Partial<Oportunidade> {
  return {
    ...(c.fornecedorBP && { fornecedorBP: c.fornecedorBP }),
    fazendaId: c.fazendaId,
    precoB3: c.precoB3,
    distanciaKm: c.distanciaKm || undefined,
    comissaoTipo: c.comissaoPorArroba ? 'arroba' : 'total',
    comissaoPorArroba: c.comissaoPorArroba || undefined,
    itens: [itemDaCotacao(c, idItem)],
    cotacaoId: c.id,
  };
}

/** Por que estes cálculos não cabem em uma oportunidade só. null = cabem. */
export function impedeJuntar(cs: Cotacao[]): string | null {
  const quem = (c: Cotacao) => c.fornecedorBP || semAcento(c.fornecedorNome ?? '');
  if (cs.some((c) => c.oportunidadeId)) return 'Um dos cálculos já virou oportunidade.';
  if (cs.some((c) => quem(c) !== quem(cs[0]) && semAcento(c.fornecedorNome ?? '') !== semAcento(cs[0].fornecedorNome ?? ''))) return 'Os cálculos precisam ser do mesmo fornecedor.';
  if (cs.some((c) => c.fazendaId !== cs[0].fazendaId)) return 'Os cálculos precisam ser para a mesma fazenda.';
  return null;
}

/** Várias categorias do mesmo produtor em uma oportunidade só: uma linha por cálculo. */
export function oportunidadeDasCotacoes(cs: Cotacao[], novoId: () => string): Partial<Oportunidade> {
  const [c] = cs;
  const base = oportunidadeDaCotacao(c, novoId());
  if (cs.length === 1) return base;
  // média pelo peso de cada cálculo; sem as cabeças, todos valem igual
  const todos = cs.every((x) => x.quantidade);
  const media = (f: (x: Cotacao) => number) => {
    const p = (x: Cotacao) => (todos ? x.quantidade! * x.arroba : 1);
    return Math.round((cs.reduce((s, x) => s + f(x) * p(x), 0) / cs.reduce((s, x) => s + p(x), 0)) * 100) / 100;
  };
  const comissao = media((x) => x.comissaoPorArroba);
  const bp = cs.find((x) => x.fornecedorBP)?.fornecedorBP;
  return {
    ...base, ...(bp && { fornecedorBP: bp }),
    precoB3: media((x) => x.precoB3),
    distanciaKm: Math.max(...cs.map((x) => x.distanciaKm || 0)) || undefined,
    comissaoTipo: comissao ? 'arroba' : 'total', comissaoPorArroba: comissao || undefined,
    itens: cs.map((x) => itemDaCotacao(x, novoId())),
    cotacaoIds: cs.map((x) => x.id),
  };
}

/** Linhas da oportunidade que são desta cotação, quando ela foi junta com outras (`irmas`). */
export function itensDaCotacao(c: Cotacao, op: Oportunidade, irmas: Cotacao[]): ItemOportunidade[] {
  const chave = (x: Cotacao) => { const i = itemDaCotacao(x, ''); return `${i.raca}|${x.sexo}`; };
  const doItem = (i: ItemOportunidade) => {
    const f = CATEGORIAS_GTA.find((g) => g.codigo === i.categoriaGTA)?.sexo === 'F';
    return `${i.raca}|${f ? 'Fêmea' : i.castrado ? 'Macho castrado' : 'Macho inteiro'}`;
  };
  const minhas = op.itens.filter((i) => doItem(i) === chave(c));
  // duas eras da mesma raça e sexo: aí a categoria da GTA separa
  if (irmas.every((x) => x.id === c.id || chave(x) !== chave(c))) return minhas;
  return minhas.filter((i) => i.categoriaGTA === c.categoriaGTA);
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** Acha o fornecedor pelo que foi digitado: "1113 – NOME", o nº do BP ou o nome completo. */
export function acharFornecedor<T extends { numeroBP: string; nome: string }>(texto: string | undefined, bps: T[]): T | undefined {
  const t = semAcento(texto ?? '');
  if (!t) return undefined;
  const iguais = bps.filter((b) => semAcento(b.nome) === t);
  return bps.find((b) => b.numeroBP === t || semAcento(`${b.numeroBP} – ${b.nome}`) === t) ?? (iguais.length === 1 ? iguais[0] : undefined);
}

/** Cálculos ainda sem oportunidade, do mais novo ao mais antigo, pelo fornecedor, fazenda ou categoria. */
export function buscarCotacoes(cs: Cotacao[], busca: string, nomeFazenda: (id: string) => string = (x) => x): Cotacao[] {
  const partes = semAcento(busca).split(' ').filter(Boolean);
  return cs.filter((c) => !c.oportunidadeId)
    .filter((c) => { const t = semAcento([c.fornecedorBP, c.fornecedorNome, nomeFazenda(c.fazendaId), c.categoria].filter(Boolean).join(' ')); return partes.every((p) => t.includes(p)); })
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

export interface PrevistoRealizado {
  cabecas: { previsto?: number; realizado: number };
  /** @ de compra no conceito da calculadora (peso vivo ÷ 30) */
  arroba: { previsto: number; realizado: number | null };
  precoB3: { previsto: number; realizado?: number };
  /** R$/@: máximo da calculadora (previsto) × média negociada (realizado) */
  valorArroba: { previsto: number; realizado: number | null; diferenca: number | null };
  /** máximo recalculado com o peso real e a B3 atual da oportunidade */
  valorMaximoAtual: number | null;
  margem: { meta: number; realizado: number | null };
  dataAbatePrevista: string;
  /** pesado na origem (peso real) ou ainda estimado */
  pesado: boolean;
}

/** Compara a cotação com a oportunidade como está agora. Com `irmas`, só com as linhas dela. */
export function previstoXRealizado(c: Cotacao, inteira: Oportunidade, animais: AnimalPesado[] = [], irmas: Cotacao[] = []): PrevistoRealizado {
  let op = inteira;
  if (irmas.length > 1) {
    const itens = itensDaCotacao(c, inteira, irmas);
    // a comissão da compra toda, repartida por @
    op = { ...inteira, itens, precoB3: itens[0]?.valorArrobaReferencia ?? inteira.precoB3, comissaoTipo: 'arroba', comissaoPorArroba: visaoOportunidade(inteira, animais).comissaoPorArrobaCalculadora || undefined };
  }
  const v = visaoOportunidade(op, animais);
  const ind = v.indicadores;
  const qtd = v.linhas.reduce((s, l) => s + l.calculo.quantidade, 0);
  const pond = (f: (l: (typeof v.linhas)[number]) => number | null) => {
    let soma = 0;
    let peso = 0;
    for (const l of v.linhas) {
      const x = f(l);
      if (x == null || !Number.isFinite(x) || !l.calculo.quantidade) continue;
      soma += x * l.calculo.quantidade;
      peso += l.calculo.quantidade;
    }
    return peso ? soma / peso : null;
  };
  const arrobaReal = pond((l) => (l.arrobaCalculadora > 0 ? l.arrobaCalculadora : null));
  const negociado = ind.totalArrobas && ind.valorAnimais ? ind.mediaValorNegociado : null;
  return {
    cabecas: { previsto: c.quantidade, realizado: qtd },
    arroba: { previsto: c.arroba, realizado: arrobaReal },
    precoB3: { previsto: c.precoB3, realizado: op.precoB3 },
    valorArroba: { previsto: c.valorMaximo, realizado: negociado, diferenca: negociado == null ? null : negociado - c.valorMaximo },
    valorMaximoAtual: pond((l) => l.cotacao.valorMaximo),
    margem: { meta: c.margemMeta, realizado: pond((l) => l.cotacao.margemComNegociado) },
    dataAbatePrevista: c.dataAbatePrevista,
    pesado: v.linhas.some((l) => l.calculo.pesado),
  };
}
