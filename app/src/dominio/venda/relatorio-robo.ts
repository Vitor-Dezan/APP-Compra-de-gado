import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';

/** O robô entrega uma vez por dia, ao meio-dia: com 36 horas, uma entrega já faltou. */
export const HORAS_ATRASO = 36;

/** Quando chegou o último relatório do Multbovinos e quanto ele trouxe. */
export function ultimoRelatorio(lotes: (LoteMultbovinos & { alteradoEm?: string })[], agora: number) {
  const em = lotes.map((x) => x.alteradoEm ?? '').sort().at(-1);
  if (!em) return undefined;
  // lote que saiu do rebanho continua guardado com a data antiga: não conta
  const dia = lotes.map((x) => x.retrato.em).sort().at(-1);
  const atuais = lotes.filter((x) => x.retrato.em === dia);
  return { em, lotes: atuais.length, animais: atuais.reduce((s, x) => s + x.retrato.cabecas, 0), atrasado: agora - Date.parse(em) > HORAS_ATRASO * 3_600_000 };
}
