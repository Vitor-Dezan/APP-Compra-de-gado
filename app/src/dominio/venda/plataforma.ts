/**
 * Plataforma de venda: compras a travar, travas, lotes finalidade e caixa.
 * As compras finalizadas no app de compra entram sozinhas: são calculadas na
 * hora a partir dos registros de lá, e aqui fica gravado só o que foi alterado.
 */
import type { DietaDoLote } from './dieta';
import { BASE_PADRAO, type BasePremissas, type ResultadoCalculo } from '../precificacao/motor';
import { CATEGORIAS_GTA, RACAS } from '../compra/cadastros-padrao';
import { dataLocal, diasEntre, somarDias } from '../compra/datas';
import { totaisDesembarque } from '../compra/gta';
import { APARTE_PADRAO, estimarAparte } from '../compra/aparte';
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import type { AnimalPesado, Carimbo, Cotacao, Desembarque, GTA, Negociacao, Oportunidade, ParametrosAparte } from '../compra/tipos';
import { precoB3DaLinha, visaoOportunidade } from '../compra/visao-oportunidade';
import { avisosDoDia, diaSemana, type AvisoEmbarque } from './dia-embarque';
import { somarPrazo, type Prazo } from '../calendario';
import { ajusteFence, ehAcumulador, ehFenceKI, fimDaTrava, pregoesSemFechamento, type FechamentoB3 } from './derivativo';
import { ARROBAS_POR_CONTRATO, conferirMes, contratosPendentes, DIAS_ATE_LANCAR, DIAS_RECEBIMENTO, necessidadeTrava, noventena, projetarLote, resultadoNDF, valorFinalArroba, vencimentoTrava } from './trava';

export type Ferramenta = 'ndf' | 'termo' | 'acumulador' | 'knockin';
export const FERRAMENTAS: { id: Ferramenta; nome: string; cor: string }[] = [
  { id: 'ndf', nome: 'NDF', cor: '#168eff' },
  { id: 'termo', nome: 'Termo', cor: '#c87b00' },
  { id: 'acumulador', nome: 'Acumulador', cor: '#8b47d7' },
  { id: 'knockin', nome: 'Fence com KI', cor: '#df1278' },
];
export const nomeFerramenta = (f?: Ferramenta) => FERRAMENTAS.find((x) => x.id === f)?.nome ?? '—';
/** percentual usado nas compras de novembro e dezembro de 2026 */
export const PERCENTUAL_PADRAO = 0.8;
export const FAZENDAS_VENDA = ['Verde', 'Serrinha', 'JB', 'Guiratinga', 'Aurora'];

/* ---------------------------------------------------------------- registros */

/** O que a calculadora usou na compra, por cabeça: base do planejamento do lote finalidade. */
export interface Premissas {
  /** peso na chegada, já sem a quebra de viagem */
  pesoChegadaKg: number;
  /** peso de entrada na engorda */
  pesoEngordaKg: number;
  gmdRecria: number;
  gmdEngorda: number;
  diasRecria: number;
  diasEngorda: number;
  rc: number;
  custoDiaRecria: number;
  custoDiaEngorda: number;
}

/** Uma compra a travar (aba "Compras de Gado"). */
export interface Posicao extends Partial<Carimbo> {
  id: string;
  origem: 'compra' | 'manual' | 'planilha';
  oportunidadeId?: string;
  pedido?: string;
  fornecedor?: string;
  fazenda: string;
  /** data lançada: 7 dias após a compra */
  dataLancada: string;
  sexo: string;
  raca: string;
  cabecas: number;
  arrobaMedia?: number;
  /** @ por cabeça no abate */
  arrobasAbate: number;
  /** dias até a venda, contados da data lançada */
  dias: number;
  /** R$/@ pago na compra */
  valorCompra?: number;
  /** R$/@ de venda usado no cálculo da compra */
  precoPrevisto?: number;
  /** menor R$/@ de venda sem prejuízo, com juros, frete e imposto */
  equilibrio?: number;
  percentual: number;
  /** contratos a executar digitados (vazio = percentual × calculados) */
  paraExecutar?: number;
  /** contratos já executados que vieram da planilha, sem trava ligada */
  executadosPlanilha?: number;
  /** lote(s) finalidade, ex.: "ROO-277 / ROO-278" */
  lote?: string;
  ferramenta?: Ferramenta;
  /** nível planejado, R$/@ */
  nivel?: number;
  observacao?: string;
  /** veio castrado na compra */
  castrado?: boolean;
  /** nº deste aparte e total de apartes da compra (vazio = compra sem aparte) */
  aparte?: number;
  apartes?: number;
  /** parte de uma compra que já estava aqui, separada para vender em outro mês */
  separadaDe?: string;
  /** liga os apartes de uma compra lançada aqui na mão */
  grupo?: string;
  /** compra do app: cabeças da pesagem e da negociação, e mortos + faltantes na chegada */
  compradas?: number;
  perdas?: number;
  premissas?: Premissas;
  /** só no registro de escolha: em quantos apartes vender a compra do app */
  apartesEscolhidos?: number;
}

/** O que fica gravado: tudo, ou só as mudanças quando a compra veio do app. */
export type PosicaoGravada = Partial<Posicao> & Pick<Posicao, 'id' | 'origem'>;

export interface Liquidacao {
  id: string;
  data: string;
  contratos: number;
  /** preço de liquidação, R$/@ */
  preco?: number;
  tipo: 'liquidacao' | 'rolagem';
  /** rolagem só de um dos lotes da trava: ele sai desta e segue na nova */
  loteRolado?: string;
  /** trava dividida: lote que foi encerrado neste lançamento */
  lote?: string;
}

/** Uma trava negociada (aba "BOI FIXADO"). */
export interface Trava extends Partial<Carimbo> {
  id: string;
  data: string;
  /** aaaa-mm */
  mesVencimento: string;
  ferramenta: Ferramenta;
  contraparte: string;
  contratos: number;
  valorTravado: number;
  /** frações do valor travado */
  base?: number;
  angus?: number;
  /** soma das bonificações em R$/@ (EU, Hilton, couro e outras) */
  bonificacoes?: number;
  custoOpcao?: number;
  descricao?: string;
  /** fence com KI: alguém marcou que o mercado tocou a barreira */
  tocouBarreira?: boolean;
  /** acumulador: primeiro pregão (vazio = data da negociação) */
  inicio?: string;
  /** último pregão (vazio = último dia do mês) */
  expiracao?: string;
  /** acumulador: fechamento no gatilho ou abaixo não fixa nada no dia */
  gatilho?: number;
  /** acumulador: contratos por pregão, só se o termo do banco disser outra porção (vazio = `contratos` ÷ pregões) */
  porDia?: number;
  /** fence: a put comprada é o `valorTravado` */
  call?: number;
  barreira?: number;
  /** preço do dia que vale na conta (vazio = ajuste) */
  fechamento?: 'ajuste' | 'ultimo';
  /** calculados com os fechamentos da B3, não ficam gravados */
  acumulado?: number;
  acumulando?: boolean;
  tocouEm?: string;
  posicaoId?: string;
  pedido?: string;
  /** um ou mais lotes finalidade, separados por " / " */
  lote?: string;
  /** contratos de cada lote, quando há mais de um */
  porLote?: Record<string, number>;
  fazenda?: string;
  sexoRaca?: string;
  numeroContrato?: string;
  assinado?: boolean;
  cabecas?: number;
  arrobasEntregues?: number;
  cabecasEntregues?: number;
  liquidacoes: Liquidacao[];
  /** trava que foi rolada para esta */
  rolagemDe?: string;
  observacao?: string;
}

export interface Pesagem { data: string; pesoKg: number; animais: number }

/** O que o frigorífico pagou, somando os animais do embarque que já têm valor no Multbovinos. */
export interface Acerto {
  animais: number;
  liquido: number;
  bruto: number;
  desconto: number;
  bonificacao: number;
  arrobas: number;
  carcacaKg: number;
  /** peso vivo dos mesmos animais, para o rendimento */
  pesoVivoKg: number;
  documento?: string;
}

/** Animais de um lote vendidos no mesmo dia, pelo Multbovinos. */
export interface Embarque extends Partial<Carimbo> {
  id: string;
  lote: string;
  data: string;
  sexo: string;
  raca: string;
  propriedade?: string;
  cabecas: number;
  pesoKg?: number;
  frigorifico?: string;
  /** recepção */
  pesoInicialKg?: number;
  dataInicial?: string;
  /** pesagem antes do embarque: a entrada na engorda */
  pesoEngordaKg?: number;
  dataEngorda?: string;
  /** dias da recepção ao embarque */
  dias?: number;
  gpd?: number;
  gpdEngorda?: number;
  /** vazio enquanto o frigorífico não acertou */
  acerto?: Acerto;
}

/** Retrato do lote no Multbovinos, trazido pelo Gerador de Relatórios. */
export interface RetratoMultbovinos {
  em: string;
  cabecas: number;
  local?: string;
  dataEntrada?: string;
  pesoInicialKg?: number;
  ultimoPesoKg?: number;
  dataUltimoPeso?: string;
  /** recepção, segunda e última pesagem, do jeito que a maioria do lote passou */
  pesagens?: Pesagem[];
  /** todos os dias em que o lote foi pesado, fora os de poucos animais */
  todasPesagens?: Pesagem[];
  /** só quando o relatório vem do banco */
  dieta?: DietaDoLote;
  /** ganho de peso diário, da recepção à última pesagem */
  gpd?: number;
  /** certificação no SISBOV do lote: é ela que segura a noventena */
  dataSisbov?: string;
  /** poucos animais certificados depois do lote: liberam mais tarde e não seguram os outros */
  sisbovDepois?: { animais: number; data: string };
  semSisbov: number;
  fornecedores: string[];
}

/** Um lote finalidade (aba "Planejamento e execução"). */
export interface Lote extends Partial<Carimbo> {
  id: string;
  /** compra ou aparte de onde o lote nasceu */
  posicaoId?: string;
  nome: string;
  fazenda: string;
  sexo: string;
  raca: string;
  cabecas: number;
  mortes?: number;
  enfermos?: number;
  recria?: { pasto?: string; data: string; pesoKg: number; gmd: number; dias: number };
  baia?: string;
  /** realizado (ou previsto, sem recria) da entrada na engorda */
  engordaData?: string;
  engordaPesoKg?: number;
  /** alguém confirmou que o lote está na terminação, com a data e o peso acima */
  terminacaoConfirmada?: boolean;
  engordaGmd: number;
  engordaDias: number;
  rc: number;
  /** nome do frigorífico; os antigos da planilha ainda não têm nº BP */
  frigorifico?: string;
  frigorificoBP?: string;
  /** data combinada com o frigorífico: passa a valer no lugar da projetada */
  embarqueNegociado?: string;

  precoVenda?: number;
  dataSisbov?: string;
  custoDiaRecria?: number;
  custoDiaEngorda?: number;
  valorCompraCab?: number;
  /** embarque realizado: só o Multbovinos informa, ninguém digita */
  embarcadoEm?: string;
  /** o que o Multbovinos registrou na venda deste lote */
  embarques?: Embarque[];
  /** macho castrado (vazio = ninguém informou): o Multbovinos não tem, e muda a conta do Angus */
  castrado?: boolean;
  /** cabeças que estavam no plano quando o lote embarcou */
  cabecasPlano?: number;
  ov?: string;
  recebimentoEm?: string;
  /** acerto do frigorífico (valor líquido, R$): vem do Multbovinos, depois que todos os animais têm valor */
  acerto?: number;
  /** marcação antiga, fora da tela: só evita cobrar o que já foi pago */
  recebido?: boolean;
  /** prazo do frigorífico, tirado dos avisos: não fica gravado no lote */
  prazo?: Prazo;
  multbovinos?: RetratoMultbovinos;
  observacao?: string;
}

/* ---------------------------------------------------------------- compras do app */

export interface CompraDoApp {
  op: Oportunidade;
  neg?: Negociacao;
  animais: AnimalPesado[];
  gtas: GTA[];
  desembarques: Desembarque[];
  cotacao?: Cotacao;
  fornecedor: string;
  /** aparte escolhido na plataforma de venda; vazio = o da negociação */
  aparte?: ParametrosAparte;
}

const media = (v: { x?: number | null; q: number }[]) => {
  const c = v.filter((i) => i.x != null && Number.isFinite(i.x) && i.q > 0);
  const q = c.reduce((s, i) => s + i.q, 0);
  return q ? c.reduce((s, i) => s + i.x! * i.q, 0) / q : undefined;
};

/** Arroba de venda que zera o lucro, com o que foi pago de verdade. */
export function equilibrioDaCompra(r: ResultadoCalculo, valorArroba: number, B: BasePremissas = BASE_PADRAO): number | undefined {
  if (!(valorArroba > 0) || !(r.arrobaAbate > 0)) return undefined;
  const compra = valorArroba * r.arroba;
  const juros = compra * ((1 + r.jurosMes) ** (r.dias / (B.geral.diasMes || 30.4)) - 1);
  return (compra + (r.comissao + r.fretePorArroba) * r.arroba + r.custoProducao + juros) / (r.arrobaAbate * (1 - r.impostoPct));
}

export function premissasDe(rs: { r?: ResultadoCalculo | null; q: number }[]): Premissas | undefined {
  const m = (f: (r: ResultadoCalculo) => number) => media(rs.map(({ r, q }) => ({ x: r ? f(r) : null, q })));
  const dias = m((r) => r.diasEngorda);
  if (!dias) return undefined;
  const recria = Math.round(m((r) => r.diasRecria) ?? 0);
  const chegadaKg = m((r) => r.pesoChegada)!;
  const engordaKg = m((r) => r.pesoEngorda)!;
  return {
    pesoChegadaKg: chegadaKg, pesoEngordaKg: engordaKg, gmdRecria: m((r) => r.gmdR)!, gmdEngorda: m((r) => r.gmdE)!, diasRecria: recria, diasEngorda: Math.round(dias), rc: m((r) => r.rc)!,
    custoDiaRecria: recria ? m((r) => r.custoRecria)! / recria : 0,
    // o que não é da recria (sanidade, manejo, indiretos) entra na engorda, para o equilíbrio do lote contar tudo
    custoDiaEngorda: m((r) => r.custoProducao - r.custoRecria)! / dias,
  };
}

/**
 * Plano do lote finalidade com o que foi usado para calcular a compra: GMD e
 * dias de recria e de engorda, rendimento e custos.
 */
export function loteDaPosicao(p: Posicao): Partial<Lote> {
  const x = p.premissas;
  const base: Partial<Lote> = { nome: nomesDeLote(p.lote)[0] ?? '', posicaoId: p.id, fazenda: p.fazenda, sexo: p.sexo === 'Fêmea' ? 'Fêmea' : 'Macho', raca: p.raca, cabecas: p.cabecas, ...(p.castrado && { castrado: true }) };
  if (!x) return base;
  const engorda = { engordaGmd: arred(x.gmdEngorda, 3), engordaDias: x.diasEngorda, rc: arred(x.rc, 4), custoDiaEngorda: arred(x.custoDiaEngorda, 2), ...(p.valorCompra && p.arrobaMedia && { valorCompraCab: arred(p.valorCompra * p.arrobaMedia, 2) }) };
  return x.diasRecria > 0
    ? { ...base, ...engorda, recria: { data: p.dataLancada, pesoKg: arred(x.pesoChegadaKg, 1), gmd: arred(x.gmdRecria, 3), dias: x.diasRecria }, custoDiaRecria: arred(x.custoDiaRecria, 2) }
    : { ...base, ...engorda, engordaData: p.dataLancada, engordaPesoKg: arred(x.pesoChegadaKg, 1) };
}
const arred = (n: number, casas: number) => Math.round(n * 10 ** casas) / 10 ** casas;

/**
 * Põe no plano os números do lote no Multbovinos. O peso de lá já vem com a
 * quebra de viagem: entra como está, sem descontar de novo. Mudou o peso de
 * entrada, os dias de recria se ajustam para chegar ao mesmo peso de engorda.
 */
export function comMultbovinos(l: Partial<Lote>, m: LoteMultbovinos, fazenda?: string): Partial<Lote> {
  const t = m.retrato;
  const saida: Partial<Lote> = {
    ...l, nome: m.nome, fazenda: fazenda ?? l.fazenda, sexo: m.sexo || l.sexo, raca: m.raca || l.raca, cabecas: t.cabecas, multbovinos: t,
    dataSisbov: sisbovDoLote(t) ?? l.dataSisbov,
  };
  if (l.recria) {
    const { data, pesoKg, gmd, dias, pasto } = l.recria;
    const peso = t.pesoInicialKg ? arred(t.pesoInicialKg, 1) : pesoKg;
    saida.recria = { data: t.dataEntrada ?? data, pesoKg: peso, gmd, dias: gmd > 0 && pesoKg > 0 ? Math.max(0, Math.round((pesoKg + gmd * dias - peso) / gmd)) : dias, pasto: t.local ?? pasto };
  } else {
    saida.baia = t.local ?? l.baia;
    saida.engordaData = t.dataUltimoPeso ?? t.dataEntrada ?? l.engordaData;
    saida.engordaPesoKg = (t.ultimoPesoKg ?? t.pesoInicialKg) ? arred((t.ultimoPesoKg ?? t.pesoInicialKg)!, 1) : l.engordaPesoKg;
  }
  return saida;
}

/** Reparte `total` cabeças na proporção de cada aparte, sem perder nenhuma no arredondamento. */
export function repartir(partes: number[], total: number): number[] {
  const soma = partes.reduce((s, x) => s + x, 0);
  if (!soma) return partes.map(() => 0);
  const exato = partes.map((x) => (x * total) / soma);
  const saida = exato.map(Math.floor);
  const falta = total - saida.reduce((s, x) => s + x, 0);
  exato.map((x, k) => [x - saida[k], k]).sort((a, b) => b[0] - a[0]).slice(0, falta).forEach(([, k]) => saida[k]++);
  return saida;
}

/** Registro que guarda em quantos apartes vender uma compra que veio do app. */
export const idEscolhaAparte = (oportunidadeId: string) => `op-${oportunidadeId}-apartes`;
export function comApartes(compras: CompraDoApp[], gravadas: PosicaoGravada[]): CompraDoApp[] {
  const porId = new Map(gravadas.map((g) => [g.id, g.apartesEscolhidos]));
  return compras.map((c) => {
    const n = porId.get(idEscolhaAparte(c.op.id));
    return n ? { ...c, aparte: { ...(c.neg?.aparte ?? APARTE_PADRAO), quantidadeLotes: n } } : c;
  });
}

/**
 * Compra finalizada → uma posição a travar por sexo e raça ou, com o aparte
 * escolhido, uma por aparte, cada uma no mês em que aquele lote fica pronto.
 */
export function posicoesDaCompra(c: CompraDoApp, B: BasePremissas = BASE_PADRAO): Posicao[] {
  const { op } = c;
  // sem o preço da B3 na oportunidade ainda dá para estimar dias e @ de abate
  const semB3 = !(op.precoB3 && op.precoB3 > 0);
  const v = visaoOportunidade(semB3 ? { ...op, precoB3: c.cotacao?.precoB3 || 1 } : op, c.animais, B);
  // vale a pesagem e a negociação; o desembarque só tira os mortos e faltantes
  const perdas = new Map(totaisDesembarque(c.gtas, c.desembarques).map((t) => [t.categoriaGTA, t.mortos + t.faltantes]));
  const compradas = new Map<string, number>();
  for (const i of op.itens) compradas.set(i.categoriaGTA, (compradas.get(i.categoriaGTA) ?? 0) + i.quantidade);

  const entrada = c.neg?.dataEmbarque
    ? somarDias(c.neg.dataEmbarque, DIAS_ATE_LANCAR)
    : c.desembarques.length ? dataLocal(c.desembarques.map((d) => d.criadoEm).sort()[0]) : somarDias(dataLocal(op.finalizadaEm ?? op.criadoEm), DIAS_ATE_LANCAR);

  const grupos = new Map<string, { sexo: string; raca: string; ks: number[] }>();
  op.itens.forEach((i, k) => {
    const sexo = CATEGORIAS_GTA.find((x) => x.codigo === i.categoriaGTA)?.sexo === 'F' ? 'Fêmea' : 'Macho';
    const raca = RACAS.find((x) => x.codigo === i.raca)?.descricao ?? i.raca;
    const chave = `${sexo}-${i.raca}`;
    const g = grupos.get(chave) ?? { sexo, raca, ks: [] };
    g.ks.push(k);
    grupos.set(chave, g);
  });
  const parametros = c.aparte ?? c.neg?.aparte;
  const lotes = parametros
    ? estimarAparte({ op: semB3 ? { ...op, precoB3: c.cotacao?.precoB3 || 1 } : op, animais: c.animais, dataEmbarque: entrada, dataEntradaReal: entrada, parametros, base: B }).lotes
    : [];
  const separada = lotes.length > grupos.size;

  return [...grupos].flatMap(([chave, g]) => {
    const linhas = g.ks.map((k) => {
      const i = op.itens[k];
      const r = v.linhas[k].cotacao.resultado;
      const total = compradas.get(i.categoriaGTA) || 1;
      const q = i.quantidade * (1 - Math.min(1, (perdas.get(i.categoriaGTA) ?? 0) / total));
      return { i, r, q, arroba: v.linhas[k].arrobaCalculadora };
    });
    const m = (f: (l: (typeof linhas)[number]) => number | null | undefined) => media(linhas.map((l) => ({ x: f(l), q: l.q })));
    const inteira: Posicao = {
      id: `op-${op.id}-${chave}`, origem: 'compra' as const, oportunidadeId: op.id,
      pedido: op.numeroPedidoSAP, fornecedor: c.fornecedor, fazenda: op.fazendaId, dataLancada: entrada,
      sexo: g.sexo, raca: g.raca, cabecas: Math.round(linhas.reduce((s, l) => s + l.q, 0)),
      arrobaMedia: m((l) => l.arroba || null),
      arrobasAbate: m((l) => l.r?.arrobaAbate) ?? c.cotacao?.arrobaAbate ?? 0,
      dias: Math.round(m((l) => l.r?.dias) ?? c.cotacao?.dias ?? 0),
      valorCompra: m((l) => l.i.valorArrobaNegociado),
      precoPrevisto: (semB3 ? c.cotacao?.precoB3 : m((l) => precoB3DaLinha(op, l.i))) || undefined,
      equilibrio: m((l) => (l.r && l.i.valorArrobaNegociado ? equilibrioDaCompra(l.r, l.i.valorArrobaNegociado, B) : null)),
      percentual: PERCENTUAL_PADRAO,
      compradas: linhas.reduce((s, l) => s + l.i.quantidade, 0),
      ...(linhas.every((l) => l.i.castrado) && { castrado: true }),
    };
    inteira.perdas = inteira.compradas! - inteira.cabecas || undefined;
    const rs = linhas.map((l) => ({ r: l.r, q: l.q }));
    inteira.premissas = premissasDe(rs);
    const raca = op.itens[g.ks[0]].raca;
    // do mais pesado ao mais leve: a identificação não muda se a data mudar
    const meus = separada ? lotes.filter((l) => l.raca === raca && (l.sexo === 'Fêmea') === (g.sexo === 'Fêmea')).sort((a, b) => b.pesoMedio - a.pesoMedio) : [];
    if (!meus.length) return [inteira];
    const cabecas = repartir(meus.map((l) => l.cabecas), inteira.cabecas);
    return meus.map((l, k): Posicao => ({
      ...inteira,
      // o primeiro guarda a identificação da compra inteira: trava já ligada a ela continua ligada
      id: k ? `${inteira.id}-${k + 1}` : inteira.id,
      aparte: l.numero, apartes: lotes.length, castrado: l.sexo === 'Macho castrado' || undefined,
      premissas: premissasDe([{ r: l.resultado, q: 1 }]),
      cabecas: cabecas[k], arrobaMedia: l.resultado.arroba, arrobasAbate: l.resultado.arrobaAbate, dias: l.resultado.dias,
      equilibrio: l.custoCompra > 0 && inteira.valorCompra ? (l.custoCompra + l.custoProducao + l.juros) / (l.arrobasAbate * (1 - l.resultado.impostoPct)) : undefined,
    }));
  });
}

/** números de um aparte: mudou a quantidade de apartes, o que foi digitado antes não vale mais */
const DO_APARTE = ['paraExecutar', 'aparte', 'apartes'] as const;
/** compra que veio do app: o resto é o que foi pesado e negociado, e só muda lá */
const LIVRES = ['lote', 'ferramenta', 'nivel', 'percentual', 'paraExecutar', 'executadosPlanilha', 'observacao'] as const;
const soLivres = (g: PosicaoGravada) => Object.fromEntries(LIVRES.flatMap((k) => (g[k] !== undefined ? [[k, g[k]]] : []))) as Partial<Posicao>;

/** Junta as compras do app com o que foi gravado na plataforma. */
export function juntarPosicoes(compras: CompraDoApp[], gravadas: PosicaoGravada[], B: BasePremissas = BASE_PADRAO): Posicao[] {
  const porId = new Map(gravadas.map((g) => [g.id, g]));
  // pedido que já veio da planilha não conta duas vezes
  const daPlanilha = new Set(gravadas.flatMap((g) => (g.origem === 'planilha' && g.pedido ? [g.pedido] : [])));
  const doApp0 = compras.filter((c) => !c.op.numeroPedidoSAP || !daPlanilha.has(c.op.numeroPedidoSAP));
  const linhas = comApartes(doApp0, gravadas).flatMap((c) => posicoesDaCompra(c, B));
  const doApp = linhas.map((p) => {
    const g = porId.get(p.id);
    if (!g) return p;
    porId.delete(p.id);
    const mudou = { ...g };
    if ((g.apartes ?? 1) !== (p.apartes ?? 1)) for (const k of DO_APARTE) delete mudou[k];
    return { ...p, ...soLivres(mudou) };
  });
  // compra reaberta no app some daqui até ser finalizada de novo; as demais são completas
  return [...doApp, ...([...porId.values()].filter((g) => g.origem !== 'compra') as Posicao[])];
}

/** Só o que difere da compra original (para o app de compra continuar mandando no resto). */
export function mudancasDaPosicao(original: Posicao | undefined, editada: Posicao): PosicaoGravada {
  if (!original || editada.origem !== 'compra') return editada;
  const d: Record<string, unknown> = { id: editada.id, origem: 'compra', oportunidadeId: editada.oportunidadeId };
  if (original.apartes) d.apartes = original.apartes;
  for (const [k, x] of Object.entries(soLivres(editada))) if (x !== (original as unknown as Record<string, unknown>)[k]) d[k] = x;
  return d as unknown as PosicaoGravada;
}

/** Os apartes da mesma compra, na ordem em que saem. */
export function apartesDaCompra(p: Posicao, todas: Posicao[]): Posicao[] {
  if (!p.apartes) return [];
  return todas.filter((x) => x.apartes && (p.grupo ? x.grupo === p.grupo : x.origem === 'compra' && x.oportunidadeId === p.oportunidadeId)).sort((a, b) => (a.aparte ?? 0) - (b.aparte ?? 0));
}
export const nomeAparte = (p: Pick<Posicao, 'aparte' | 'apartes'>) => (p.apartes ? `aparte ${p.aparte} de ${p.apartes}` : '');

/* ---------------------------------------------------------------- travas */

export const contratosLiquidados = (t: Trava) => t.liquidacoes.reduce((s, l) => s + l.contratos, 0);
/** no acumulador, só o que já foi fixado até hoje */
export const contratosFixados = (t: Trava) => t.acumulado ?? t.contratos;
export const contratosAbertos = (t: Trava) => Math.max(0, contratosFixados(t) - contratosLiquidados(t));
/** contratos que protegem ou protegeram (os rolados contam na trava nova) */
const contratosDaTrava = (t: Trava) => contratosFixados(t) - t.liquidacoes.filter((l) => l.tipo !== 'liquidacao').reduce((s, l) => s + l.contratos, 0);

const loteDaLiquidacao = (l: Liquidacao) => l.loteRolado ?? (l.lote ? normalizarLote(l.lote) : undefined);
/** quantos contratos foram para cada lote; vazio nas travas antigas, divididas por igual */
export function partesDaTrava(t: Pick<Trava, 'lote' | 'porLote'>): number[] | undefined {
  const v = nomesDeLote(t.lote).map((n) => t.porLote?.[n] ?? 0);
  return v.length && v.every((x) => x > 0) ? v : undefined;
}
/** contratos que são dos lotes que estão na trava, sem os que saíram com um lote rolado; no acumulador, o fixado até hoje */
export function contratosADividir(t: Trava): number {
  const nomes = nomesDeLote(t.lote);
  return contratosFixados(t) - t.liquidacoes.reduce((s, l) => { const n = loteDaLiquidacao(l); return s + (n && nomes.length && !nomes.includes(n) ? l.contratos : 0); }, 0);
}
/** Parte de um lote. O que ele encerrou sai da parte dele; o que não diz o lote sai de todos. */
function parteDoLote(t: Trava, lote: string, conta: (l: Liquidacao) => boolean): number {
  const nomes = nomesDeLote(t.lote);
  const partes = partesDaTrava(t) ?? nomes.map(() => 1);
  const nome = normalizarLote(lote);
  const soma = (de: (n?: string) => boolean) => t.liquidacoes.reduce((s, l) => s + (conta(l) && de(loteDaLiquidacao(l)) ? l.contratos : 0), 0);
  const k = nomes.indexOf(nome);
  const fracao = k < 0 ? 1 / Math.max(1, nomes.length) : partes[k] / partes.reduce((s, x) => s + x, 0);
  // o acumulador vai enchendo: cada lote leva a sua proporção do que já foi fixado
  return Math.max(0, (contratosADividir(t) - soma((n) => !n)) * fracao - soma((n) => n === nome));
}
/** contratos em aberto de cada lote, quando a trava é dividida entre vários */
export function contratosDoLote(t: Trava, lote?: string): number {
  const abertos = contratosAbertos(t);
  return lote ? Math.min(abertos, parteDoLote(t, lote, () => true)) : abertos / Math.max(1, nomesDeLote(t.lote).length);
}
/** Quantos contratos cada lote tem agora. O acumulador muda a cada pregão: a divisão gravada vale como proporção do fixado. */
export function partesDeHoje(t: Trava): number[] | undefined {
  const p = partesDaTrava(t);
  return p && t.acumulado != null ? repartir(p, Math.round(contratosADividir(t) * 10)).map((x) => x / 10) : p;
}
/** "ROO-1 (6) / ROO-2 (4)" */
export const textoLotes = (t: Trava) => { const p = partesDeHoje(t); return p && p.length > 1 ? nomesDeLote(t.lote).map((n, k) => `${n} (${p[k].toLocaleString('pt-BR')})`).join(' / ') : t.lote; };

export function precoFinalTrava(t: Trava): number {
  return valorFinalArroba({ valorTravado: t.valorTravado, base: (t.base ?? 0) + (t.angus ?? 0), bonificacoes: t.bonificacoes, custoOpcao: t.custoOpcao });
}

/** Resultado financeiro das liquidações. Termo é entrega física: não tem ajuste. */
export function resultadoTrava(t: Trava): number {
  if (t.ferramenta === 'termo') return 0;
  return t.liquidacoes.reduce((s, l) => {
    if (l.preco == null) return s;
    if (ehFenceKI(t)) return s + ajusteFence(t, l.preco, !!t.tocouBarreira || (!!t.tocouEm && t.tocouEm <= l.data)) * l.contratos * ARROBAS_POR_CONTRATO;
    const r = resultadoNDF(t.valorTravado, l.preco, l.contratos);
    // antigas, sem a call e a barreira: sem tocar, garante o piso e não paga na alta
    return s + (t.ferramenta === 'knockin' && !t.tocouBarreira ? Math.max(0, r) : r);
  }, 0);
}

export type SituacaoTrava = 'Acumulando' | 'Aberta' | 'Parcial' | 'Liquidada' | 'Rolada' | 'Vencida';
/** passou do último dia do mês com contrato em aberto: não protege mais, só falta o preço de liquidação */
export const venceu = (t: Trava, hoje: string) => contratosAbertos(t) > 0 && !!t.mesVencimento && vencimentoTrava(t.mesVencimento) < hoje;
export function situacaoTrava(t: Trava, hoje?: string): SituacaoTrava {
  if (hoje && venceu(t, hoje)) return 'Vencida';
  if (t.acumulando) return 'Acumulando';
  if (!t.liquidacoes.length) return 'Aberta';
  if (contratosAbertos(t) > 0) return 'Parcial';
  return t.liquidacoes.every((l) => l.tipo === 'rolagem') ? 'Rolada' : 'Liquidada';
}

/** Nomes de lote citados em um texto como "ROO-277 / ROO-278". */
export function nomesDeLote(texto?: string): string[] {
  return (texto ?? '').split(/[/;,]| e /).map(normalizarLote).filter(Boolean);
}
export const normalizarLote = (s: string) => s.toUpperCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();

export const travasDoLote = (lote: Pick<Lote, 'nome'>, travas: Trava[]) => travas.filter((t) => nomesDeLote(t.lote).includes(normalizarLote(lote.nome)));

/** Travas da compra (ou do aparte) que ainda não estão em nenhum lote cadastrado: vão para o lote que nascer dela. */
export function travasSemLote(posicaoId: string | undefined, travas: Trava[], lotes: Pick<Lote, 'nome'>[]): Trava[] {
  if (!posicaoId) return [];
  const cadastrados = new Set(lotes.map((l) => normalizarLote(l.nome)));
  return travas.filter((t) => t.posicaoId === posicaoId && !nomesDeLote(t.lote).some((n) => cadastrados.has(n)));
}

/* ---------------------------------------------------------------- contas de cada linha */

export function contaPosicao(p: Posicao, travas: Trava[]) {
  const n = necessidadeTrava({ dataLancada: p.dataLancada, dias: p.dias, cabecas: p.cabecas, arrobasPorCabeca: p.arrobasAbate, percentual: p.percentual });
  const ligadas = travas.filter((t) => t.posicaoId === p.id);
  const paraExecutar = p.paraExecutar ?? n.contratosParaExecutar;
  const executados = ligadas.reduce((s, t) => s + contratosDaTrava(t), 0) + (p.executadosPlanilha ?? 0);
  return { ...n, paraExecutar, executados, // a planilha traz contratos quebrados: diferença menor que meio contrato não é pendência
    pendentes: Math.round(contratosPendentes(paraExecutar, executados)) || 0, travas: ligadas };
}

/** O nível oferecido cobre o preço usado na compra e o ponto de equilíbrio? */
export function avaliarNivel(p: Pick<Posicao, 'precoPrevisto' | 'equilibrio'>, precoFinal: number): { tipo: 'bom' | 'atencao' | 'ruim' | 'sem_base'; texto: string } {
  if (p.equilibrio != null && precoFinal < p.equilibrio) return { tipo: 'ruim', texto: 'Abaixo do ponto de equilíbrio: fecha prejuízo.' };
  if (p.precoPrevisto != null && precoFinal < p.precoPrevisto) return { tipo: 'atencao', texto: 'Abaixo do preço previsto na compra: a margem fica menor.' };
  if (p.precoPrevisto != null) return { tipo: 'bom', texto: 'Cobre o preço previsto na compra.' };
  if (p.equilibrio != null) return { tipo: 'bom', texto: 'Acima do ponto de equilíbrio.' };
  return { tipo: 'sem_base', texto: 'Sem preço previsto nem ponto de equilíbrio para comparar.' };
}

/**
 * Vale sempre o lote do Multbovinos: cabeças e retrato do último relatório. Se
 * mais da metade saiu de uma vez, o lote embarcou: guarda a quantidade do plano
 * para o embarque ser registrado com ela.
 */
export function comRelatorio(lotes: Lote[], lotesMb: LoteMultbovinos[]): Lote[] {
  const mb = new Map(lotesMb.map((m) => [m.nome, m.retrato]));
  return lotes.map((l) => {
    const r = l.embarcadoEm ? undefined : mb.get(normalizarLote(l.nome));
    if (!r) return l;
    const vivos = l.cabecas - (l.mortes ?? 0);
    return { ...l, multbovinos: r, dataSisbov: sisbovDoLote(r) ?? l.dataSisbov, cabecas: r.cabecas < vivos / 2 ? l.cabecas : r.cabecas + (l.mortes ?? 0) };
  });
}

/** Parte do lote que pode ficar de fora sem mudar a data do SISBOV dele. */
export const POUCOS_ANIMAIS = 0.05;
/** Certificação que vale para o lote; sem data se faltam mais que uns poucos animais. */
export const sisbovDoLote = (r: Pick<RetratoMultbovinos, 'dataSisbov' | 'semSisbov' | 'cabecas'>) => (r.semSisbov > r.cabecas * POUCOS_ANIMAIS ? undefined : r.dataSisbov);

export type SituacaoNoventena = 'liberado' | 'aguarda' | 'nao_atende';
/** `embarcou`: conta o dia em que saiu. Na fazenda, data que já passou é liberado, mesmo com o embarque atrasado. */
export function situacaoNoventena(n: { liberadoEm: string; atende: boolean }, hoje: string, embarcou = false): SituacaoNoventena {
  if (embarcou) return n.atende ? 'liberado' : 'nao_atende';
  return n.liberadoEm <= hoje ? 'liberado' : n.atende ? 'aguarda' : 'nao_atende';
}

/**
 * Junta o que o Multbovinos registrou de venda. Saiu mais do que ficou na
 * fazenda: o lote embarcou, com a data e as cabeças de lá. Venda anterior à
 * entrada do lote é de outro lote com o mesmo nome. Embarque e acerto gravados
 * no lote são ignorados: só vale o que veio de lá.
 */
export function comEmbarques(lotes: Lote[], embarques: Embarque[], lotesMb: LoteMultbovinos[]): Lote[] {
  const naFazenda = new Map(lotesMb.map((m) => [m.nome, m.retrato.cabecas]));
  const porLote = new Map<string, Embarque[]>();
  for (const e of embarques) porLote.set(e.lote, [...(porLote.get(e.lote) ?? []), e]);
  return lotes.map((gravado) => {
    const l: Lote = { ...gravado, embarcadoEm: undefined, embarques: undefined, acerto: undefined };
    const nome = normalizarLote(l.nome);
    const es = (porLote.get(nome) ?? []).filter((e) => e.data >= (l.recria?.data ?? l.engordaData ?? '')).sort((a, b) => a.data.localeCompare(b.data));
    if (!es.length) return l;
    const total = es.reduce((s, e) => s + e.cabecas, 0);
    if (total <= (naFazenda.get(nome) ?? 0)) return { ...l, embarques: es };
    return { ...l, embarques: es, embarcadoEm: es.at(-1)!.data, acerto: acertoCompleto(es), cabecas: total, mortes: undefined, enfermos: undefined, cabecasPlano: l.cabecasPlano ?? cabecasDoLote(l) };
  });
}

export function somarAcertos(es: Embarque[]): Acerto | undefined {
  const a = es.flatMap((e) => e.acerto ?? []);
  if (!a.length) return undefined;
  const s = (k: Exclude<keyof Acerto, 'documento'>) => a.reduce((t, x) => t + x[k], 0);
  return { animais: s('animais'), liquido: s('liquido'), bruto: s('bruto'), desconto: s('desconto'), bonificacao: s('bonificacao'), arrobas: s('arrobas'), carcacaKg: s('carcacaKg'), pesoVivoKg: s('pesoVivoKg'), documento: [...new Set(a.flatMap((x) => x.documento ?? []))].join(', ') || undefined };
}
/** Valor que entra no caixa: só com quase todos os animais acertados, para um acerto pela metade não derrubar o previsto. */
function acertoCompleto(es: Embarque[]): number | undefined {
  const a = somarAcertos(es);
  return a && a.animais >= es.reduce((s, e) => s + e.cabecas, 0) * (1 - POUCOS_ANIMAIS) ? a.liquido : undefined;
}

/** Ganho de peso diário. */
export const gpdDe = (de?: { data: string; pesoKg?: number }, ate?: { data: string; pesoKg?: number }) => {
  const dias = de && ate ? diasEntre(de.data, ate.data) : 0;
  return dias > 0 && de!.pesoKg && ate!.pesoKg ? (ate!.pesoKg - de!.pesoKg) / dias : undefined;
};

/** Mais longe do planejado do que isto, a pesagem pede conferência antes de virar a entrada na terminação. */
export const DIAS_PESAGEM_TERMINACAO = 90;

export interface EntradaPossivel extends Pesagem { ordem: number; /** negativo = antes do planejado */ dias: number; perto: boolean; sugerida: boolean }

/** Relatório antigo, sem as pesagens: só a primeira e a última. */
const primeiraEUltima = (r: RetratoMultbovinos): Pesagem[] => [
  ...(r.dataEntrada && r.pesoInicialKg ? [{ data: r.dataEntrada, pesoKg: r.pesoInicialKg, animais: r.cabecas }] : []),
  ...(r.dataUltimoPeso && r.ultimoPesoKg && r.dataUltimoPeso !== r.dataEntrada ? [{ data: r.dataUltimoPeso, pesoKg: r.ultimoPesoKg, animais: r.cabecas }] : []),
];

/**
 * Todas as pesagens do lote para escolher a entrada na engorda. A primeira é a
 * recepção. A sugerida é a última que pesou pelo menos metade do lote.
 */
export function entradasPossiveis(r: RetratoMultbovinos | undefined, planejada: string): EntradaPossivel[] {
  const v = r ? r.todasPesagens ?? r.pesagens ?? primeiraEUltima(r) : [];
  const ultima = v.findLastIndex((p) => p.animais >= r!.cabecas / 2);
  return v.map((p, k) => {
    const dias = diasEntre(planejada, p.data);
    return { ...p, pesoKg: arred(p.pesoKg, 1), ordem: k + 1, dias, perto: Math.abs(dias) <= DIAS_PESAGEM_TERMINACAO, sugerida: k > 0 && k === ultima };
  });
}
/** A data é a de uma pesagem do lote depois da recepção. */
export const pesadoEm = (r: RetratoMultbovinos | undefined, data: string | undefined) => !!r && !!data
  && [r.todasPesagens, r.pesagens ?? primeiraEUltima(r)].some((v) => v?.some((p, k) => k > 0 && p.data === data));

/** Lote que entrou no site depois de embarcar só tem o que sobrou na fazenda: isso não é plano. */
const planoCabecas = (l: Lote) => (l.cabecasPlano == null ? cabecasDoLote(l) : l.cabecasPlano >= cabecasDoLote(l) / 2 ? l.cabecasPlano : undefined);
export const cabecasDoLote = (l: Pick<Lote, 'cabecas' | 'mortes' | 'enfermos'>) => Math.max(0, l.cabecas - (l.mortes ?? 0) - (l.enfermos ?? 0));

export function contaLote(l: Lote, travas: Trava[] = [], impostoPct = 0) {
  const real = l.engordaData && l.engordaPesoKg;
  const plano = projetarLote({
    dataEntradaRecria: l.recria?.data ?? l.engordaData ?? dataLocal(new Date()),
    pesoEntradaKg: l.recria?.pesoKg ?? l.engordaPesoKg ?? 0,
    recria: { dias: l.recria?.dias ?? 0, gmd: l.recria?.gmd ?? 0 },
    engorda: { dias: l.engordaDias, gmd: l.engordaGmd },
    rc: l.rc, cabecas: cabecasDoLote(l),
    engordaReal: real ? { data: l.engordaData, pesoKg: l.engordaPesoKg } : undefined,
  });
  const p = { ...plano };
  const planejado = l.embarqueNegociado ?? p.dataEmbarque;
  const embarque = l.embarcadoEm ?? planejado;
  // embarcou: vale o peso da balança, não o projetado
  const pesoReal = l.embarcadoEm ? media((l.embarques ?? []).map((e) => ({ x: e.pesoKg, q: e.cabecas }))) : undefined;
  if (pesoReal) { const porCabeca = (pesoReal * l.rc) / 15; Object.assign(p, { pesoSaidaKg: pesoReal, arrobasPorCabeca: porCabeca, arrobas: porCabeca * cabecasDoLote(l), contratos: (porCabeca * cabecasDoLote(l)) / ARROBAS_POR_CONTRATO }); }
  const inicio = l.recria ?? (real ? { data: l.engordaData!, pesoKg: l.engordaPesoKg! } : undefined);
  const recebimento = l.recebimentoEm ?? (l.prazo ? somarPrazo(embarque, l.prazo) : somarDias(embarque, DIAS_RECEBIMENTO));
  const ligadas = travasDoLote(l, travas);
  // trava dividida entre vários lotes: conta só a parte deste
  const doLote = new Map(ligadas.map((t) => [t, parteDoLote(t, l.nome, (x) => x.tipo !== 'liquidacao')]));
  const contratosTravados = [...doLote.values()].reduce((s, x) => s + x, 0);
  const precoDasTravas = media(ligadas.map((t) => ({ x: precoFinalTrava(t), q: doLote.get(t)! })));
  const preco = l.precoVenda ?? precoDasTravas;
  const custoRecria = l.recria ? (l.custoDiaRecria ? l.custoDiaRecria * l.recria.dias : undefined) : 0;
  const producao = l.custoDiaEngorda && custoRecria != null ? l.custoDiaEngorda * l.engordaDias + custoRecria : undefined;
  return {
    ...p, dataEmbarque: embarque,
    /** o que os dias e o GMD dizem, sem olhar a data combinada nem a realizada */
    embarqueProjetado: p.dataEmbarque,
    /** entrada na engorda projetada pela recria, mesmo depois de lançar a real */
    engordaProjetada: l.recria && l.recria.data ? { data: somarDias(l.recria.data, l.recria.dias), pesoKg: l.recria.pesoKg + l.recria.gmd * l.recria.dias } : undefined,
    precoDerivativo: precoDasTravas,
    /** o que foi travado, antes da base, da bonificação e da opção */
    precoTravado: media(ligadas.map((t) => ({ x: t.valorTravado, q: doLote.get(t)! }))),
    /** o que estava planejado, para comparar com o realizado */
    plano: { data: planejado, pesoKg: plano.pesoSaidaKg, cabecas: planoCabecas(l), gpd: gpdDe(inicio, { data: plano.dataEmbarque, pesoKg: plano.pesoSaidaKg }) },
    dataRecebimento: recebimento, cabecasVenda: cabecasDoLote(l), travas: ligadas, contratosTravados,
    preco, precoEhTrava: l.precoVenda == null && preco != null,
    faturamento: preco != null ? preco * p.arrobas : undefined,
    noventena: l.dataSisbov ? noventena(l.dataSisbov, embarque) : null,
    /** null quando falta custo: um valor baixo demais não pode servir para decidir */
    equilibrio: l.valorCompraCab && producao && p.arrobasPorCabeca > 0 ? (l.valorCompraCab + producao) / (p.arrobasPorCabeca * (1 - impostoPct)) : null,
  };
}
export type ContaLote = ReturnType<typeof contaLote>;

/* ---------------------------------------------------------------- exposição por mês */

export interface MesExposicao {
  /** aaaa-mm */
  mes: string;
  producao: number;
  travado: Record<Ferramenta, number>;
  totalTravado: number;
  semTrava: number;
  /** travado acima da produção prevista do mês */
  excedente: number;
  cabecas: number;
}

/** Compras cujos animais ainda não estão em um lote finalidade cadastrado. */
export function posicoesSemLote(posicoes: Posicao[], lotes: Lote[]): Posicao[] {
  const nomes = new Set(lotes.map((l) => normalizarLote(l.nome)));
  return posicoes.filter((p) => !nomesDeLote(p.lote).some((n) => nomes.has(n)));
}

/** Arrobas a vender × travadas, por mês. Atrasados entram no mês atual. */
export function exposicao(posicoes: Posicao[], lotes: Lote[], travas: Trava[], hoje: string): MesExposicao[] {
  const atual = hoje.slice(0, 7);
  const m = new Map<string, MesExposicao>();
  const doMes = (mes: string) => {
    const k = mes < atual ? atual : mes;
    let x = m.get(k);
    if (!x) m.set(k, (x = { mes: k, producao: 0, travado: { ndf: 0, termo: 0, acumulador: 0, knockin: 0 }, totalTravado: 0, semTrava: 0, excedente: 0, cabecas: 0 }));
    return x;
  };
  for (const l of lotes) {
    if (l.embarcadoEm) continue;
    const c = contaLote(l);
    const x = doMes(c.dataEmbarque.slice(0, 7));
    x.producao += c.arrobas;
    x.cabecas += c.cabecasVenda;
  }
  for (const p of posicoesSemLote(posicoes, lotes)) {
    const venda = somarDias(p.dataLancada, p.dias);
    // compra antiga sem lote ligado: já foi vendida
    if (venda.slice(0, 7) < atual) continue;
    const x = doMes(venda.slice(0, 7));
    x.producao += p.cabecas * p.arrobasAbate;
    x.cabecas += p.cabecas;
  }
  for (const t of travas) {
    const a = contratosAbertos(t) * ARROBAS_POR_CONTRATO;
    if (!a || venceu(t, hoje)) continue;
    const x = doMes(t.mesVencimento);
    x.travado[t.ferramenta] += a;
    x.totalTravado += a;
  }
  for (const x of m.values()) {
    x.semTrava = Math.max(0, x.producao - x.totalTravado);
    x.excedente = Math.max(0, x.totalTravado - x.producao);
  }
  return [...m.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

/* ---------------------------------------------------------------- conferência */

export interface Aviso {
  nivel: 'grave' | 'atencao';
  tipo: 'Barreira tocada' | 'Acumulador terminou' | 'Fechamento da B3' | 'Rolar trava' | 'Trava vencida' | 'Falta travar' | 'Noventena' | 'Dia do embarque' | 'Liquidar trava' | 'Frigorífico' | 'Embarque atrasado' | 'Quantidade' | 'Recebimento' | 'Preço';
  texto: string;
  /** tela que resolve */
  rota: string;
  /** liquidar ou rolar: dá para pedir à mesa */
  pedido?: { tipo: Liquidacao['tipo']; travaId: string; lote: string; novoMes?: string };
}

const rotulo = (mes: string) => mes.split('-').reverse().join('/');
const br = (d: string) => d.split('-').reverse().join('/');

/** onde a trava é liquidada ou rolada: no lote dela; sem lote cadastrado, na própria trava */
export function rotaEncerrar(t: Trava, lotes: Lote[]): string {
  const l = lotes.find((x) => travasDoLote(x, [t]).length);
  return l ? `/lotes/${l.id}?trava=${encodeURIComponent(t.id)}` : `/travas/${t.id}`;
}

/** Primeiro dia da plataforma: Embarcados e a Conferência só olham desta data em diante. */
export const INICIO = '2026-12-28';

/** a liquidação da trava é avisada a partir de um dia antes do embarque programado */
export const DIAS_AVISO_LIQUIDAR = 1;

/** o recebimento é avisado a partir de alguns dias antes */
export const DIAS_AVISO_RECEBER = 3;
const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const umaCasa = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** A "Conferência entre as etapas" do processo, feita sozinha. */
export function conferencias(posicoes: Posicao[], lotes: Lote[], travas: Trava[], hoje: string, avisosEmbarque: AvisoEmbarque[] = [], fechamentos: FechamentoB3[] = []): Aviso[] {
  const a: Aviso[] = [];
  const daqui = (dias: number) => somarDias(hoje, dias);
  const liquidar = (l: Lote, ligadas: Trava[], quando: string) => {
    for (const t of ligadas) {
      const q = Math.round(contratosDoLote(t, l.nome));
      if (!q || venceu(t, hoje)) continue;
      const n = nomesDeLote(t.lote).length;
      a.push({ nivel: 'grave', tipo: 'Liquidar trava', pedido: { tipo: 'liquidacao', travaId: t.id, lote: l.nome }, rota: `/lotes/${l.id}?trava=${encodeURIComponent(t.id)}`, texto: `${l.nome} ${quando} e a trava (${nomeFerramenta(t.ferramenta)}) ainda tem ${q} ${q === 1 ? 'contrato' : 'contratos'} em aberto${n > 1 && !partesDaTrava(t) ? `, dividindo por igual entre ${n} lotes` : ''}.` });
    }
  };
  for (const t of travas) {
    if (venceu(t, hoje) && vencimentoTrava(t.mesVencimento) >= INICIO)
      a.push({ nivel: 'grave', tipo: 'Trava vencida', rota: rotaEncerrar(t, lotes), texto: `${nomeFerramenta(t.ferramenta)} ${t.contraparte} (${textoLotes(t) || t.pedido || 'sem lote'}) terminou em ${br(vencimentoTrava(t.mesVencimento))}. Lance o preço de liquidação de ${umaCasa(contratosAbertos(t))} contratos.` });
  }
  const semFechamento = new Set<string>();
  for (const t of travas) {
    if (!(ehAcumulador(t) || ehFenceKI(t)) || fimDaTrava(t) < INICIO || (!t.acumulando && !contratosAbertos(t))) continue;
    const quem = `${nomeFerramenta(t.ferramenta)} ${t.contraparte}`, rota = `/travas/${t.id}`;
    pregoesSemFechamento(t, fechamentos, hoje).forEach((d) => semFechamento.add(d));
    if (t.tocouEm) a.push({ nivel: 'grave', tipo: 'Barreira tocada', rota, texto: `${quem}: a barreira foi tocada em ${br(t.tocouEm)}. A call de ${reais(t.call!)} está ativa até o fim da estrutura.` });
    if (ehAcumulador(t) && !t.acumulando) a.push({ nivel: 'atencao', tipo: 'Acumulador terminou', rota, texto: `${quem} terminou em ${br(fimDaTrava(t))} com ${umaCasa(contratosFixados(t))} de ${umaCasa(t.contratos)} contratos fixados. Confira com o banco.` });
  }
  if (semFechamento.size) {
    const d = [...semFechamento].sort();
    a.push({ nivel: 'atencao', tipo: 'Fechamento da B3', rota: '/travas', texto: `Falta o fechamento da B3 de ${d.slice(0, 3).map(br).join(', ')}${d.length > 3 ? ` e mais ${d.length - 3} dias` : ''}. O acumulador e a barreira ficam sem a conta destes dias.` });
  }
  for (const l of lotes) {
    const c = contaLote(l, travas);
    // embarque de antes do início, feito ou só programado, não é cobrado
    if (c.dataEmbarque < INICIO) continue;
    if (l.embarcadoEm) {
      if (l.embarques?.length) liquidar(l, c.travas, `embarcou em ${br(l.embarcadoEm)}`);
      if (l.ov && !l.recebido && l.acerto == null && c.dataRecebimento < hoje)
        a.push({ nivel: 'atencao', tipo: 'Recebimento', rota: `/lotes/${l.id}`, texto: `${l.nome}: recebimento previsto para ${br(c.dataRecebimento)} ainda sem acerto.` });
      if (!l.recebido && c.dataRecebimento >= hoje && c.dataRecebimento <= daqui(DIAS_AVISO_RECEBER)) {
        const valor = l.acerto ?? c.faturamento;
        a.push({ nivel: 'atencao', tipo: 'Recebimento', rota: `/lotes/${l.id}`, texto: `${l.nome}: ${l.frigorifico ?? 'frigorífico'} paga ${c.dataRecebimento === hoje ? 'hoje' : `em ${br(c.dataRecebimento)} (${diaSemana(c.dataRecebimento)})`}${valor ? `, ${l.acerto == null ? 'previsto ' : ''}${reais(valor)}` : ''}.` });
      }
      continue;
    }
    if (c.dataEmbarque < hoje) a.push({ nivel: 'grave', tipo: 'Embarque atrasado', rota: `/lotes/${l.id}`, texto: `${l.nome}: embarque era ${br(c.dataEmbarque)}. Registre o embarque ou ajuste os dias.` });
    if (c.dataEmbarque <= daqui(DIAS_AVISO_LIQUIDAR)) {
      const dia = `${br(c.dataEmbarque)} (${diaSemana(c.dataEmbarque)})`;
      liquidar(l, c.travas.filter((t) => conferirMes(t.mesVencimento, c.dataEmbarque) !== 'rolar'),
        c.dataEmbarque < hoje ? `tinha embarque programado para ${dia}` : `embarca ${c.dataEmbarque === hoje ? 'hoje' : 'amanhã'}, ${dia},`);
    }
    for (const t of c.travas) {
      if (contratosAbertos(t) && !venceu(t, hoje) && conferirMes(t.mesVencimento, c.dataEmbarque) === 'rolar')
        a.push({ nivel: 'grave', tipo: 'Rolar trava', pedido: { tipo: 'rolagem', travaId: t.id, lote: l.nome, novoMes: c.dataEmbarque.slice(0, 7) }, rota: `/lotes/${l.id}?rolar=${encodeURIComponent(t.id)}`, texto: `${l.nome} embarca em ${rotulo(c.dataEmbarque.slice(0, 7))}, mas a trava (${nomeFerramenta(t.ferramenta)}) vence em ${rotulo(t.mesVencimento)}.` });
    }
    if (c.noventena && situacaoNoventena(c.noventena, hoje) === 'nao_atende') a.push({ nivel: 'grave', tipo: 'Noventena', rota: `/lotes/${l.id}`, texto: `${l.nome} só libera em ${br(c.noventena.liberadoEm)}, depois do embarque de ${br(c.dataEmbarque)}.` });
    if (c.dataEmbarque >= hoje && c.dataEmbarque <= daqui(30)) {
      const dia = avisosDoDia(c.dataEmbarque, avisosEmbarque, l);
      if (dia.length) a.push({ nivel: 'atencao', tipo: 'Dia do embarque', rota: `/lotes/${l.id}`, texto: `${l.nome} embarca em ${br(c.dataEmbarque)} (${diaSemana(c.dataEmbarque)}). ${dia.join(' ')}` });
    }
    if (!l.frigorifico && c.dataEmbarque <= daqui(45)) a.push({ nivel: 'atencao', tipo: 'Frigorífico', rota: `/lotes/${l.id}`, texto: `${l.nome} embarca em ${br(c.dataEmbarque)} e está sem frigorífico.` });
    if (l.multbovinos && l.multbovinos.cabecas !== l.cabecas - (l.mortes ?? 0))
      a.push({ nivel: 'atencao', tipo: 'Quantidade', rota: `/lotes/${l.id}`, texto: `${l.nome}: ${l.cabecas - (l.mortes ?? 0)} cabeças no plano e ${l.multbovinos.cabecas} no Multbovinos. Se já embarcou, falta lançar a venda no Multbovinos.` });
  }
  for (const p of posicoes) {
    const c = contaPosicao(p, travas);
    if (c.dataVenda < hoje) continue;
    const quem = [p.lote || p.pedido, p.fornecedor, nomeAparte(p)].filter(Boolean).join(' · ') || 'Compra sem pedido';
    if (c.pendentes < 0) a.push({ nivel: c.dataVenda <= daqui(90) ? 'grave' : 'atencao', tipo: 'Falta travar', rota: `/compras/${encodeURIComponent(p.id)}`, texto: `${quem}: faltam ${-c.pendentes} contratos para ${rotulo(c.mesTrava)}.` });
    for (const t of c.travas) if (contratosAbertos(t) && p.equilibrio != null && precoFinalTrava(t) < p.equilibrio)
      a.push({ nivel: 'grave', tipo: 'Preço', rota: `/travas/${t.id}`, texto: `${quem}: trava abaixo do ponto de equilíbrio.` });
  }
  return a.sort((x, y) => (x.nivel === y.nivel ? 0 : x.nivel === 'grave' ? -1 : 1));
}

/* ---------------------------------------------------------------- caixa */

export interface MesCaixa { mes: string; vendas: number; lotesSemPreco: number; ajustes: number }

/** D+1: o derivativo executado num dia é pago ou recebido no dia útil seguinte. */
export const dataNoCaixa = (execucao: string) => somarPrazo(execucao, { dias: 1, uteis: true });
export interface AjusteCaixa { trava: Trava; liquidacao: Liquidacao; data: string; valor: number }
/** Cada liquidação ou rolagem com o dia em que entra no caixa. O termo não tem ajuste. */
export const ajustesDoCaixa = (travas: Trava[]): AjusteCaixa[] => travas.flatMap((t) => (t.ferramenta === 'termo' ? [] : t.liquidacoes.map((q) => ({
  trava: t, liquidacao: q, data: dataNoCaixa(q.data), valor: resultadoTrava({ ...t, liquidacoes: [q] }),
})))).sort((a, b) => a.data.localeCompare(b.data));

/** Recebimento das vendas e ajustes das travas financeiras, por mês em que o dinheiro entra ou sai. */
export function caixaPorMes(lotes: Lote[], travas: Trava[], desde: string, travasDoAjuste = travas): MesCaixa[] {
  const m = new Map<string, MesCaixa>();
  const doMes = (mes: string) => m.get(mes) ?? m.set(mes, { mes, vendas: 0, lotesSemPreco: 0, ajustes: 0 }).get(mes)!;
  for (const l of lotes) {
    const c = contaLote(l, travas);
    const mes = c.dataRecebimento.slice(0, 7);
    if (mes < desde) continue;
    const v = l.acerto ?? c.faturamento;
    if (v == null) doMes(mes).lotesSemPreco++;
    else doMes(mes).vendas += v;
  }
  for (const a of ajustesDoCaixa(travasDoAjuste)) {
    const mes = a.data.slice(0, 7);
    if (mes >= desde && a.valor) doMes(mes).ajustes += a.valor;
  }
  return [...m.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}
