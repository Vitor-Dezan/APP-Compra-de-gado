/**
 * Feriados nacionais e estaduais, dias úteis e pregões da B3. Calculados aqui
 * para funcionar sem internet e para qualquer ano. Nacionais conferidos com a
 * BrasilAPI e o calendário da B3 de 2027; estaduais, com a base pública
 * vacanza/holidays. Feriado de município não entra.
 */
import { somarDias } from './compra/datas';

export interface Feriado { data: string; nome: string; uf?: string }

export const ESTADOS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

const FIXOS: [string, string][] = [
  ['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência'],
  ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'], ['12-25', 'Natal'],
];
/** só os que não são também nacionais; estado sem linha aqui não tem feriado próprio */
const DO_ESTADO: Record<string, [string, string][]> = {
  AC: [['01-23', 'Dia do Evangélico'], ['03-08', 'Dia da Mulher'], ['06-15', 'Aniversário do Acre'], ['09-05', 'Dia da Amazônia'], ['11-17', 'Tratado de Petrópolis']],
  AL: [['06-24', 'São João'], ['06-29', 'São Pedro'], ['09-16', 'Emancipação de Alagoas'], ['11-30', 'Dia do Evangélico']],
  AM: [['09-05', 'Elevação do Amazonas a província']],
  AP: [['03-19', 'São José'], ['07-25', 'São Tiago'], ['09-13', 'Criação do Território']],
  BA: [['07-02', 'Independência da Bahia']],
  CE: [['03-19', 'São José'], ['03-25', 'Data Magna do Ceará'], ['08-15', 'Nossa Senhora da Assunção']],
  DF: [['11-30', 'Dia do Evangélico']],
  GO: [['07-26', 'Fundação da cidade de Goiás'], ['10-24', 'Pedra fundamental de Goiânia']],
  MA: [['07-28', 'Adesão do Maranhão']],
  MS: [['10-11', 'Criação do Estado de Mato Grosso do Sul']],
  PA: [['08-15', 'Adesão do Pará']],
  PB: [['08-05', 'Fundação da Paraíba']],
  PE: [['03-06', 'Revolução Pernambucana']],
  PI: [['10-19', 'Dia do Piauí']],
  RJ: [['04-23', 'São Jorge']],
  RN: [['08-07', 'Dia do Rio Grande do Norte'], ['10-03', 'Mártires de Cunhaú e Uruaçu']],
  RO: [['01-04', 'Criação de Rondônia'], ['06-18', 'Dia do Evangélico']],
  RR: [['10-05', 'Criação de Roraima']],
  RS: [['09-20', 'Dia do Gaúcho']],
  SE: [['07-08', 'Emancipação de Sergipe']],
  SP: [['07-09', 'Revolução Constitucionalista']],
  TO: [['03-18', 'Dia da Autonomia'], ['09-08', 'Nossa Senhora da Natividade'], ['10-05', 'Criação do Tocantins']],
};

/** Domingo de Páscoa (calendário gregoriano). */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

const guardados = new Map<string, Map<string, Feriado>>();
function doAno(ano: number, uf = ''): Map<string, Feriado> {
  const k = ano + uf;
  let m = guardados.get(k);
  if (!m) {
    const p = pascoa(ano);
    const moveis: [string, string][] = [[somarDias(p, -48), 'Carnaval'], [somarDias(p, -47), 'Carnaval'], [somarDias(p, -2), 'Sexta-feira Santa'], [somarDias(p, 60), 'Corpus Christi']];
    const nac = [...FIXOS.map(([d, nome]) => [`${ano}-${d}`, nome] as const), ...moveis];
    m = new Map([
      ...(DO_ESTADO[uf] ?? []).map(([d, nome]) => ({ data: `${ano}-${d}`, nome, uf })),
      ...(uf === 'ES' ? [{ data: somarDias(p, 8), nome: 'Nossa Senhora da Penha', uf }] : []),
      ...nac.map(([data, nome]) => ({ data, nome })),
    ].sort((x, y) => x.data.localeCompare(y.data)).map((f) => [f.data, f]));
    guardados.set(k, m);
  }
  return m;
}

/** Feriado nacional ou, com `uf`, também o do estado. */
export const feriadoDe = (data: string, uf?: string): Feriado | undefined => doAno(Number(data.slice(0, 4)), uf).get(data);

export function feriadosEntre(de: string, ate: string, uf?: string): Feriado[] {
  const r: Feriado[] = [];
  for (let a = Number(de.slice(0, 4)); a <= Number(ate.slice(0, 4)); a++) r.push(...doAno(a, uf).values());
  return r.filter((f) => f.data >= de && f.data <= ate);
}

const fimDeSemana = (data: string) => [0, 6].includes(new Date(data + 'T12:00:00Z').getUTCDay());
/** dia em que o banco paga: feriado só de estado não conta */
export const diaUtil = (data: string) => !fimDeSemana(data) && !feriadoDe(data);

export interface Prazo { dias: number; uteis: boolean }
export function somarPrazo(data: string, p: Prazo): string {
  if (!p.uteis) return somarDias(data, p.dias);
  let d = data;
  for (let falta = p.dias; falta > 0;) { d = somarDias(d, 1); if (diaUtil(d)) falta--; }
  return d;
}
export const textoPrazo = (p: Prazo) => `${p.dias} ${p.dias === 1 ? (p.uteis ? 'dia útil' : 'dia corrido') : p.uteis ? 'dias úteis' : 'dias corridos'}`;

/** A B3 também não abre na véspera do Natal nem no último dia do ano. */
export const temPregao = (data: string) => diaUtil(data) && !['12-24', '12-31'].includes(data.slice(5));
export function pregoesEntre(de: string, ate: string): string[] {
  const r: string[] = [];
  for (let d = de; d <= ate && r.length < 2000; d = somarDias(d, 1)) if (temPregao(d)) r.push(d);
  return r;
}
