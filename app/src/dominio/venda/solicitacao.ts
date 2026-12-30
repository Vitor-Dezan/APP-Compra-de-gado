/**
 * Solicitação à mesa: o pedido de liquidação ou rolagem que a mesa executa na B3
 * antes de alguém lançar o preço no sistema. O pedido não mexe na trava; só o
 * lançamento da execução mexe, pelas mesmas regras de sempre.
 */
import type { Carimbo } from '../compra/tipos';
import { codigoB3 } from './derivativo';
import { ARROBAS_POR_CONTRATO } from './trava';
import { contratosAbertos, contratosDoLote, nomeFerramenta, nomesDeLote, normalizarLote, textoLotes, venceu, type Aviso, type Ferramenta, type Liquidacao, type Trava } from './plataforma';

export type SituacaoSolicitacao = 'pendente' | 'enviada' | 'lancada' | 'cancelada';
export const NOME_SITUACAO: Record<SituacaoSolicitacao, string> = { pendente: 'Para enviar', enviada: 'Com a mesa', lancada: 'Lançada', cancelada: 'Cancelada' };

export interface ExecucaoMesa {
  /** o mesmo id da liquidação ou rolagem gravada na trava */
  id: string;
  data: string;
  contratos: number;
  preco: number;
  novoValor?: number;
  novaTravaId?: string;
}

export interface SolicitacaoMesa extends Partial<Carimbo> {
  id: string;
  numero: number;
  tipo: Liquidacao['tipo'];
  situacao: SituacaoSolicitacao;
  travaId: string;
  /** só a parte deste lote, quando a trava é de vários */
  lote?: string;
  contratos: number;
  /** como a trava estava no pedido: o relatório não muda depois */
  mes: string;
  ferramenta: Ferramenta;
  contraparte: string;
  valorTravado: number;
  put?: number;
  call?: number;
  barreira?: number;
  fazenda?: string;
  /** todos os lotes da trava, para o relatório */
  lotes?: string;
  /** rolagem: o contrato em que a trava passa a vencer */
  novoMes?: string;
  novaFerramenta?: Ferramenta;
  novoBanco?: string;
  ordem: 'mercado' | 'limite';
  /** R$/@. Liquidação: preço máximo de recompra. Rolagem: menor diferença aceita (novo mês menos o atual) */
  limite?: number;
  executarEm: string;
  observacao?: string;
  enviadaEm?: string;
  enviadaPor?: string;
  motivo?: string;
  execucoes: ExecucaoMesa[];
}

export const NOME_PEDIDO = { liquidacao: 'Liquidação', rolagem: 'Rolagem' } as const;
export const contratosExecutados = (s: SolicitacaoMesa) => s.execucoes.reduce((n, e) => n + e.contratos, 0);
export const saldoDaMesa = (s: SolicitacaoMesa) => Math.max(0, s.contratos - contratosExecutados(s));
export const emAndamento = (s: SolicitacaoMesa) => s.situacao === 'pendente' || s.situacao === 'enviada';

/** contratos da trava já pedidos à mesa e ainda não lançados */
export const contratosPedidos = (travaId: string, todas: SolicitacaoMesa[], menos?: string) =>
  todas.reduce((n, s) => n + (s.travaId === travaId && s.id !== menos && emAndamento(s) ? saldoDaMesa(s) : 0), 0);

/** quantos contratos dá para pedir agora */
export function contratosAPedir(t: Trava, lote: string | undefined, todas: SolicitacaoMesa[], menos?: string): number {
  const livre = Math.floor(contratosAbertos(t) + 1e-6) - contratosPedidos(t.id, todas, menos);
  if (!lote) return Math.max(0, livre);
  const doLote = todas.reduce((n, s) => n + (s.travaId === t.id && s.id !== menos && emAndamento(s) && s.lote === normalizarLote(lote) ? saldoDaMesa(s) : 0), 0);
  return Math.max(0, Math.min(livre, Math.round(contratosDoLote(t, lote)) - doLote));
}

/** Por que esta trava não vira pedido; vazio = pode. */
export function impedeSolicitar(t: Trava, tipo: Liquidacao['tipo'], hoje: string): string | undefined {
  if (t.ferramenta === 'termo') return 'O termo é acertado com o frigorífico, não passa pela mesa.';
  if (venceu(t, hoje)) return 'A trava já venceu: lance direto o preço de liquidação.';
  if (tipo === 'rolagem' && t.acumulando) return 'O acumulador ainda está correndo. Role depois do último pregão.';
  if (contratosAbertos(t) < 1) return 'A trava não tem contrato em aberto.';
  return undefined;
}

export function validarSolicitacao(s: SolicitacaoMesa, t: Trava | undefined, todas: SolicitacaoMesa[], hoje: string): string[] {
  if (!t) return ['Escolha a trava.'];
  const impede = impedeSolicitar(t, s.tipo, hoje);
  if (impede) return [impede];
  const e: string[] = [];
  const livre = contratosAPedir(t, s.lote, todas, s.id);
  if (!(s.contratos > 0) || !Number.isInteger(s.contratos)) e.push('Informe quantos contratos.');
  else if (s.contratos > livre) e.push(livre ? `Só dá para pedir ${livre} contratos: o resto já foi encerrado ou já está em outra solicitação.` : 'Os contratos desta trava já estão em outra solicitação.');
  if (!s.executarEm) e.push('Informe o dia da execução.');
  else if (s.executarEm < hoje) e.push('O dia da execução já passou.');
  if (s.ordem === 'limite' && (s.limite == null || (s.tipo === 'liquidacao' && !(s.limite > 0)))) e.push(s.tipo === 'rolagem' ? 'Informe a diferença mínima.' : 'Informe o preço máximo.');
  if (s.tipo === 'rolagem') {
    if (!s.novoMes) e.push('Informe o novo vencimento.');
    else if (s.novoMes <= t.mesVencimento) e.push('O novo vencimento precisa ser depois do atual.');
    if (!s.novaFerramenta) e.push('Escolha a nova ferramenta.');
    if (!s.novoBanco?.trim()) e.push('Escolha o banco da nova trava.');
    if ((s.novaFerramenta === 'acumulador' || s.novaFerramenta === 'knockin') && !s.observacao?.trim()) e.push('Descreva a nova estrutura na observação: a mesa precisa dos níveis.');
  }
  return e;
}

/** O pedido já preenchido com o que está na trava. */
export function solicitacaoDaTrava(t: Trava, p: { id: string; tipo: Liquidacao['tipo']; lote?: string; novoMes?: string; hoje: string; todas: SolicitacaoMesa[] }): SolicitacaoMesa {
  const nomes = nomesDeLote(t.lote);
  const lote = p.lote && nomes.length > 1 && nomes.includes(normalizarLote(p.lote)) ? normalizarLote(p.lote) : undefined;
  return {
    id: p.id, numero: 0, situacao: 'pendente', execucoes: [], ordem: 'mercado', executarEm: p.hoje,
    tipo: p.tipo, travaId: t.id, ...(lote && { lote }), contratos: contratosAPedir(t, lote, p.todas), ...retratoDaTrava(t),
    ...(p.tipo === 'rolagem' && { novoMes: p.novoMes && p.novoMes > t.mesVencimento ? p.novoMes : undefined, novaFerramenta: novaDe(t.ferramenta), novoBanco: t.contraparte }),
  };
}
/** o que o acumulador já fixou segue como NDF; na fence, quem pede escolhe a nova estrutura */
const novaDe = (f: Ferramenta): Ferramenta | undefined => (f === 'knockin' ? undefined : f === 'acumulador' ? 'ndf' : f);
/** falta uma escolha: não dá para pedir junto com as outras */
export const pedeSozinha = (s: Pick<Sugestao, 'tipo' | 'trava' | 'novoMes'>) => s.tipo === 'rolagem' && (!novaDe(s.trava.ferramenta) || !s.novoMes);
const ehEstrutura = (f: Ferramenta) => f === 'acumulador' || f === 'knockin';
export const retratoDaTrava = (t: Trava) => ({
  mes: t.mesVencimento, ferramenta: t.ferramenta, contraparte: t.contraparte, valorTravado: t.valorTravado,
  ...(t.lote && { lotes: textoLotes(t) }), ...(t.fazenda && { fazenda: t.fazenda }), ...(t.ferramenta === 'knockin' && { put: t.valorTravado, call: t.call, barreira: t.barreira }),
});

export interface Perna { fase: 'sair' | 'entrar'; texto: string; lado?: 'Comprar' | 'Vender'; codigo: string; contratos: number }

const nivelBR = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * O que a mesa executa. A trava é uma venda: sair é comprar o mesmo contrato e
 * entrar é vender o novo. Na fence, sair é desmontar as opções.
 */
export function pernas(s: SolicitacaoMesa): Perna[] {
  const contratos = saldoDaMesa(s) || s.contratos;
  const sai = codigoB3(s.mes);
  const p: Perna[] = [];
  if (s.ferramenta === 'knockin')
    p.push({ fase: 'sair', codigo: sai, contratos, texto: s.call ? `Desmontar a fence em ${sai}: vender a put ${nivelBR(s.put ?? s.valorTravado)} e comprar a call ${nivelBR(s.call)}${s.barreira ? ` (KI ${nivelBR(s.barreira)})` : ''}` : `Desmontar a fence em ${sai} (put ${nivelBR(s.valorTravado)})` });
  else p.push({ fase: 'sair', lado: 'Comprar', codigo: sai, contratos, texto: `Comprar ${sai}` });
  if (s.tipo === 'rolagem' && s.novoMes) {
    const entra = codigoB3(s.novoMes);
    p.push(!s.novaFerramenta ? { fase: 'entrar', codigo: entra, contratos, texto: `entrar em ${entra} (falta escolher a ferramenta)` } : ehEstrutura(s.novaFerramenta)
      ? { fase: 'entrar', codigo: entra, contratos, texto: `Montar ${nomeFerramenta(s.novaFerramenta)} em ${entra} (ver observação)` }
      : { fase: 'entrar', lado: 'Vender', codigo: entra, contratos, texto: `Vender ${entra}` });
  }
  return p;
}
export const textoOrdem = (s: Pick<SolicitacaoMesa, 'ordem' | 'limite' | 'tipo'>) => (s.ordem === 'mercado' ? 'A mercado'
  : s.tipo === 'rolagem' ? `Diferença mínima de R$ ${nivelBR(s.limite ?? 0)}/@` : `Até R$ ${nivelBR(s.limite ?? 0)}/@`);

/** Totais por banco e operação, para a mesa conferir a boleta. */
export function resumoDaMesa(lista: SolicitacaoMesa[]) {
  const m = new Map<string, { banco: string; texto: string; contratos: number; arrobas: number }>();
  for (const s of lista) for (const p of pernas(s)) {
    const banco = (p.fase === 'entrar' ? s.novoBanco : s.contraparte)?.trim() || 'Sem banco';
    const k = banco.toLowerCase() + '|' + p.texto;
    const x = m.get(k) ?? { banco, texto: p.texto, contratos: 0, arrobas: 0 };
    x.contratos += p.contratos; x.arrobas += p.contratos * ARROBAS_POR_CONTRATO;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => a.banco.localeCompare(b.banco, 'pt-BR') || a.texto.localeCompare(b.texto, 'pt-BR'));
}

const br = (d: string) => d.split('-').reverse().join('/');
/** Mensagem para colar no e-mail ou no WhatsApp. */
export function textoParaMesa(lista: SolicitacaoMesa[], hoje: string): string {
  const linhas = [`Solicitação de operações à mesa, ${br(hoje)}`, ''];
  for (const s of lista) {
    const n = saldoDaMesa(s) || s.contratos;
    linhas.push(`Nº ${s.numero} · ${NOME_PEDIDO[s.tipo]} · ${s.lote ?? s.lotes ?? 'sem lote'} · ${s.contraparte}${s.novoBanco && s.novoBanco !== s.contraparte ? ` para ${s.novoBanco}` : ''}`,
      ...pernas(s).map((p) => `  ${p.texto}: ${n} ${n === 1 ? 'contrato' : 'contratos'} (${(n * ARROBAS_POR_CONTRATO).toLocaleString('pt-BR')} @)`),
      `  ${textoOrdem(s)}. Executar em ${br(s.executarEm)}.${s.observacao ? ` ${s.observacao}` : ''}`, '');
  }
  return [...linhas, 'Por favor, devolver com o nº, a data, os contratos e o preço de cada operação.'].join('\n');
}

export interface Sugestao { chave: string; aviso: Aviso; trava: Trava; tipo: Liquidacao['tipo']; lote: string; novoMes?: string; contratos: number; impede?: string }
/** O que a conferência manda liquidar ou rolar e ainda não foi pedido. Pela mesma regra dela. */
export function sugestoes(avisos: Aviso[], travas: Trava[], todas: SolicitacaoMesa[], hoje: string): Sugestao[] {
  return avisos.flatMap((a) => {
    const trava = a.pedido && travas.find((t) => t.id === a.pedido!.travaId);
    if (!a.pedido || !trava) return [];
    const { tipo, lote, novoMes } = a.pedido;
    const contratos = contratosAPedir(trava, lote, todas);
    const impede = impedeSolicitar(trava, tipo, hoje);
    if (!contratos && !impede) return [];
    return [{ chave: `${tipo}|${trava.id}|${lote}`, aviso: a, trava, tipo, lote, novoMes, contratos, impede }];
  });
}
/** o pedido em andamento que já cobre este aviso */
export const pedidoDoAviso = (a: Aviso, todas: SolicitacaoMesa[]) =>
  a.pedido && todas.find((s) => emAndamento(s) && s.travaId === a.pedido!.travaId && s.tipo === a.pedido!.tipo && (!s.lote || s.lote === normalizarLote(a.pedido!.lote)));
