/** Quantos contratos da trava vão para cada lote finalidade, como são informados na tela. */
import { contratosADividir, nomesDeLote, repartir, type Trava } from './plataforma';

export interface LinhaLote { lote: string; contratos?: number }

export const linhasDaTrava = (t: Trava): LinhaLote[] => {
  const nomes = nomesDeLote(t.lote);
  return nomes.length ? nomes.map((lote) => ({ lote, contratos: nomes.length > 1 ? t.porLote?.[lote] : undefined })) : [{ lote: '' }];
};

export const dividirPorIgual = (linhas: LinhaLote[], total: number): LinhaLote[] => {
  const q = repartir(linhas.map(() => 1), total);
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
  const rolados = t.liquidacoes.flatMap((l) => (l.loteRolado && !nomes.includes(l.loteRolado) && t.porLote?.[l.loteRolado] ? [[l.loteRolado, t.porLote[l.loteRolado]] as const] : []));
  const lote = nomes.join(' / ') || undefined;
  const total = contratosADividir({ ...t, lote });
  const partes = [...rolados, ...(usadas.length > 1 || rolados.length ? usadas.map((l) => [l.nomes[0], l.contratos ?? (usadas.length === 1 ? total : 0)] as const) : [])];
  const trava: Trava = { ...t, lote, porLote: partes.length ? Object.fromEntries(partes) : undefined };
  if (usadas.length > 1 && usadas.some((l) => !(l.contratos && l.contratos > 0))) erros.push('Informe quantos contratos vão para cada lote.');
  else if (usadas.length > 1 || usadas[0]?.contratos) {
    const soma = usadas.reduce((s, l) => s + (l.contratos ?? 0), 0);
    if (soma !== total) erros.push(`Os lotes somam ${soma} contratos e a trava tem ${total}.`);
  }
  return { trava, erros };
}
