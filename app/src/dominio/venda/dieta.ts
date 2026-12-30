/**
 * A dieta que o lote come, trazida pelo robô do Multbovinos. O nome da dieta diz
 * a fase; a terminação é o que marca a entrada na engorda.
 */
import { dataISO } from './planilha';
import { diasEntre } from '../compra/datas';
import type { Pesagem, RetratoMultbovinos } from './plataforma';

export type FaseDieta = 'recepcao' | 'adaptacao' | 'recria' | 'terminacao' | 'outra';
export const NOME_FASE: Record<FaseDieta, string> = { recepcao: 'Recepção', adaptacao: 'Adaptação', recria: 'Recria', terminacao: 'Terminação', outra: 'Fase não identificada' };
export interface TrechoDieta { nome: string; de: string; ate: string }
export interface DietaDoLote {
  /** cada dieta que a maioria do lote comeu, da primeira à de hoje */
  trechos: TrechoDieta[];
  /** fornecido por cabeça por dia, na média dos últimos dias completos */
  kgDia?: number;
  /** matéria seca por cabeça por dia */
  msDia?: number;
  diasMedia?: number;
  /** último dia que entrou na média */
  consumoAte?: string;
}

/** Nomes usados nas três fazendas. RIP é a recria intensiva a pasto. */
export function faseDaDieta(nome: string): FaseDieta {
  const n = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (/RECEP|ESPERA/.test(n)) return 'recepcao';
  if (/\bADAP|TRANSI/.test(n)) return 'adaptacao';
  if (/RECRIA|\bRIP\b/.test(n)) return 'recria';
  if (/\bTERM|\bCONF/.test(n)) return 'terminacao';
  return 'outra';
}

export function lerDieta(trechos?: string, consumo?: string): DietaDoLote | undefined {
  const v = (trechos ?? '').split(';').flatMap((x) => {
    const [nome, i, f] = x.split('|');
    const de = dataISO(i), ate = dataISO(f);
    return nome?.trim() && de && ate ? [{ nome: nome.trim(), de, ate }] : [];
  });
  if (!v.length) return undefined;
  const [kg, ms, dias, ate] = (consumo ?? '').split('|');
  return { trechos: v, ...(Number(kg) > 0 && { kgDia: Number(kg), ...(Number(ms) > 0 && { msDia: Number(ms) }), diasMedia: Number(dias) || undefined, consumoAte: dataISO(ate) }) };
}

/** Sem trato há mais dias que isto, a dieta não é mais a de hoje. */
const DIAS_SEM_TRATO = 3;
/** até quantos dias do início da dieta uma pesagem ainda vale como o peso da entrada */
const DIAS_DO_PESO = 3;

/** A dieta de hoje, desde quando, e desde quando o lote está nesta fase. */
export function dietaAtual(d: DietaDoLote | undefined, em: string) {
  const t = d?.trechos.at(-1);
  if (!d || !t) return undefined;
  const fase = faseDaDieta(t.nome);
  let faseDesde = t.de;
  for (const x of d.trechos.slice(0, -1).reverse()) { if (faseDaDieta(x.nome) !== fase) break; faseDesde = x.de; }
  return { ...t, fase, faseDesde, parada: diasEntre(t.ate, em.slice(0, 10)) > DIAS_SEM_TRATO };
}

/**
 * Entrada na engorda pelo primeiro dia da dieta de terminação. O peso é o da
 * pesagem mais perto; sem pesagem perto, sai da última antes dela, pelo ganho da recria.
 */
export function entradaPelaDieta(r: RetratoMultbovinos | undefined, gmdRecria?: number): { data: string; pesoKg?: number; estimado: boolean } | undefined {
  const a = r && dietaAtual(r.dieta, r.em);
  if (!r || !a || a.fase !== 'terminacao') return undefined;
  const data = a.faseDesde;
  const longe = (p: Pesagem) => Math.abs(diasEntre(data, p.data));
  const v = (r.todasPesagens ?? r.pesagens ?? []).filter((p) => p.animais >= r.cabecas / 2);
  const perto = [...v].sort((x, y) => longe(x) - longe(y))[0];
  if (perto && longe(perto) <= DIAS_DO_PESO) return { data, pesoKg: Math.round(perto.pesoKg * 10) / 10, estimado: false };
  const antes = v.filter((p) => p.data < data).at(-1);
  return { data, pesoKg: antes && gmdRecria ? Math.round((antes.pesoKg + gmdRecria * diasEntre(antes.data, data)) * 10) / 10 : undefined, estimado: true };
}
