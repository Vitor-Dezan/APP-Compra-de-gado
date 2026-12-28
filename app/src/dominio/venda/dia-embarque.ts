/** Dias em que se embarca e avisos cadastrados (feriado, parada de frigorífico…). */
import type { Carimbo } from '../compra/tipos';
import { somarDias } from '../compra/datas';

export interface AvisoEmbarque extends Partial<Carimbo> {
  id: string;
  /** só no registro ID_DIAS: 0 = domingo … 6 = sábado */
  dias?: number[];
  texto?: string;
  de?: string;
  /** vazio = só o dia `de` */
  ate?: string;
  /** vazio = vale para todos */
  frigorifico?: string;
  fazenda?: string;
}
export const ID_DIAS = 'dias-embarque';
/** segunda a quinta */
export const DIAS_PADRAO = [1, 2, 3, 4];
export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const numeroDia = (data: string) => new Date(data + 'T12:00:00Z').getUTCDay();
export const diaSemana = (data: string) => DIAS_SEMANA[numeroDia(data)];
export const diasDeEmbarque = (avisos: AvisoEmbarque[]) => avisos.find((a) => a.id === ID_DIAS)?.dias ?? DIAS_PADRAO;

/** "segunda, terça e quinta" ou "segunda a quinta" quando são seguidos */
export function textoDias(dias: number[]): string {
  const d = [...dias].sort((a, b) => a - b);
  const n = d.map((x) => DIAS_SEMANA[x]);
  if (d.length > 2 && d.at(-1)! - d[0] === d.length - 1) return `${n[0]} a ${n.at(-1)}`;
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] ?? 'nenhum dia';
}

type Quem = { frigorifico?: string; fazenda?: string };

/** O que avisar sobre embarcar nesta data. Lista vazia = pode. */
export function avisosDoDia(data: string, avisos: AvisoEmbarque[], q: Quem = {}): string[] {
  const dias = diasDeEmbarque(avisos);
  const r: string[] = [];
  if (!dias.includes(numeroDia(data))) r.push(`Cai em ${diaSemana(data)}: o embarque é de ${textoDias(dias)}.`);
  for (const a of avisos) {
    if (a.id === ID_DIAS || !a.de || data < a.de || data > (a.ate || a.de)) continue;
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
