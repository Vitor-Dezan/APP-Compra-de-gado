import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';

/** O robô atualiza todo dia ao meio-dia: com 36 horas, uma atualização já faltou. */
export const HORAS_VELHO = 36;

/** Só os lotes do último relatório: o que saiu do rebanho continua guardado, com a data da última vez em que veio. */
export function doUltimoRelatorio<T extends { alteradoEm?: string }>(lotes: T[]): T[] {
  const em = lotes.map((x) => x.alteradoEm ?? '').sort().at(-1);
  // os lotes de um relatório são gravados juntos, com diferença de milésimos
  return em ? lotes.filter((x) => Date.parse(em) - Date.parse(x.alteradoEm ?? '') < 60_000) : lotes;
}

/** Quando chegou o último relatório do Multbovinos e quanto ele trouxe. */
export function ultimoRelatorio(lotes: (LoteMultbovinos & { alteradoEm?: string })[], agora: number) {
  const em = lotes.map((x) => x.alteradoEm ?? '').sort().at(-1);
  if (!em) return undefined;
  const atuais = doUltimoRelatorio(lotes);
  return { em, lotes: atuais.length, animais: atuais.reduce((s, x) => s + x.retrato.cabecas, 0), velho: agora - Date.parse(em) > HORAS_VELHO * 3_600_000 };
}

export interface EstadoRobo {
  situacao: 'parado' | 'pedido' | 'buscando' | 'enviando' | 'pronto' | 'erro';
  mensagem?: string | null;
  pedidoEm?: string | null;
  terminouEm?: string | null;
  quem?: string | null;
  /** o computador do robô deu sinal agora há pouco */
  ligado: boolean;
}

export const trabalhando = (e?: EstadoRobo) => !!e && (e.situacao === 'pedido' || (e.ligado && (e.situacao === 'buscando' || e.situacao === 'enviando')));

/** O que dizer do pedido. Sem pedido em andamento nem resultado novo, não diz nada. */
export function textoRobo(e: EstadoRobo | undefined, agora: number): { tom: 'andando' | 'ok' | 'ruim'; texto: string } | undefined {
  if (!e || e.situacao === 'parado') return undefined;
  if (e.situacao === 'pedido') return e.ligado
    ? { tom: 'andando', texto: 'Pedido enviado. O robô começa em alguns segundos.' }
    : { tom: 'ruim', texto: 'O computador do robô está desligado ou sem internet. O pedido está guardado e começa quando ele voltar.' };
  if (e.situacao === 'buscando' || e.situacao === 'enviando') {
    if (!e.ligado) return { tom: 'ruim', texto: 'O computador do robô parou no meio da busca. Clique em Atualizar pelo Multbovinos para tentar de novo.' };
    return { tom: 'andando', texto: e.situacao === 'buscando' ? 'O robô está buscando os lotes no Multbovinos. Leva uns 3 minutos, e você pode continuar usando o site.' : 'O robô está gravando os lotes no site. Falta pouco.' };
  }
  // resultado antigo não fica na tela
  if (!e.terminouEm || agora - Date.parse(e.terminouEm) > (e.situacao === 'pronto' ? 2 * 60_000 : 12 * 3_600_000)) return undefined;
  return e.situacao === 'pronto' ? { tom: 'ok', texto: 'Lotes atualizados pelo Multbovinos.' }
    : { tom: 'ruim', texto: e.mensagem || 'O robô não conseguiu buscar o relatório. Tente de novo.' };
}
