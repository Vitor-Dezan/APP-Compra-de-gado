/**
 * Lotes finalidade do Multbovinos. A plataforma só conhece `FonteMultbovinos`:
 * hoje a fonte é o Excel do Gerador de Relatórios (uma linha por animal);
 * quando o fornecedor liberar um acesso de API, entra outra fonte aqui e nada
 * mais muda.
 */
import { comCabecalho, dataISO, type Aba, type Celula } from '../dominio/venda/planilha';
import { diasEntre } from '../dominio/compra/datas';
import { lerDieta, type DietaDoLote } from '../dominio/venda/dieta';
import { gpdDe, normalizarLote, POUCOS_ANIMAIS, type Acerto, type Embarque, type Pesagem, type RetratoMultbovinos } from '../dominio/venda/plataforma';

export interface AnimalMultbovinos {
  lote: string; propriedade?: string; local?: string; sexo?: string; raca?: string; fornecedor?: string; sisbov?: string;
  dataEntrada?: string; dataSisbov?: string; pesoInicialKg?: number; ultimoPesoKg?: number; dataUltimoPeso?: string;
  dataPesoInicial?: string; penultimoPesoKg?: number; dataPenultimoPeso?: string;
  dataVenda?: string; pesoVendaKg?: number; cliente?: string;
  /** todas as pesagens, quando o relatório vem do banco */
  pesagens?: { data: string; pesoKg: number }[];
  /** só na primeira linha de cada lote */
  dieta?: DietaDoLote;
}
export interface FonteMultbovinos { buscarAnimais(): Promise<AnimalMultbovinos[]> }

/** Títulos exatos dos campos do Gerador de Relatórios. */
export const CAMPOS_MULTBOVINOS = [
  'Propriedade', 'Sexo', 'Raça', 'SISBOV', 'Data Identificação SISBOV', 'Data Certificação SISBOV', 'Fornecedor', 'Data Aquisição', 'Data Cadastro',
  'Localidade Atual', 'Lote Finalidade', 'Data Peso Inicial', 'Peso Inicial', 'Data Último Peso', 'Último Peso', 'Data Penúltimo Peso', 'Penúltimo Peso',
] as const;
/** relatório dos vendidos: mesmos campos do lote e estes */
export const CAMPOS_EMBARQUE = ['Data Venda', 'Peso Venda', 'Cliente'] as const;
/** só no relatório do robô: "03/07/2026=248;17/11/2026=341" */
export const CAMPO_PESAGENS = 'Todas as Pesagens';
export const CAMPO_DIETAS = 'Dietas do Lote', CAMPO_CONSUMO = 'Consumo da Dieta';
type Campo = typeof CAMPO_DIETAS | typeof CAMPO_CONSUMO | typeof CAMPO_PESAGENS | (typeof CAMPOS_MULTBOVINOS)[number] | (typeof CAMPOS_EMBARQUE)[number];

export type CampoSisbov = 'Data Identificação SISBOV' | 'Data Certificação SISBOV';

const n = (c: Celula) => {
  const x = typeof c === 'number' ? c : Number(String(c ?? '').replace(/\s*kg$/i, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(x) && x > 0 ? x : undefined;
};
const t = (c: Celula) => String(c ?? '').trim() || undefined;
const lerPesagens = (c: Celula) => {
  const v = (t(c) ?? '').split(';').flatMap((x) => { const [d, p] = x.split('='); const data = dataISO(d), pesoKg = Number(p); return data && pesoKg > 0 ? [{ data, pesoKg }] : []; });
  return v.length ? v : undefined;
};

export function animaisDoRelatorio(abas: Aba[], sisbov: CampoSisbov = 'Data Identificação SISBOV'): AnimalMultbovinos[] {
  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Lote Finalidade']);
    if (!c) continue;
    if (c.tem('Data de embarque')) throw new Error('Este arquivo é a planilha de planejamento. Use a Carga inicial, mais abaixo.');
    return c.corpo.flatMap((l) => {
      const v = (k: Campo) => l?.[c.col(k)];
      const dataVenda = dataISO(v('Data Venda'));
      const lote = t(v('Lote Finalidade')) ?? (dataVenda && 'SEM LOTE');
      return lote ? [{
        lote, propriedade: t(v('Propriedade')), local: t(v('Localidade Atual')), sexo: t(v('Sexo')), raca: t(v('Raça')), fornecedor: t(v('Fornecedor')), sisbov: t(v('SISBOV')),
        dataEntrada: dataISO(v('Data Aquisição')) ?? dataISO(v('Data Cadastro')), dataSisbov: dataISO(v(sisbov)),
        pesoInicialKg: n(v('Peso Inicial')), ultimoPesoKg: n(v('Último Peso')), dataUltimoPeso: dataISO(v('Data Último Peso')),
        dataPesoInicial: dataISO(v('Data Peso Inicial')), penultimoPesoKg: n(v('Penúltimo Peso')), dataPenultimoPeso: dataISO(v('Data Penúltimo Peso')),
        dataVenda, pesoVendaKg: n(v('Peso Venda')), cliente: t(v('Cliente')), pesagens: lerPesagens(v(CAMPO_PESAGENS)), dieta: lerDieta(t(v(CAMPO_DIETAS)), t(v(CAMPO_CONSUMO))),
      }] : [];
    });
  }
  throw new Error('Não achei a coluna "Lote Finalidade". Marque os campos indicados no Gerador de Relatórios e gere o XLSX de novo.');
}

export interface LoteMultbovinos { nome: string; propriedade?: string; sexo: string; raca: string; retrato: RetratoMultbovinos }

const media = (v: (number | undefined)[]) => {
  const x = v.filter((i): i is number => i != null);
  return x.length ? x.reduce((s, i) => s + i, 0) / x.length : undefined;
};
/** valor que mais aparece */
const comum = (v: (string | undefined)[]) => {
  const m = new Map<string, number>();
  for (const i of v) if (i) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
};
const maior = (v: (string | undefined)[]) => v.filter(Boolean).sort().at(-1);
const nomeSexo = (s?: string) => (/^f/i.test(s ?? '') ? 'Fêmea' : /^m/i.test(s ?? '') ? 'Macho' : (s ?? ''));


/** As pesagens que o relatório traz de cada animal, da primeira à última, sem repetir o dia. */
function pesagensDoAnimal(a: AnimalMultbovinos): { data: string; pesoKg: number }[] {
  const m = new Map<string, number>();
  for (const [data, peso] of [[a.dataPesoInicial, a.pesoInicialKg], [a.dataPenultimoPeso, a.penultimoPesoKg], [a.dataUltimoPeso, a.ultimoPesoKg]] as const) if (data && peso) m.set(data, peso);
  return [...m].sort(([x], [y]) => x.localeCompare(y)).map(([data, pesoKg]) => ({ data, pesoKg }));
}
/** Primeira, segunda e última pesagem do lote. Pesagem de menos da metade não conta. */
function pesagensDoLote(as: AnimalMultbovinos[]): Pesagem[] {
  const todas = as.map(pesagensDoAnimal);
  return [0, 1, 2].flatMap((k) => {
    const x = todas.flatMap((p) => p[k] ?? []);
    return x.length >= as.length / 2 ? [{ data: comum(x.map((i) => i.data))!, pesoKg: media(x.map((i) => i.pesoKg))!, animais: x.length }] : [];
  });
}
/** até quantos dias uma pesagem do lote pode levar */
const DIAS_DA_PESAGEM = 3;
/** Todos os dias de pesagem do lote. Dias seguidos com animais diferentes são uma pesagem só; a de poucos animais não aparece. */
function todasDoLote(as: AnimalMultbovinos[]): Pesagem[] | undefined {
  const dias = new Map<string, Map<number, number>>();
  as.forEach((a, k) => a.pesagens?.forEach((p) => dias.set(p.data, (dias.get(p.data) ?? new Map<number, number>()).set(k, p.pesoKg))));
  const grupos: { data: string; ultimo: string; maior: number; pesos: Map<number, number> }[] = [];
  for (const [data, pesos] of [...dias].sort(([a], [b]) => a.localeCompare(b))) {
    const g = grupos.at(-1);
    const repetidos = g ? [...pesos.keys()].filter((k) => g.pesos.has(k)).length : 0;
    if (g && diasEntre(g.ultimo, data) <= DIAS_DA_PESAGEM && repetidos <= Math.min(g.pesos.size, pesos.size) * 0.1) {
      for (const [k, kg] of pesos) g.pesos.set(k, kg);
      if (pesos.size > g.maior) { g.data = data; g.maior = pesos.size; }
      g.ultimo = data;
    } else grupos.push({ data, ultimo: data, maior: pesos.size, pesos: new Map(pesos) });
  }
  const v = grupos.filter((g) => g.pesos.size >= as.length * POUCOS_ANIMAIS).map((g) => ({ data: g.data, pesoKg: media([...g.pesos.values()])!, animais: g.pesos.size }));
  return v.length ? v : undefined;
}
/** Ganho por dia: média dos ganhos ÷ média dos dias, só dos animais com as duas pesagens. */
function gpdMedio(v: [{ data?: string; pesoKg?: number }, { data?: string; pesoKg?: number }][]): number | undefined {
  const x = v.filter(([a, b]) => gpdDe(a as { data: string }, b as { data: string }) != null);
  const dias = x.reduce((s, [a, b]) => s + diasEntre(a.data!, b.data!), 0);
  return dias ? x.reduce((s, [a, b]) => s + b.pesoKg! - a.pesoKg!, 0) / dias : undefined;
}
/** Data em que quase todo o lote já estava certificado; quem veio depois é contado à parte. */
function sisbovDosAnimais(as: AnimalMultbovinos[]): Pick<RetratoMultbovinos, 'dataSisbov' | 'sisbovDepois'> {
  const d = as.flatMap((a) => a.dataSisbov ?? []).sort();
  if (!d.length) return {};
  const data = d[d.length - 1 - Math.floor(as.length * POUCOS_ANIMAIS)] ?? d[0];
  const depois = d.filter((x) => x > data);
  return { dataSisbov: data, ...(depois.length && { sisbovDepois: { animais: depois.length, data: depois.at(-1)! } }) };
}

export interface AcertoAnimal { liquido: number; bruto: number; desconto: number; bonificacao: number; arrobas: number; carcacaKg: number; pesoVivoKg: number; documento?: string }
/** nos relatórios de valor o ponto é decimal quando não há vírgula */
const valor = (c: Celula) => {
  const s = String(c ?? '').trim();
  const x = typeof c === 'number' ? c : Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(x) ? x : 0;
};
const chaveAcerto = (sisbov: string | undefined, data: string | undefined) => `${sisbov}|${data}`;

/** Relatório Venda de Animais (Analítico): o valor pago por animal, pelo SISBOV e dia da venda. Outro arquivo devolve null. */
export function acertosDoRelatorio(abas: Aba[]): Map<string, AcertoAnimal> | null {
  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Nº SISBOV', 'Valor Líquido']);
    if (!c) continue;
    const r = new Map<string, AcertoAnimal>();
    for (const l of c.corpo) {
      const v = (k: string) => l?.[c.col(k)];
      const sisbov = t(v('Nº SISBOV')), liquido = valor(v('Valor Líquido')), arrobas = valor(v('Peso frigorífico (@)'));
      if (!sisbov || !(liquido > 0) || !(arrobas > 0)) continue;
      r.set(chaveAcerto(sisbov, dataISO(v('Data'))), { liquido, arrobas, bruto: valor(v('Valor Animal')), desconto: valor(v('Valor Desconto')), bonificacao: valor(v('Valor Bonificação')), carcacaKg: valor(v('Peso frigorífico (KG)')), pesoVivoKg: valor(v('Peso')), documento: t(v('Documento')) });
    }
    return r;
  }
  return null;
}
function somarAnimais(as: AcertoAnimal[]): Acerto | undefined {
  if (!as.length) return undefined;
  const s = (k: Exclude<keyof AcertoAnimal, 'documento'>, casas = 2) => Math.round(as.reduce((x, a) => x + a[k], 0) * 10 ** casas) / 10 ** casas;
  return { animais: as.length, liquido: s('liquido'), bruto: s('bruto'), desconto: s('desconto'), bonificacao: s('bonificacao'), arrobas: s('arrobas', 3), carcacaKg: s('carcacaKg'), pesoVivoKg: s('pesoVivoKg'), documento: [...new Set(as.flatMap((a) => a.documento ?? []))].join(', ') || undefined };
}

/** Uma linha por animal vendido → um embarque por lote e dia. */
export function resumirEmbarques(animais: AnimalMultbovinos[], acertos?: Map<string, AcertoAnimal>): Embarque[] {
  const g = new Map<string, AnimalMultbovinos[]>();
  for (const a of animais) if (a.dataVenda) { const k = a.dataVenda + '|' + normalizarLote(a.lote); g.set(k, [...(g.get(k) ?? []), a]); }
  return [...g].map(([k, as]) => {
    const [data, lote] = k.split('|');
    const saida = (a: AnimalMultbovinos) => ({ data, pesoKg: a.pesoVendaKg ?? (a.dataUltimoPeso === data ? a.ultimoPesoKg : undefined) });
    const inicial = (a: AnimalMultbovinos) => ({ data: a.dataPesoInicial, pesoKg: a.pesoInicialKg });
    // a pesagem logo antes do embarque; a própria recepção não conta
    const engorda = (a: AnimalMultbovinos) => { const p = pesagensDoAnimal(a).filter((x) => x.data < data).slice(1).at(-1); return p ?? {}; };
    const eng = as.map(engorda).filter((x): x is { data: string; pesoKg: number } => 'data' in x);
    const temEngorda = eng.length >= as.length / 2;
    const dias = media(as.map((a) => (a.dataPesoInicial ? diasEntre(a.dataPesoInicial, data) : undefined)));
    const acerto = acertos && somarAnimais(as.flatMap((a) => acertos.get(chaveAcerto(a.sisbov, data)) ?? []));
    return {
      ...(acerto && { acerto }),
      id: `${data}-${lote.replace(/[^A-Z0-9]+/g, '-')}`, lote, data, cabecas: as.length, sexo: nomeSexo(comum(as.map((a) => a.sexo))), raca: comum(as.map((a) => a.raca)) ?? '', propriedade: comum(as.map((a) => a.propriedade)),
      pesoKg: media(as.map((a) => saida(a).pesoKg)), frigorifico: comum(as.map((a) => a.cliente)), pesoInicialKg: media(as.map((a) => a.pesoInicialKg)), dataInicial: comum(as.map((a) => a.dataPesoInicial)),
      ...(temEngorda && { pesoEngordaKg: media(eng.map((x) => x.pesoKg)), dataEngorda: comum(eng.map((x) => x.data)), gpdEngorda: gpdMedio(as.map((a) => [engorda(a), saida(a)])) }),
      dias: dias == null ? undefined : Math.round(dias), gpd: gpdMedio(as.map((a) => [inicial(a), saida(a)])),
    };
  }).sort((a, b) => b.data.localeCompare(a.data) || a.lote.localeCompare(b.lote));
}

/** Uma linha por animal → um retrato por lote. */
export function resumirLotes(animais: AnimalMultbovinos[], em: string): LoteMultbovinos[] {
  const g = new Map<string, AnimalMultbovinos[]>();
  for (const a of animais) {
    const k = normalizarLote(a.lote);
    g.set(k, [...(g.get(k) ?? []), a]);
  }
  return [...g].map(([nome, as]) => ({
    nome, propriedade: comum(as.map((a) => a.propriedade)), sexo: nomeSexo(comum(as.map((a) => a.sexo))), raca: comum(as.map((a) => a.raca)) ?? '',
    retrato: {
      em, cabecas: as.length, local: comum(as.map((a) => a.local)), dataEntrada: maior(as.map((a) => a.dataEntrada)),
      pesoInicialKg: media(as.map((a) => a.pesoInicialKg)), ultimoPesoKg: media(as.map((a) => a.ultimoPesoKg)), dataUltimoPeso: comum(as.map((a) => a.dataUltimoPeso)),
      pesagens: as.some((a) => a.dataPenultimoPeso) ? pesagensDoLote(as) : undefined, todasPesagens: todasDoLote(as), dieta: as.find((a) => a.dieta)?.dieta,
      gpd: gpdMedio(as.map((a) => [{ data: a.dataPesoInicial, pesoKg: a.pesoInicialKg }, { data: a.dataUltimoPeso, pesoKg: a.ultimoPesoKg }])),
      ...sisbovDosAnimais(as), semSisbov: as.filter((a) => !a.dataSisbov).length,
      fornecedores: [...new Set(as.flatMap((a) => a.fornecedor ?? []))].sort(),
    },
  })).sort((a, b) => a.nome.localeCompare(b.nome));
}
