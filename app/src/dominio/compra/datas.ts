/** Datas do ciclo (ISO aaaa-mm-dd) e contrato do boi gordo na B3. */

/** Data + dias. */
export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.round(dias));
  return dt.toISOString().slice(0, 10);
}

/** Data local de hoje. */
/** dias corridos de `a` até `b` */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function hojeISO(): string {
  return dataLocal(new Date());
}

/** Data local (aaaa-mm-dd) de um carimbo de data/hora. */
export function dataLocal(quando: Date | string): string {
  const d = typeof quando === 'string' ? new Date(quando) : quando;
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const LETRAS_MES = 'FGHJKMNQUVXZ';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export interface ContratoB3 {
  /** "2027-08" */
  mes: string;
  /** "BGIQ27" */
  codigo: string;
  /** "agosto/2027" */
  rotulo: string;
}

/** Contrato futuro de boi gordo (BGI) do mês da data. */
export function contratoB3(data: string): ContratoB3 {
  const [a, m] = data.split('-').map(Number);
  return { mes: data.slice(0, 7), codigo: 'BGI' + LETRAS_MES[m - 1] + String(a % 100).padStart(2, '0'), rotulo: `${MESES[m - 1]}/${a}` };
}
