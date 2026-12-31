/**
 * Solicitação à mesa: o pedido de liquidação ou rolagem que a mesa executa na B3
 * antes de alguém lançar o preço no sistema. O pedido não mexe na trava; só o
 * lançamento da execução mexe, pelas mesmas regras de sempre.
 */
import type { Carimbo } from '../compra/tipos';
import { acumular, codigoB3, ehAcumulador, fechamentoDe, validarDerivativo, type FechamentoB3 } from './derivativo';
import { ARROBAS_POR_CONTRATO, vencimentoTrava } from './trava';
import { contaLote, contratosAbertos, contratosDoLote, nomeFerramenta, nomesDeLote, normalizarLote, textoLotes, venceu, type Aviso, type Embarque, type Ferramenta, type Liquidacao, type Lote, type Trava } from './plataforma';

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

/** Os níveis da operação que entra no lugar da atual, na rolagem. */
export interface OperacaoNova {
  /** preço de fixação, put ou preço do termo; no NDF é o que a mesa conseguir */
  valor?: number;
  gatilho?: number;
  porDia?: number;
  inicio?: string;
  expiracao?: string;
  call?: number;
  barreira?: number;
  fechamento?: Trava['fechamento'];
  custoOpcao?: number;
}
export const NOME_VALOR: Record<Ferramenta, string> = { ndf: 'Novo valor travado (R$/@)', termo: 'Preço do termo (R$/@)', acumulador: 'Preço de fixação (R$/@)', knockin: 'Put comprada (R$/@)' };
/** só os campos que a ferramenta usa: trocar de ferramenta não leva nível da outra */
export const niveisDaNova = (f: Ferramenta, n: OperacaoNova = {}): Partial<Trava> => {
  const { gatilho, porDia, inicio, expiracao, call, barreira, fechamento, custoOpcao } = n;
  const usa = f === 'acumulador' ? { gatilho, porDia, inicio, expiracao, fechamento, custoOpcao } : f === 'knockin' ? { call, barreira, expiracao, fechamento, custoOpcao } : {};
  return Object.fromEntries(Object.entries(usa).filter(([, v]) => v != null));
};

/** Quanto o acumulador contratou, já fixou e deve fixar até o último pregão. É da trava inteira. */
export interface RetratoAcumulador { contratado: number; fixado: number; previsto?: number; ate?: string; correndo: boolean }
export function retratoDoAcumulador(t: Trava, fechamentos: FechamentoB3[], hoje: string): RetratoAcumulador | undefined {
  if (!ehAcumulador(t)) return undefined;
  const a = acumular(t, fechamentos, hoje);
  return { contratado: t.contratos, fixado: a.contratos, previsto: a.previsao?.contratos, ate: a.previsao?.data, correndo: a.correndo };
}
const umaCasa = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const textoAcumulador = (a: RetratoAcumulador) => `contratado ${umaCasa(a.contratado)}, fixado ${umaCasa(a.fixado)}${a.ate ? ` até ${br(a.ate)}` : ''}${a.previsto != null ? `, previsto ${umaCasa(a.previsto)}` : ''}`;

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
  nova?: OperacaoNova;
  /** como estava o acumulador no pedido */
  acumulador?: RetratoAcumulador;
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
  if (s.ordem === 'limite' && (s.limite == null || (!porDiferenca(s) && !(s.limite > 0)))) e.push(porDiferenca(s) ? 'Informe a diferença mínima.' : 'Informe o preço máximo.');
  if (s.tipo === 'rolagem') {
    if (!s.novoMes) e.push('Informe o novo vencimento.');
    else if (s.novoMes <= t.mesVencimento) e.push('O novo vencimento precisa ser depois do atual.');
    if (!s.novaFerramenta) e.push('Escolha a nova operação.');
    // no termo, o frigorífico pode ser definido depois
    if (s.novaFerramenta !== 'termo' && !s.novoBanco?.trim()) e.push('Escolha o banco da nova operação.');
    if (s.novaFerramenta && ehEstrutura(s.novaFerramenta)) {
      if (!(s.nova?.valor! > 0)) e.push(s.novaFerramenta === 'acumulador' ? 'Informe o preço de fixação.' : 'Informe a put.');
      else if (s.novoMes) e.push(...validarDerivativo({ id: '', liquidacoes: [], contraparte: '', data: s.executarEm, mesVencimento: s.novoMes, ferramenta: s.novaFerramenta, contratos: s.contratos, valorTravado: s.nova!.valor!, ...niveisDaNova(s.novaFerramenta, s.nova) }));
    }
  }
  return e;
}

/** O pedido já preenchido com o que está na trava. */
export function solicitacaoDaTrava(t: Trava, p: { id: string; tipo: Liquidacao['tipo']; lote?: string; novoMes?: string; novaFerramenta?: Ferramenta; hoje: string; todas: SolicitacaoMesa[] }): SolicitacaoMesa {
  const nomes = nomesDeLote(t.lote);
  const lote = p.lote && nomes.length > 1 && nomes.includes(normalizarLote(p.lote)) ? normalizarLote(p.lote) : undefined;
  return {
    id: p.id, numero: 0, situacao: 'pendente', execucoes: [], ordem: 'mercado', executarEm: p.hoje,
    tipo: p.tipo, travaId: t.id, ...(lote && { lote }), contratos: contratosAPedir(t, lote, p.todas), ...retratoDaTrava(t),
    ...(p.tipo === 'rolagem' && { novoMes: p.novoMes && p.novoMes > t.mesVencimento ? p.novoMes : undefined, novaFerramenta: p.novaFerramenta ?? novaDe(t.ferramenta), novoBanco: p.novaFerramenta === 'termo' ? undefined : t.contraparte }),
  };
}
/** a rolagem é uma operação nova: do acumulador e da fence, quem pede escolhe para onde vai */
export const novaDe = (f: Ferramenta): Ferramenta | undefined => (ehEstrutura(f) ? undefined : f);
/** falta uma escolha: não dá para pedir junto com as outras */
export const pedeSozinha = (s: Pick<Sugestao, 'tipo' | 'trava' | 'novoMes'>, nova?: Ferramenta) => s.tipo === 'rolagem' && (!(nova ?? novaDe(s.trava.ferramenta)) || !s.novoMes);
function ehEstrutura(f: Ferramenta) { return f === 'acumulador' || f === 'knockin'; }
/** sair e entrar juntos na B3: a ordem é pela diferença dos dois preços. No termo só há a saída. */
export const porDiferenca = (s: Pick<SolicitacaoMesa, 'tipo' | 'novaFerramenta'>) => s.tipo === 'rolagem' && s.novaFerramenta !== 'termo';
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
  // o termo é fechado com o frigorífico: a mesa só faz a saída
  if (porDiferenca(s) && s.novoMes) {
    const entra = codigoB3(s.novoMes);
    p.push(!s.novaFerramenta ? { fase: 'entrar', codigo: entra, contratos, texto: `entrar em ${entra} (falta escolher a operação)` } : ehEstrutura(s.novaFerramenta)
      ? { fase: 'entrar', codigo: entra, contratos, texto: `Montar ${nomeFerramenta(s.novaFerramenta)} em ${entra}${textoNiveis(s)}` }
      : { fase: 'entrar', lado: 'Vender', codigo: entra, contratos, texto: `Vender ${entra}` });
  }
  return p;
}
function textoNiveis({ nova: n, novaFerramenta: f }: SolicitacaoMesa): string {
  if (!n?.valor) return ' (ver observação)';
  const x = f === 'acumulador' ? [`fixação ${nivelBR(n.valor)}`, n.gatilho && `gatilho ${nivelBR(n.gatilho)}`, n.inicio && `de ${br(n.inicio)}`]
    : [`put ${nivelBR(n.valor)}`, n.call && `call ${nivelBR(n.call)}`, n.barreira && `KI ${nivelBR(n.barreira)}`];
  return `: ${[...x, n.expiracao && `até ${br(n.expiracao)}`].filter(Boolean).join(', ')}`;
}
/** Tudo o que o pedido faz, com o que fica fora da mesa. */
export const oQueFazer = (s: SolicitacaoMesa): string[] => [...pernas(s).map((p) => p.texto),
  ...(s.tipo === 'rolagem' && s.novaFerramenta === 'termo' && s.novoMes ? [`fechar termo para ${s.novoMes.split('-').reverse().join('/')}${s.novoBanco ? ` com ${s.novoBanco}` : ''}${s.nova?.valor ? ` a ${nivelBR(s.nova.valor)}` : ''} (fora da mesa)`] : [])];
export const textoOrdem = (s: Pick<SolicitacaoMesa, 'ordem' | 'limite' | 'tipo' | 'novaFerramenta'>) => (s.ordem === 'mercado' ? 'A mercado'
  : porDiferenca(s) ? `Diferença mínima de R$ ${nivelBR(s.limite ?? 0)}/@` : `Até R$ ${nivelBR(s.limite ?? 0)}/@`);

/** O preço da operação que entra. Sem valor definido, diz como ele sai: na ordem da mesa ou ainda a combinar. */
export const valorDaNova = (s: Pick<SolicitacaoMesa, 'nova' | 'tipo' | 'novaFerramenta' | 'ordem'>) => (s.nova?.valor ? `R$ ${nivelBR(s.nova.valor)}` : s.novaFerramenta !== 'ndf' ? 'A definir' : s.ordem === 'mercado' ? 'A mercado' : 'Pela diferença');

/** Último preço da B3 no mês da trava e o ajuste se ela saísse por ele. A fence depende da barreira e o termo não tem ajuste. */
export function saindoHoje(t: Trava, contratos: number, fechamentos: FechamentoB3[]): { data: string; preco: number; ajuste?: number } | undefined {
  const codigo = codigoB3(t.mesVencimento);
  for (let i = fechamentos.length - 1; i >= 0; i--) {
    const c = fechamentos[i].contratos[codigo], preco = c && fechamentoDe(t, c);
    if (preco) return { data: fechamentos[i].id, preco, ...(t.ferramenta !== 'knockin' && t.ferramenta !== 'termo' && { ajuste: (t.valorTravado - preco) * contratos * ARROBAS_POR_CONTRATO }) };
  }
  return undefined;
}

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
    linhas.push(`Nº ${s.numero} · ${NOME_PEDIDO[s.tipo]} · ${s.lote ?? s.lotes ?? 'sem lote'} · ${s.contraparte}${porDiferenca(s) && s.novoBanco && s.novoBanco !== s.contraparte ? ` para ${s.novoBanco}` : ''}`,
      ...pernas(s).map((p) => `  ${p.texto}: ${n} ${n === 1 ? 'contrato' : 'contratos'} (${(n * ARROBAS_POR_CONTRATO).toLocaleString('pt-BR')} @)`),
      ...oQueFazer(s).slice(pernas(s).length).map((x) => `  Depois, ${x}.`),
      ...(s.acumulador ? [`  Acumulador: ${textoAcumulador(s.acumulador)}.`] : []),
      `  ${textoOrdem(s)}. Executar em ${br(s.executarEm)}.${s.observacao ? ` ${s.observacao}` : ''}`, '');
  }
  return [...linhas, 'Por favor, devolver com o nº, a data, os contratos e o preço de cada operação.'].join('\n');
}

export const acharLote = (nomes: string[], lotes: Lote[]) => lotes.filter((l) => nomes.includes(normalizarLote(l.nome)));
/** O embarque de cada lote da linha: o feito ou o programado, com o frigorífico. */
export interface EmbarqueDaLinha { /** sem ele, o lote só existe no histórico de embarques */ loteId?: string; nome: string; data: string; feito: boolean; frigorificos: string[] }
export type EmbarqueFeito = Pick<Embarque, 'lote' | 'data' | 'frigorifico'>;
export const embarquesDaLinha = (s: Pick<Sugestao, 'trava' | 'lote'>, lotes: Lote[], feitos: EmbarqueFeito[] = []): EmbarqueDaLinha[] => {
  const nomes = s.lote ? [normalizarLote(s.lote)] : nomesDeLote(s.trava.lote);
  return nomes.flatMap((nome): EmbarqueDaLinha[] => {
    const l = lotes.find((x) => normalizarLote(x.nome) === nome);
    const foi = feitos.filter((e) => normalizarLote(e.lote) === nome).sort((a, b) => a.data.localeCompare(b.data));
    // o plano diz a cidade da planta; o histórico, nem sempre
    const frigorificos = l?.frigorifico ? [l.frigorifico] : [...new Set(foi.flatMap((e) => e.frigorifico ?? []))];
    if (l) return [{ loteId: l.id, nome: l.nome, data: l.embarcadoEm ?? contaLote(l).dataEmbarque, feito: !!l.embarcadoEm, frigorificos }];
    return foi.length ? [{ nome, data: foi.at(-1)!.data, feito: true, frigorificos }] : [];
  }).sort((a, b) => a.data.localeCompare(b.data));
};
/** Meses em que o gado da linha é abatido; na rolagem, para onde a trava vai. */
export const mesesDoAbate = (s: Pick<Sugestao, 'trava' | 'lote' | 'novoMes'>, lotes: Lote[], feitos?: EmbarqueFeito[]): string[] =>
  (s.novoMes ? [s.novoMes] : [...new Set(embarquesDaLinha(s, lotes, feitos).map((e) => e.data.slice(0, 7)))]);
export interface Sugestao { chave: string; rota: string; trava: Trava; tipo: Liquidacao['tipo']; lote?: string; novoMes?: string; contratos: number; impede?: string; /** a conferência não sabe se liquida ou rola: o motivo de estar na lista */ decidir?: string }
/**
 * O que ainda falta pedir à mesa. Primeiro, o que a conferência manda liquidar
 * ou rolar. Depois, a trava aberta que ela não alcança e não pode ficar
 * escondida: a que vence até o fim deste mês e todo acumulador ou fence.
 */
export function sugestoes(avisos: Aviso[], travas: Trava[], todas: SolicitacaoMesa[], hoje: string, lotes: Lote[] = [], feitos: EmbarqueFeito[] = []): Sugestao[] {
  const daConferencia = avisos.flatMap((a): Sugestao[] => {
    const trava = a.pedido && travas.find((t) => t.id === a.pedido!.travaId);
    if (!a.pedido || !trava) return [];
    const { tipo, lote, novoMes } = a.pedido;
    return [{ chave: `${tipo}|${trava.id}|${lote}`, rota: a.rota, trava, tipo, lote, novoMes, contratos: contratosAPedir(trava, lote, todas), impede: impedeSolicitar(trava, tipo, hoje) }];
  });
  const alcancadas = new Set(daConferencia.map((s) => s.trava.id + '|' + normalizarLote(s.lote!)));
  const resto = travas.flatMap((t): Sugestao[] => {
    if (t.ferramenta === 'termo' || !(contratosAbertos(t) > 0 || t.acumulando) || !(ehEstrutura(t.ferramenta) || t.mesVencimento <= hoje.slice(0, 7))) return [];
    const nomes = nomesDeLote(t.lote), faltam = nomes.filter((n) => !alcancadas.has(t.id + '|' + n));
    if (nomes.length && !faltam.length) return [];
    // nenhum lote alcançado: a trava vai inteira numa linha só
    return (faltam.length === nomes.length ? [undefined] : faltam).map((lote) => ({
      chave: `decidir|${t.id}|${lote ?? ''}`, rota: `/travas/${t.id}`, trava: t, tipo: 'liquidacao', lote, contratos: contratosAPedir(t, lote, todas),
      impede: impedeSolicitar(t, 'liquidacao', hoje), decidir: porQueDecidir(t, lote, lotes, feitos, hoje),
    }));
  });
  return [...daConferencia, ...resto].filter((s) => s.contratos || s.impede).sort((a, b) => a.trava.mesVencimento.localeCompare(b.trava.mesVencimento));
}
/** Dá para rolar agora: tem contrato livre (nem liquidado, nem rolado, nem já pedido) e gado que ainda vai embarcar. */
export const dispoeParaRolar = (s: Sugestao) => s.tipo === 'rolagem' && s.contratos > 0 && !s.impede && !s.decidir;
function porQueDecidir(t: Trava, lote: string | undefined, lotes: Lote[], feitos: EmbarqueFeito[], hoje: string): string {
  const quando = `Vence em ${br(vencimentoTrava(t.mesVencimento))}`;
  const nomes = lote ? [lote] : nomesDeLote(t.lote);
  if (!nomes.length) return `${quando} e está sem lote.`;
  const es = embarquesDaLinha({ trava: t, lote }, lotes, feitos);
  const fora = nomes.filter((n) => !es.some((e) => normalizarLote(e.nome) === n));
  const passou = es.filter((e) => e.feito || e.data < hoje).map((e) => `${e.nome} ${e.feito ? 'embarcou' : 'tinha embarque'} em ${br(e.data)}`);
  if (!passou.length && !fora.length) return `${quando}, sem rolagem prevista pelo embarque.`;
  return [quando, passou.join(', '), fora.length ? `${fora.join(', ')}: lote fora da plataforma` : ''].filter(Boolean).join('. ') + '.';
}
/** o pedido em andamento que já cobre este aviso */
export const pedidoDoAviso = (a: Aviso, todas: SolicitacaoMesa[]) =>
  a.pedido && todas.find((s) => emAndamento(s) && s.travaId === a.pedido!.travaId && s.tipo === a.pedido!.tipo && (!s.lote || s.lote === normalizarLote(a.pedido!.lote)));
