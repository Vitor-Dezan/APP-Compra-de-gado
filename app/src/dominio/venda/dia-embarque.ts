/** Dias em que se embarca, avisos por semana, feriados e prazo de recebimento de cada frigorífico. */
import type { Carimbo } from '../compra/tipos';
import { somarDias } from '../compra/datas';
import { FAZENDAS_CADASTRO } from '../compra/cadastros-padrao';
import { feriadoDe, type Prazo } from '../calendario';

export interface AvisoEmbarque extends Partial<Carimbo> {
  id: string;
  /** só no registro ID_DIAS: 0 = domingo … 6 = sábado */
  dias?: number[];
  /** só no registro ID_DIAS: estado de cada fazenda, para os feriados */
  estados?: Record<string, string>;
  texto?: string;
  /** dias da semana do aviso; vazio = todos */
  semana?: number[];
  /** semanas do mês do aviso (1 a 5); vazio = todas */
  semanas?: number[];
  /** aviso antigo, cadastrado por data */
  de?: string;
  ate?: string;
  /** vazio = vale para todos */
  frigorifico?: string;
  fazenda?: string;
  /** aviso de recebimento: quantos dias depois do embarque o frigorífico paga */
  recebimento?: Prazo;
}
export const ID_DIAS = 'dias-embarque';
/** segunda a quinta */
export const DIAS_PADRAO = [1, 2, 3, 4];
export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
/** a 1ª semana são os dias 1 a 7: nela cai a primeira segunda, a primeira terça… */
export const SEMANAS = [1, 2, 3, 4, 5].map((n) => ({ n, nome: `${n}ª semana`, dias: n < 5 ? `dias ${n * 7 - 6} a ${n * 7}` : 'do dia 29 em diante' }));

const numeroDia = (data: string) => new Date(data + 'T12:00:00Z').getUTCDay();
export const diaSemana = (data: string) => DIAS_SEMANA[numeroDia(data)];
export const semanaDoMes = (data: string) => Math.ceil(Number(data.slice(8, 10)) / 7);
export const diasDeEmbarque = (avisos: AvisoEmbarque[]) => avisos.find((a) => a.id === ID_DIAS)?.dias ?? DIAS_PADRAO;
export const estadoDaFazenda = (avisos: AvisoEmbarque[], fazenda?: string): string | undefined =>
  (fazenda && (avisos.find((a) => a.id === ID_DIAS)?.estados?.[fazenda] || FAZENDAS_CADASTRO.find((f) => f.id === fazenda)?.uf)) || undefined;

/** "segunda, terça e quinta" ou "segunda a quinta" quando são seguidos */
export function textoDias(dias: number[]): string {
  const d = [...dias].sort((a, b) => a - b);
  const n = d.map((x) => DIAS_SEMANA[x]);
  if (d.length > 2 && d.at(-1)! - d[0] === d.length - 1) return `${n[0]} a ${n.at(-1)}`;
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] ?? 'nenhum dia';
}
/** "segunda e terça, na 1ª e 3ª semana do mês" */
export function textoSemanas(a: Pick<AvisoEmbarque, 'semana' | 'semanas'>): string {
  const s = [...(a.semanas ?? [])].sort().map((n) => `${n}ª`);
  const quais = !s.length ? 'toda semana' : `na ${s.length > 1 ? `${s.slice(0, -1).join(', ')} e ${s.at(-1)}` : s[0]} semana do mês`;
  return `${a.semana?.length ? textoDias(a.semana) : 'todos os dias'}, ${quais}`;
}

type Quem = { frigorifico?: string; fazenda?: string };
const vale = (a: AvisoEmbarque, data: string) => (a.semana?.length || a.semanas?.length
  ? (!a.semana?.length || a.semana.includes(numeroDia(data))) && (!a.semanas?.length || a.semanas.includes(semanaDoMes(data)))
  : !!a.de && data >= a.de && data <= (a.ate || a.de));

/** O que avisar sobre embarcar nesta data. Lista vazia = pode. */
export function avisosDoDia(data: string, avisos: AvisoEmbarque[], q: Quem = {}): string[] {
  const dias = diasDeEmbarque(avisos);
  const r: string[] = [];
  const f = feriadoDe(data, estadoDaFazenda(avisos, q.fazenda));
  if (f) r.push(`Feriado${f.uf ? ` em ${f.uf}` : ''}: ${f.nome}.`);
  if (!dias.includes(numeroDia(data))) r.push(`Cai em ${diaSemana(data)}: o embarque é de ${textoDias(dias)}.`);
  for (const a of avisos) {
    if (a.id === ID_DIAS || a.recebimento || !vale(a, data)) continue;
    if ((a.frigorifico && a.frigorifico !== q.frigorifico) || (a.fazenda && a.fazenda !== q.fazenda)) continue;
    r.push(a.texto || 'Data com aviso de embarque.');
  }
  return r;
}

/** Data sem aviso mais perto (na dúvida, a de antes). Não sugere data que já passou. */
export function diaMaisPerto(data: string, avisos: AvisoEmbarque[], q: Quem, hoje: string): string | undefined {
  for (let n = 1; n <= 30; n++)
    for (const k of [-n, n]) {
      const x = somarDias(data, k);
      if (x >= hoje && !avisosDoDia(x, avisos, q).length) return x;
    }
  return undefined;
}

/** Prazo do frigorífico ou, sem um só dele, o que vale para todos. */
export function prazoDoFrigorifico(avisos: AvisoEmbarque[], frigorifico?: string): Prazo | undefined {
  const r = avisos.filter((a) => a.recebimento);
  return (r.find((a) => a.frigorifico && a.frigorifico === frigorifico) ?? r.find((a) => !a.frigorifico))?.recebimento;
}
export const comPrazo = <T extends { frigorifico?: string; prazo?: Prazo }>(l: T, avisos: AvisoEmbarque[]): T => ({ ...l, prazo: prazoDoFrigorifico(avisos, l.frigorifico) });
