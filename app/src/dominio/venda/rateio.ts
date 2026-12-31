/** Quantos contratos da trava vão para cada lote finalidade, como são informados na tela. */
import { contaLote, contratosADividir, nomesDeLote, normalizarLote, partesDeHoje, repartir, type Lote, type Trava } from './plataforma';

export interface LinhaLote { lote: string; contratos?: number }

export const linhasDaTrava = (t: Trava): LinhaLote[] => {
  const nomes = nomesDeLote(t.lote), partes = partesDeHoje(t);
  return nomes.length ? nomes.map((lote, k) => ({ lote, contratos: nomes.length > 1 ? partes?.[k] ?? t.porLote?.[lote] : undefined })) : [{ lote: '' }];
};
/** O acumulador já em andamento é dividido com uma casa: a dobra e a porção simples não fecham contrato inteiro. */
const casa = (t: Trava) => (t.acumulado != null ? 10 : 1);
export const totalADividir = (t: Trava) => Math.round(contratosADividir(t) * casa(t)) / casa(t);

/** Acumulador de um lote só que fixou mais do que o lote vende: quanto fica nele e quanto pode ir para outro. */
export function excessoDoLote(t: Trava, lotes: Lote[], outras: Trava[]): { precisa: number; sobra: number } | undefined {
  const nomes = nomesDeLote(t.lote);
  const l = t.acumulado != null && nomes.length === 1 ? lotes.find((x) => normalizarLote(x.nome) === nomes[0]) : undefined;
  if (!l) return undefined;
  const c = contaLote(l, outras), dez = (x: number) => Math.round(x * 10) / 10;
  const precisa = dez(Math.max(0, c.contratos - c.contratosTravados)), sobra = dez(totalADividir(t) - precisa);
  return sobra > 0 ? { precisa, sobra } : undefined;
}

export const dividirPorIgual = (linhas: LinhaLote[], total: number, casas = 0): LinhaLote[] => {
  const f = 10 ** casas, q = repartir(linhas.map(() => 1), Math.round(total * f)).map((x) => x / f);
  return linhas.map((l, k) => ({ ...l, contratos: q[k] || undefined }));
};

/** Confere as linhas e devolve a trava com os lotes. Um lote só fica com todos os contratos. */
export function comLotes(t: Trava, linhas: LinhaLote[]): { trava: Trava; erros: string[] } {
  const usadas = linhas.filter((l) => l.lote.trim() || l.contratos).map((l) => ({ ...l, nomes: nomesDeLote(l.lote) }));
  const nomes = usadas.flatMap((l) => l.nomes);
  const erros: string[] = [];
  if (usadas.some((l) => !l.nomes.length)) erros.push('Escolha o lote finalidade de cada linha.');
  if (usadas.some((l) => l.nomes.length > 1)) erros.push('Coloque um lote finalidade em cada linha.');
  const repetido = nomes.find((n, k) => nomes.indexOf(n) !== k);
  if (repetido) erros.push(`O lote ${repetido} está repetido.`);
  // o que já foi rolado com um lote que saiu volta com ele se a rolagem for desfeita
  // (no acumulador a divisão é proporção do fixado: quem saiu entra pelo que rolou, na mesma medida dos outros)
  const saiuCom = (n: string) => t.liquidacoes.reduce((s, l) => s + ((l.loteRolado ?? (l.lote && normalizarLote(l.lote))) === n ? l.contratos : 0), 0);
  const rolados = t.liquidacoes.flatMap((l) => (l.loteRolado && !nomes.includes(l.loteRolado) && t.porLote?.[l.loteRolado] ? [[l.loteRolado, t.acumulado != null ? saiuCom(l.loteRolado) : t.porLote[l.loteRolado]] as const] : []));
  const lote = nomes.join(' / ') || undefined;
  const total = totalADividir({ ...t, lote });
  const partes = [...rolados, ...(usadas.length > 1 || rolados.length ? usadas.map((l) => [l.nomes[0], l.contratos ?? (usadas.length === 1 ? total : 0)] as const) : [])];
  const trava: Trava = { ...t, lote, porLote: partes.length ? Object.fromEntries(partes) : undefined };
  if (usadas.length > 1 && usadas.some((l) => !(l.contratos && l.contratos > 0))) erros.push('Informe quantos contratos vão para cada lote.');
  else if (usadas.length > 1 || usadas[0]?.contratos) {
    const soma = Math.round(usadas.reduce((s, l) => s + (l.contratos ?? 0), 0) * 100) / 100, br = (x: number) => x.toLocaleString('pt-BR');
    if (soma !== total) erros.push(`Os lotes somam ${br(soma)} contratos e a trava tem ${br(total)}${t.acumulado != null ? ' fixados até hoje' : ''}.`);
  }
  return { trava, erros };
}
