/** Lê da planilha de volume do orçamento as abas de alimentação, pastos e sanidade. */
import type { Aba, Celula } from '../venda/planilha';
import { fazendaDe, lerPlanilhaVolume, type Categoria, type FazendaOrcamento, type Orcamento } from './rebanho';
import { precosVazios, type Precos } from './mercado';
import { PLANO_VAZIO, type Area, type Dieta, type Grupo, type Insumo, type Plano } from './plano';

const txt = (c: Celula | undefined) => String(c ?? '').replace(/\s+/g, ' ').trim();
const norm = (c: Celula | undefined) => txt(c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const n = (c: Celula | undefined) => { const x = typeof c === 'number' ? c : txt(c) ? Number(c) : NaN; return Number.isFinite(x) ? x : undefined; };
const casas = (x: number, k: number) => Math.round(x * 10 ** k) / 10 ** k;

export function lerPlanilhaCompleta(abas: Aba[]): { fazendas: Orcamento['fazendas'] } & Plano {
  const fazendas = lerPlanilhaVolume(abas);
  const plano: Plano = structuredClone(PLANO_VAZIO);
  const porNome = new Map<string, Insumo>();
  const insumo = (nome: string, grupo: Grupo, unidade: string): Insumo => {
    const k = norm(nome);
    let i = porNome.get(k);
    if (!i) { i = { id: 'i' + (porNome.size + 1), nome: txt(nome), grupo, unidade, preco: {} }; porNome.set(k, i); plano.insumos.push(i); }
    return i;
  };
  for (const aba of abas) {
    const nome = norm(aba.nome);
    const f = fazendaDe(aba.nome);
    if (/^alimentacao/.test(nome) && f && !/bezerro/.test(nome)) lerAlimentacao(aba.linhas, f, fazendas, plano, insumo);
    else if (nome === 'sanidade') lerSanidade(aba.linhas, plano, insumo, fazendas);
    else if (nome === 'insumos') lerAreas(aba.linhas, plano, insumo);
  }
  plano.precos = lerPrecos(abas) ?? plano.precos;
  return { fazendas, ...plano };
}
/** Preços de compra e venda por estado (MT = Verde, MS = Serrinha e Jotabasso), quebra e frete. */
export function lerPrecos(abas: Aba[]): Precos | null {
  const linhas = abas.flatMap((a) => (/^compra/.test(norm(a.nome)) ? a.linhas : []));
  const h = linhas.find((x) => x?.some((c) => norm(c) === 'jan') && x.some((c) => norm(c) === 'dez'));
  if (!h) return null;
  const c0 = h.findIndex((c) => norm(c) === 'jan');
  const ler = (r: RegExp) => { const x = linhas.find((y) => y?.slice(0, c0).some((c) => r.test(norm(c)))); const v = x && Array.from({ length: 12 }, (_, i) => n(x[c0 + i]) ?? 0); return v?.some((q) => q) ? v : undefined; };
  const sp = ler(/^valor venda @ de sp/);
  if (!sp) return null;
  const total = (v: number[]) => v.reduce((s, q) => s + q, 0);
  const estado = (uf: string) => ({ macho: ler(new RegExp(`^valor de venda @ do ${uf}( macho)?$`)) ?? sp, femea: ler(new RegExp(`^valor de venda @ do ${uf} femea`)), garrote: ler(new RegExp(`^valor @ do garrote ${uf}`)), bezerra: ler(new RegExp(`^valor @ do bezerra ${uf}`)) });
  const mt = estado('mt'), ms = estado('ms'), p = precosVazios();
  p.sp = sp;
  for (const m of p.mercados) {
    const e = m.fazenda === 'Verde' ? mt : ms, compra = m.categoria === 'macho' ? e.garrote : e.bezerra, venda = m.categoria === 'macho' ? e.macho : e.femea;
    m.base = casas((total(e.macho) - total(sp)) / 12, 1);
    if (compra) m.agio = casas(total(compra) / total(e.macho) - 1, 3);
    if (venda) m.bonus = casas(total(venda) / total(e.macho) - 1, 3);
    const aba = abas.find((a) => /^alimentacao/.test(norm(a.nome)) && !/bezerro/.test(norm(a.nome)) && fazendaDe(a.nome) === m.fazenda);
    for (const x of aba?.linhas ?? []) (x ?? []).forEach((c, k) => {
      if (norm(c) === 'quebra da viagem') m.quebra = n(x[k + 1]) ?? m.quebra;
      const f = /^(\d+) ?km de distancia a r\$ ?([\d,.]+) por km/.exec(norm(c));
      if (f) { m.km = Number(f[1]); m.rsKm = Number(f[2].replace(',', '.')); }
    });
  }
  return p;
}
type Criar = (nome: string, grupo: Grupo, unidade: string) => Insumo;

function lerAlimentacao(l: Celula[][], fazenda: FazendaOrcamento, fazendas: Orcamento['fazendas'], plano: Plano, insumo: Criar) {
  const dietas: Dieta[] = [];
  (l[0] ?? []).forEach((c, k) => {
    if (!/^inclusao/.test(norm(c))) return;
    const d: Dieta = { id: `d${plano.dietas.length + dietas.length + 1}`, nome: txt(l[0][k - 1]), fazenda, itens: [] };
    for (const x of l.slice(1)) {
      const nome = txt(x?.[k - 1]);
      if (!nome || /^total$/i.test(nome)) break;
      const i = insumo(nome, 'alimento', 'kg'), ms = n(x[k + 1]), preco = n(x[k + 4]), inclusao = n(x[k]) ?? 0;
      if (ms) (i.ms ??= {})[fazenda] ??= ms;
      if (preco != null) i.preco[fazenda] ??= casas(preco, 4);
      if (inclusao) d.itens.push({ insumoId: i.id, inclusao: casas(inclusao, 5) });
    }
    dietas.push(d);
  });
  plano.dietas.push(...dietas);
  const h = l.findIndex((x) => x?.some((c) => /^suplementacao/.test(norm(c))));
  if (h < 0) return;
  const rcs = (l[h - 1] ?? []).flatMap((c, k) => (/^rc/.test(norm(c)) ? [n(l[h - 1][k + 1])] : []));
  const blocos = l[h].flatMap((c, k) => (/^suplementacao/.test(norm(c)) ? [{ k, sexo: norm(l[h][k + 1]) }] : []));
  for (const categoria of ['macho', 'femea'] as Categoria[]) {
    const r = fazendas[fazenda][categoria];
    if (!r.inicial && !r.compra.some((q) => q)) continue; // a planilha repete blocos que a fazenda não usa
    const b = blocos.findIndex((x) => x.sexo.includes(categoria));
    if (b < 0) continue;
    const k = blocos[b].k;
    const linhas = l.slice(h + 1).slice(0, 6).filter((x) => x && txt(x[k]) && !/^total$/i.test(txt(x[k])) && n(x[k + 5]) != null);
    plano.desempenhos.push({
      id: `${fazenda}-${categoria}`, fazenda, categoria, pesoInicial: n(linhas[0]?.[k + 5]) ?? 0, rc: rcs[b] ?? rcs[0] ?? 0.55,
      fases: linhas.filter((x) => n(x[k + 6])! > n(x[k + 5])!).map((x) => ({
        dietaId: dietas.find((d) => norm(d.nome) === norm(x[k]))?.id ?? '', gmd: n(x[k + 1]) ?? 0, consumo: n(x[k + 3]) ?? 0, pesoSaida: n(x[k + 6]) ?? 0,
      })),
    });
  }
}

const USO: [RegExp, string][] = [[/^rec/, 'Recepção'], [/^safr/, 'Safrinha'], [/^santa/, 'Santa-fé'], [/^capin/, 'Capineira'], [/^enferm/, 'Enfermaria'], [/^cerca/, 'Cerca']];
const SIGLA: Record<string, FazendaOrcamento> = { roo: 'Verde', serr: 'Serrinha', pp: 'JB' };
function lerAreas(l: Celula[][], plano: Plano, insumo: Criar) {
  const h = l.findIndex((x) => x?.some((c) => norm(c) === 'pasto') && x.some((c) => norm(c) === 'ha'));
  if (h < 0) return;
  const cab = l[h], col = (r: RegExp) => cab.findIndex((c) => r.test(norm(c)));
  const [cu, cf, cp, ch, cr, cg, cl, peso] = [/^unidade/, /^formato/, /^pasto$/, /^ha$/, /^retiro/, /^pastagem/, /^lotacao/, /total de peso/].map(col);
  // a 2ª "Unidade" começa o bloco que só multiplica dose por hectare
  const fim = cab.findIndex((c, k) => k > cu && norm(c) === 'unidade');
  const produtos = cab.flatMap((c, k) => (k > peso && (fim < 0 || k < fim) && txt(c) && !/^coluna/.test(norm(c)) ? [{ k, titulo: txt(c) }] : []));
  // os preços ficam no resumo de cima, com nomes parecidos
  const lp = l.findIndex((x) => x?.some((c) => norm(c) === 'preco')), topo = l[0] ?? [];
  const chave = (s: string) => norm(s).replace(/soma de |^\d{5,}\s*-\s*|\s*-\s*\d{5,}$/g, '').replace('wg 720', 'glifosato').split(' ').slice(0, 1).join('');
  const precos = new Map(topo.flatMap((c, k) => { const p = lp >= 0 ? n(l[lp][k]) : undefined; return txt(c) && p != null ? [[chave(txt(c)), p] as const] : []; }));
  const planos = new Map<string, Plano['aplicacoes'][number]>();
  for (const x of l.slice(h + 1)) {
    const fazenda = SIGLA[norm(x?.[cu])], ha = n(x?.[ch]);
    if (!fazenda || !ha) continue;
    const area: Area = { id: `a${plano.areas.length + 1}`, fazenda, codigo: txt(x[cp]), ha: casas(ha, 2), retiro: txt(x[cr]) || undefined, pastagem: txt(x[cg]) || undefined, uso: USO.find(([r]) => r.test(norm(x[cf])))?.[1] ?? 'Pastejo', lotacao: n(x[cl]) || undefined };
    plano.areas.push(area);
    for (const p of produtos) {
      const dose = n(x[p.k]);
      if (!dose || dose < 0) continue;
      const nome = p.titulo.replace(/^\d{5,}\s*-\s*|\s*-\s*\d{5,}$/g, '').replace(/\s*(kg|l\/h[áa]|gr\/h[áa])$/i, '').trim(), t = norm(nome);
      const grupo: Grupo = /gesso|calcario|^ssp|^kcl|yara|ureia/.test(t) ? 'fertilizante' : /engeo|curyo/.test(t) ? 'inseticida' : /aminol|artys|zartan|station|pastejo|glifosato|cletodim/.test(t) ? 'herbicida' : 'defensivo';
      const i = insumo(nome, grupo, grupo === 'fertilizante' || /kg|gr\/h/i.test(p.titulo) ? 'kg' : 'L');
      const preco = precos.get(chave(p.titulo));
      if (preco != null) i.preco[fazenda] ??= preco;
      const k = `${fazenda}|${i.id}|${dose}`;
      const a = planos.get(k) ?? { id: `p${planos.size + 1}`, fazenda, insumoId: i.id, dose, meses: [], areaIds: [] };
      a.areaIds.push(area.id);
      planos.set(k, a);
    }
  }
  plano.aplicacoes.push(...planos.values());
}

function lerSanidade(l: Celula[][], plano: Plano, insumo: Criar, fazendas: Orcamento['fazendas']) {
  let fazenda: FazendaOrcamento | undefined, recria = -1, engorda = -1;
  for (const x of l) {
    if (!x) continue;
    const faz = x.find((c) => /^faz\./.test(norm(c)));
    if (faz) { fazenda = fazendaDe(faz); continue; }
    const r = x.findIndex((c) => norm(c) === 'recria'), e = x.findIndex((c) => norm(c) === 'engorda');
    if (r >= 0 && e >= 0) { recria = r; engorda = e; continue; }
    const nome = txt(x[recria - 1]);
    if (!fazenda || recria < 1 || !nome) continue;
    const t = norm(nome);
    for (const [k, rotulo] of [[recria, 'Recepção'], [engorda, 'Entrada na engorda']] as const) {
      const dose = n(x[k]);
      if (!dose) continue;
      const manejo = /brinco|tag/.test(t);
      const i = insumo(nome.replace(/\s+(dose|ml|un)(?=\s+-)/i, ''), manejo ? 'manejo' : 'medicamento', manejo || / un /.test(t) ? 'un' : /dose|raiva/.test(t) ? 'dose' : 'mL');
      let p = plano.protocolos.find((y) => y.fazenda === fazenda && y.nome === rotulo);
      if (!p) {
        const f = fazendas[fazenda];
        p = { id: `s${plano.protocolos.length + 1}`, nome: rotulo, fazenda, categorias: (['macho', 'femea'] as Categoria[]).filter((c) => f[c].compra.some((q) => q)), dias: 0, itens: [] };
        plano.protocolos.push(p);
      }
      if (!p.itens.some((y) => y.insumoId === i.id)) p.itens.push({ insumoId: i.id, dose });
    }
  }
}
