/**
 * Orçamento, fase 1: o rebanho. Compra, abate, morte, estoque e diárias por
 * mês, fazenda e categoria, com o orçado, o realizado (Multbovinos) e a
 * previsão do ano (meses fechados realizados + o que falta do orçado).
 */
import type { Carimbo } from '../compra/tipos';
import { comCabecalho, dataISO, type Aba, type Celula } from '../venda/planilha';

export type Categoria = 'macho' | 'femea';
export const CATEGORIAS: { id: Categoria; nome: string }[] = [
  { id: 'macho', nome: 'Macho' },
  { id: 'femea', nome: 'Fêmea ou angus castrado' },
];
export const FAZENDAS_ORCAMENTO = ['Verde', 'Serrinha', 'JB'] as const;
export type FazendaOrcamento = (typeof FAZENDAS_ORCAMENTO)[number];
const CATS = CATEGORIAS.map((c) => c.id);
const DOZE = Array.from({ length: 12 }, (_, i) => i);
/** a planilha do orçamento conta todo mês com 30 dias */
const DIAS_DO_MES = 30;

export interface LinhaOrcada { inicial: number; compra: number[]; abate: number[] }
/** `mortalidade` = fração do estoque que morre por mês */
export type FazendaOrcada = Record<Categoria, LinhaOrcada> & { mortalidade: number };
export type SituacaoOrcamento = 'rascunho' | 'vigente' | 'substituido';
export interface Orcamento extends Carimbo {
  id: string;
  ano: number;
  nome: string;
  situacao: SituacaoOrcamento;
  vigenteDesde?: string;
  fazendas: Record<FazendaOrcamento, FazendaOrcada>;
}

export interface MovimentoMes { inicial: number; compra: number; outras: number; abate: number; morte: number; fim: number; diarias: number }
/** O que aconteceu em uma fazenda em um mês (id = "aaaa-mm-Fazenda"). */
export interface RebanhoMes { id: string; mes: string; fazenda: FazendaOrcamento; ate: string; macho: MovimentoMes; femea: MovimentoMes }

const linhaVazia = (): LinhaOrcada => ({ inicial: 0, compra: DOZE.map(() => 0), abate: DOZE.map(() => 0) });
const fazendaVazia = (): FazendaOrcada => ({ macho: linhaVazia(), femea: linhaVazia(), mortalidade: 0.001 });
export const fazendasVazias = (): Orcamento['fazendas'] => ({ Verde: fazendaVazia(), Serrinha: fazendaVazia(), JB: fazendaVazia() });
const ZERO: MovimentoMes = { inicial: 0, compra: 0, outras: 0, abate: 0, morte: 0, fim: 0, diarias: 0 };
const somar = (v: MovimentoMes[]): MovimentoMes => v.reduce((s, x) => ({
  inicial: s.inicial + x.inicial, compra: s.compra + x.compra, outras: s.outras + x.outras, abate: s.abate + x.abate, morte: s.morte + x.morte, fim: s.fim + x.fim, diarias: s.diarias + x.diarias,
}), ZERO);
type PorCategoria = Record<Categoria, MovimentoMes>;

/**
 * Conta da planilha: o estoque do mês desconta as mortes do mês anterior, e
 * elas saem dos machos; na fazenda que só tem a outra categoria, saem dela.
 */
export function projetar(f: FazendaOrcada): PorCategoria[] {
  const temMacho = f.macho.inicial > 0 || f.macho.compra.some((x) => x > 0);
  const antes = { macho: f.macho.inicial, femea: f.femea.inicial };
  let morreu = 0;
  return DOZE.map((i) => {
    const mes = {} as PorCategoria;
    for (const c of CATS) {
      const fim = antes[c] + f[c].compra[i] - f[c].abate[i] - (temMacho === (c === 'macho') ? morreu : 0);
      mes[c] = { inicial: antes[c], compra: f[c].compra[i], outras: 0, abate: f[c].abate[i], morte: 0, fim, diarias: fim * DIAS_DO_MES };
      antes[c] = fim;
    }
    morreu = Math.round(Math.max(0, mes.macho.fim + mes.femea.fim) * f.mortalidade);
    mes[temMacho ? 'macho' : 'femea'].morte = morreu;
    return mes;
  });
}

export const mesDoAno = (ano: number, i: number) => `${ano}-${String(i + 1).padStart(2, '0')}`;
export interface Recorte { fazendas: readonly FazendaOrcamento[]; categorias: readonly Categoria[] }

export function orcadoPorMes(o: Orcamento, r: Recorte): MovimentoMes[] {
  const p = r.fazendas.map((f) => projetar(o.fazendas[f]));
  return DOZE.map((i) => somar(p.flatMap((x) => r.categorias.map((c) => x[i][c]))));
}

/** Mês sem nenhum dado fica `undefined`; fazenda sem animal no mês conta zero. */
export function realizadoPorMes(regs: RebanhoMes[], ano: number, r: Recorte): (MovimentoMes | undefined)[] {
  return DOZE.map((i) => {
    const mes = mesDoAno(ano, i);
    if (!regs.some((x) => x.mes === mes)) return undefined;
    return somar(regs.filter((x) => x.mes === mes && r.fazendas.includes(x.fazenda)).flatMap((x) => r.categorias.map((c) => x[c])));
  });
}

/**
 * Previsão do ano: mês fechado vale o realizado; o mês em andamento vale o
 * maior entre o realizado e o orçado; os próximos valem o orçado, a partir do
 * estoque de verdade.
 */
function preverFazenda(f: FazendaOrcada, fazenda: FazendaOrcamento, regs: RebanhoMes[], ano: number, hoje: string): PorCategoria[] {
  const daqui = new Map(regs.filter((x) => x.fazenda === fazenda).map((x) => [x.mes, x]));
  const atual = hoje.slice(0, 7);
  const antes = { macho: f.macho.inicial, femea: f.femea.inicial };
  return DOZE.map((i) => {
    const mes = mesDoAno(ano, i), real = daqui.get(mes);
    if (real) for (const c of CATS) antes[c] = real[c].inicial;
    const saida = {} as PorCategoria;
    if (real && mes < atual) for (const c of CATS) saida[c] = real[c];
    else {
      const mortes = Math.round(Math.max(0, antes.macho + antes.femea) * f.mortalidade);
      const daMorte: Categoria = antes.macho >= antes.femea ? 'macho' : 'femea';
      for (const c of CATS) {
        const compra = Math.max(f[c].compra[i], real?.[c].compra ?? 0), abate = Math.max(f[c].abate[i], real?.[c].abate ?? 0);
        const outras = real?.[c].outras ?? 0, morte = Math.max(c === daMorte ? mortes : 0, real?.[c].morte ?? 0);
        const fim = antes[c] + compra + outras - abate - morte;
        saida[c] = { inicial: antes[c], compra, outras, abate, morte, fim, diarias: Math.max(0, fim) * DIAS_DO_MES };
      }
    }
    for (const c of CATS) antes[c] = saida[c].fim;
    return saida;
  });
}
export function previstoPorMes(o: Orcamento, regs: RebanhoMes[], hoje: string, r: Recorte): MovimentoMes[] {
  const p = r.fazendas.map((f) => preverFazenda(o.fazendas[f], f, regs, o.ano, hoje));
  return DOZE.map((i) => somar(p.flatMap((x) => r.categorias.map((c) => x[i][c]))));
}

/** Somas do ano; o estoque é o primeiro e o último mês que têm dado. */
export function totalDoAno(v: (MovimentoMes | undefined)[]): MovimentoMes | undefined {
  const tem = v.filter((x) => x !== undefined);
  return tem.length ? { ...somar(tem), inicial: tem[0].inicial, fim: tem[tem.length - 1].fim } : undefined;
}

export interface AvisoRebanho { fazenda: FazendaOrcamento; categoria: Categoria; tipo: 'falta' | 'sem_abate'; cabecas: number; mes?: string }
/** Onde o orçado não conversa com o rebanho de verdade. */
export function avisosDoRebanho(o: Orcamento, regs: RebanhoMes[], hoje: string): AvisoRebanho[] {
  return FAZENDAS_ORCAMENTO.flatMap((fazenda) => CATS.flatMap((categoria): AvisoRebanho[] => {
    const v = previstoPorMes(o, regs, hoje, { fazendas: [fazenda], categorias: [categoria] });
    const pior = v.reduce((m, x, i) => (x.fim < v[m].fim ? i : m), 0);
    if (v[pior].fim < 0) return [{ fazenda, categoria, tipo: 'falta', cabecas: -v[pior].fim, mes: mesDoAno(o.ano, pior) }];
    const temReal = regs.some((x) => x.fazenda === fazenda && x.mes.startsWith(String(o.ano)));
    return temReal && v[0].inicial > 0 && !v.some((x) => x.abate) ? [{ fazenda, categoria, tipo: 'sem_abate', cabecas: v[0].inicial }] : [];
  }));
}

export function validarOrcamento(o: Orcamento): string[] {
  const erros: string[] = [];
  if (!o.nome.trim()) erros.push('Dê um nome para esta versão.');
  for (const f of FAZENDAS_ORCAMENTO) {
    const x = o.fazendas[f];
    const numeros = CATS.flatMap((c) => [x[c].inicial, ...x[c].compra, ...x[c].abate]);
    if (numeros.some((n) => !Number.isInteger(n) || n < 0)) erros.push(`${f}: as quantidades são números inteiros, sem sinal de menos.`);
    if (!(x.mortalidade >= 0 && x.mortalidade < 0.1)) erros.push(`${f}: a mortalidade por mês fica entre 0% e 10%.`);
    const p = projetar(x);
    for (const c of CATEGORIAS) {
      const i = p.findIndex((m) => m[c.id].fim < 0);
      if (i >= 0) erros.push(`${f}, ${c.nome.toLowerCase()}: o abate passa do estoque em ${mesDoAno(o.ano, i).split('-').reverse().join('/')} (faltam ${-p[i][c.id].fim} cabeças).`);
    }
  }
  return erros;
}

/* ---------------------------------------------------------------- planilhas */
const norm = (c: Celula | undefined) => String(c ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const fazendaDe = (c: Celula | undefined): FazendaOrcamento | undefined => {
  const t = norm(c);
  return t.includes('verde') ? 'Verde' : t.includes('serr') ? 'Serrinha' : t.includes('jotabasso') || /(^|[^a-z])jb$/.test(t) ? 'JB' : undefined;
};

/**
 * Lê a aba "Compra e Venda Gado" da planilha de volume. O estoque inicial e a
 * mortalidade ficam dentro das fórmulas dela: saem da conta de janeiro.
 */
export function lerPlanilhaVolume(abas: Aba[]): Orcamento['fazendas'] {
  for (const aba of abas) {
    const h = aba.linhas.findIndex((l) => l && MESES.every((m) => l.some((c) => norm(c) === m)));
    if (h < 0) continue;
    const col = MESES.map((m) => aba.linhas[h].findIndex((c) => norm(c) === m));
    const lidas = new Map<string, number[]>();
    let fazenda: FazendaOrcamento | undefined;
    for (const l of aba.linhas.slice(h + 1)) {
      if (!l) continue;
      const rotulos = l.slice(0, Math.min(...col)).map(norm).filter(Boolean);
      const nova = rotulos.find((x) => /^faz/.test(x));
      if (nova) fazenda = fazendaDe(nova);
      const r = rotulos.find((x) => x !== nova && !/^estoque inicial/.test(x));
      if (!r || !fazenda || /planejamento|faz\.|total|media/.test(r)) continue;
      const cat: Categoria = /femea|angus|bezerr/.test(r) ? 'femea' : 'macho';
      const tipo = /^compra/.test(r) ? 'compra|' + cat : /abate (macho|femea|f\b)/.test(r) ? 'abate|' + cat : r === 'morte' ? 'morte' : /^estoque\b/.test(r) ? 'estoque|' + (r === 'estoque' ? 'unico' : cat) : '';
      const k = `${fazenda}|${tipo}`;
      if (tipo && !lidas.has(k)) lidas.set(k, col.map((c) => (typeof l[c] === 'number' ? (l[c] as number) : Number(l[c]) || 0)));
    }
    const saida = fazendasVazias();
    for (const f of FAZENDAS_ORCAMENTO) {
      const v = (t: string) => lidas.get(`${f}|${t}`);
      if (!CATS.some((c) => v('compra|' + c))) throw new Error(`Não achei as linhas de compra da fazenda ${f} na aba "${aba.nome}".`);
      let estoqueJan = 0;
      for (const c of CATS) {
        const compra = (v('compra|' + c) ?? DOZE.map(() => 0)).map(Math.round), abate = (v('abate|' + c) ?? DOZE.map(() => 0)).map(Math.round);
        // a fazenda com uma categoria só tem uma linha "Estoque"
        const estoque = v('estoque|' + c) ?? (v('compra|' + c) ? v('estoque|unico') : undefined);
        if (v('compra|' + c) && !estoque) throw new Error(`Não achei a linha de estoque da fazenda ${f} na aba "${aba.nome}".`);
        estoqueJan += estoque?.[0] ?? 0;
        saida[f][c] = { inicial: estoque ? Math.round(estoque[0] - compra[0] + abate[0]) : 0, compra, abate };
      }
      const morte = v('morte');
      if (morte && estoqueJan > 0) saida[f].mortalidade = Math.round((morte[0] / estoqueJan) * 1e4) / 1e4;
    }
    return saida;
  }
  throw new Error('Não achei a tabela com os meses de Jan a Dez. Escolha a planilha de volume de animais do orçamento.');
}

/** Relatório do robô: uma linha por mês, fazenda e categoria. `null` = não é este arquivo. */
export function rebanhoDoRelatorio(abas: Aba[]): RebanhoMes[] | null {
  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Mês', 'Fazenda', 'Estoque Inicial', 'Diárias']);
    if (!c) continue;
    const n = (l: Celula[], t: string) => Number(l[c.col(t)]) || 0;
    const m = new Map<string, RebanhoMes>();
    const ate = new Map<string, string>();
    const linhas = c.corpo.filter((l) => l && /^20\d\d-\d\d$/.test(String(l[c.col('Mês')] ?? '')));
    for (const l of linhas) { const a = dataISO(l[c.col('Até')]); if (a) ate.set(String(l[c.col('Mês')]), a); }
    // fazenda sem animal no mês não vem no relatório: entra zerada
    for (const [mes, a] of ate) for (const fazenda of FAZENDAS_ORCAMENTO) m.set(`${mes}-${fazenda}`, { id: `${mes}-${fazenda}`, mes, fazenda, ate: a, macho: ZERO, femea: ZERO });
    for (const l of linhas) {
      const r = m.get(`${String(l[c.col('Mês')])}-${fazendaDe(l[c.col('Fazenda')])}`);
      if (!r) continue;
      r[String(l[c.col('Categoria')]).trim() === 'F' ? 'femea' : 'macho'] = {
        inicial: n(l, 'Estoque Inicial'), compra: n(l, 'Compra'), outras: n(l, 'Outras Entradas'), abate: n(l, 'Abate'), morte: n(l, 'Morte'), fim: n(l, 'Estoque Final'), diarias: n(l, 'Diárias'),
      };
    }
    const errado = [...m.values()].find((r) => CATS.some((k) => r[k].inicial + r[k].compra + r[k].outras - r[k].abate - r[k].morte !== r[k].fim));
    if (errado) throw new Error(`O estoque de ${errado.mes.split('-').reverse().join('/')} da fazenda ${errado.fazenda} não fecha com as entradas e saídas. Nada foi gravado.`);
    return [...m.values()];
  }
  return null;
}
