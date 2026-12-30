/** O que congela na venda depois de cada etapa: compra → trava → lote → engorda → embarque → recebimento. */
import { congelar, ler, mesmo, type Congelados } from '../congelar';
import { contratosLiquidados, pesadoEm, nomesDeLote, normalizarLote, partesDaTrava, type Lote, type PosicaoGravada, type Trava } from './plataforma';

const COMPRA = {
  pedido: 'Pedido SAP', fornecedor: 'Fornecedor', fazenda: 'Fazenda', dataLancada: 'Data lançada', sexo: 'Sexo', raca: 'Raça', cabecas: 'Cabeças',
  arrobaMedia: 'Peso médio na compra', arrobasAbate: '@ por cabeça no abate', dias: 'Dias até a venda', valorCompra: 'Valor pago',
  precoPrevisto: 'Preço previsto', equilibrio: 'Ponto de equilíbrio', lote: 'Lote finalidade',
};
const PLANO_TRAVA = { percentual: 'Percentual a travar', paraExecutar: 'Contratos a executar', ferramenta: 'Ferramenta', nivel: 'Nível' };

export const travasDaCompra = (id: string, travas: Trava[]) => travas.filter((t) => t.posicaoId === id);
const temLoteCriado = (p: PosicaoGravada, lotes: Pick<Lote, 'nome' | 'posicaoId'>[]) => {
  const nomes = nomesDeLote(p.lote);
  return lotes.some((l) => l.posicaoId === p.id || nomes.includes(normalizarLote(l.nome)));
};

/** Compra a travar (ou aparte). `p` é a versão gravada. */
export function congeladosPosicao(p: PosicaoGravada, travas: Trava[], lotes: Pick<Lote, 'nome' | 'posicaoId'>[]): Congelados {
  const c: Congelados = {};
  const trava = travasDaCompra(p.id, travas).length > 0 || !!p.executadosPlanilha;
  if (trava) {
    const { lote: _l, ...compra } = COMPRA;
    congelar(c, p, compra, 'a trava desta compra já foi lançada');
    congelar(c, p, PLANO_TRAVA, 'a trava desta compra já foi lançada', true);
  }
  if (temLoteCriado(p, lotes)) congelar(c, p, COMPRA, 'o lote desta compra já foi criado');
  return c;
}

const NEGOCIO = {
  ferramenta: 'Ferramenta', data: 'Data da negociação', mesVencimento: 'Mês de vencimento', contratos: 'Contratos', valorTravado: 'Valor travado',
  base: 'Base', angus: 'Bonificação Angus', bonificacoes: 'Outras bonificações', custoOpcao: 'Custo da opção',
};

/** Trava salva é negócio feito com o banco. Os lotes ficam abertos até encerrar o primeiro contrato. */
export function congeladosTrava(t: Trava | undefined): Congelados {
  const c: Congelados = {};
  if (!t) return c;
  congelar(c, t, NEGOCIO, 'a trava já foi salva', true);
  congelar(c, t, { contraparte: 'Banco', inicio: 'Primeiro pregão', expiracao: 'Último pregão', gatilho: 'Gatilho', porDia: 'Contratos por pregão', call: 'Call vendida', barreira: 'Barreira', fechamento: 'Preço do dia', descricao: 'Nível, gatilho ou barreira', posicaoId: 'Compra', numeroContrato: 'Número do contrato' }, 'a trava já foi salva');
  // trava antiga em vários lotes ainda precisa dizer quantos contratos são de cada um
  if (contratosLiquidados(t) > 0 && (nomesDeLote(t.lote).length === 1 || partesDaTrava(t)))
    congelar(c, t, { lote: 'Lotes da trava', porLote: 'Contratos por lote' }, 'já há contrato liquidado ou rolado', true);
  return c;
}

const IDENTIDADE = { nome: 'Lote finalidade', posicaoId: 'Compra', fazenda: 'Fazenda', sexo: 'Sexo', raca: 'Raça', cabecas: 'Cabeças', valorCompraCab: 'Valor de compra' };
const PLANO = {
  'recria.data': 'Entrada na recria', 'recria.pesoKg': 'Peso de entrada na recria', custoDiaRecria: 'Custo da recria',
  engordaGmd: 'GMD da engorda', engordaDias: 'Dias de engorda', rc: 'RC', custoDiaEngorda: 'Custo da engorda',
};
const ENTRADA = { terminacaoConfirmada: 'Terminação confirmada', engordaData: 'Entrada na engorda', engordaPesoKg: 'Peso de entrada', 'recria.gmd': 'GMD da recria', 'recria.dias': 'Dias de recria' };
const VENDA = { frigorificoBP: 'Frigorífico', embarqueNegociado: 'Data negociada', precoVenda: 'Preço de venda', baia: 'Baia', 'recria.pasto': 'Pasto', dataSisbov: 'SISBOV', castrado: 'Castração' };

export const temTrava = (l: Pick<Lote, 'nome' | 'recria' | 'engordaData'>, travas: Trava[]) => travas.some((t) => nomesDeLote(t.lote).includes(normalizarLote(l.nome))
  // trava que terminou antes de o lote entrar é de outro lote com o mesmo nome
  && t.mesVencimento >= (l.recria?.data ?? l.engordaData ?? '').slice(0, 7));

/** Alguém confirmou, ou a data da planilha é a de uma pesagem do Multbovinos depois da recepção. */
export const entradaConfirmada = (l: Lote, retrato = l.multbovinos) => !!l.terminacaoConfirmada
  || (!!l.engordaPesoKg && pesadoEm(retrato, l.engordaData));

/** `l` é a versão gravada, já com o embarque informado pelo Multbovinos. */
export function congeladosLote(l: Lote | undefined, travas: Trava[]): Congelados {
  const c: Congelados = {};
  if (!l) return c;
  if (l.embarcadoEm) {
    const m = 'o lote já embarcou';
    congelar(c, l, { ...IDENTIDADE, ...PLANO, ...ENTRADA, ...VENDA }, m);
    congelar(c, l, { mortes: 'Mortes', enfermos: 'Enfermos' }, m, true);
    // nome antigo da planilha, sem BP, ainda pode ganhar o do cadastro
    if (l.frigorificoBP) congelar(c, l, { frigorifico: 'Frigorífico' }, m);
  }
  if (entradaConfirmada(l)) congelar(c, l, ENTRADA, 'a entrada na engorda já foi confirmada');
  if (temTrava(l, travas)) congelar(c, l, { ...IDENTIDADE, ...PLANO }, 'o lote já tem trava');
  else if (l.posicaoId) congelar(c, l, IDENTIDADE, 'o lote já nasceu da compra');
  return c;
}

/** Enquanto o lote não entra na engorda, o plano pode ser refeito pela calculadora, mesmo com trava. */
export const podeRefazer = (l: Lote, retrato = l.multbovinos) => !l.embarcadoEm && !entradaConfirmada(l, retrato);
/** Os campos do plano ficaram exatamente como a calculadora fez: solta só eles. */
export function semPlanoRefeito(c: Congelados, depois: Lote, plano: Partial<Lote>): Congelados {
  if (!Object.keys(PLANO).every((k) => mesmo(ler(depois, k), ler(plano, k)))) return c;
  return Object.fromEntries(Object.entries(c).filter(([k]) => !(k in PLANO)));
}
/** Dados novos do Multbovinos valem mais que o plano, até o lote embarcar. */
export function soMultbovinos(antes: Lote, depois: Lote): boolean {
  if (antes.embarcadoEm) return false;
  return !!depois.multbovinos && (antes.multbovinos?.em !== depois.multbovinos.em || (antes.cabecas !== depois.cabecas && depois.cabecas === depois.multbovinos.cabecas));
}
