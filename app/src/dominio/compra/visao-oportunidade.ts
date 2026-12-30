/**
 * Tudo o que a tela da oportunidade mostra, calculado de uma vez a partir dos
 * dados atuais. Como é recalculado a cada alteração, mudar o valor da @
 * (antes ou depois da pesagem) atualiza linhas, SENAR, cards e margem.
 */
import { BASE_PADRAO, cabecasPadrao, type BasePremissas } from '../precificacao/motor';
import { calcularOportunidade, tipoComissao, type CalculoLinha, type IndicadoresCompra } from './calculos';
import { CATEGORIAS_GTA, RACAS } from './cadastros-padrao';
import { cotarLinha, type CotacaoLinha } from './ponte-calculadora';
import type { AnimalPesado, ItemOportunidade, Oportunidade } from './tipos';
import { validarLinhasContraPesagem, type ErroValidacao } from './validacoes';

export interface LinhaVisao {
  calculo: CalculoLinha;
  cotacao: CotacaoLinha;
  /** @ de compra no conceito da calculadora (peso vivo ÷ 30) */
  arrobaCalculadora: number;
}

export interface VisaoOportunidade {
  linhas: LinhaVisao[];
  indicadores: IndicadoresCompra;
  acimaDoMaximo: boolean;
  /** comissão em R$/@ usada na calculadora */
  comissaoPorArrobaCalculadora: number;
}

/** Várias cotações em uma oportunidade: cada categoria abate em um mês e tem o seu preço da B3, o da linha. */
export const precoB3DaLinha = (op: Pick<Oportunidade, 'cotacaoIds' | 'precoB3'>, item: Pick<ItemOportunidade, 'valorArrobaReferencia'>) =>
  ((op.cotacaoIds?.length ?? 0) > 1 && item.valorArrobaReferencia ? item.valorArrobaReferencia : op.precoB3);

export function visaoOportunidade(
  op: Oportunidade,
  animais: AnimalPesado[] = [],
  B: BasePremissas = BASE_PADRAO,
): VisaoOportunidade {
  const { linhas, indicadores } = calcularOportunidade(op, animais);
  const comissaoPorArrobaCalculadora =
    (tipoComissao(op) === 'arroba' ? op.comissaoPorArroba : undefined) ??
    (indicadores.comissaoTotal && indicadores.totalArrobas ? indicadores.comissaoTotal / indicadores.totalArrobas : 0);

  const visoes = op.itens.map((item, idx) => {
    const calculo = linhas[idx];
    const arrobaCalculadora = calculo.pesoMedioKg / B.geral.kgArroba;
    const cat = CATEGORIAS_GTA.find((c) => c.codigo === item.categoriaGTA);
    const raca = RACAS.find((r) => r.codigo === item.raca);
    const cotacao: CotacaoLinha =
      cat && raca
        ? cotarLinha(B, item, arrobaCalculadora, cat, raca, {
            fazendaId: op.fazendaId,
            precoB3: precoB3DaLinha(op, item) ?? 0,
            comissaoPorArroba: comissaoPorArrobaCalculadora,
            distanciaKm: op.distanciaKm ?? 0,
            cabecasPorCarreta: arrobaCalculadora > 0 ? cabecasPadrao(B, arrobaCalculadora) : 0,
          })
        : { categoria: null, resultado: null, valorMaximo: null, margemComNegociado: null, margemComReferencia: null, acimaDoMaximo: false };
    return { calculo, cotacao, arrobaCalculadora };
  });

  return {
    linhas: visoes,
    indicadores,
    acimaDoMaximo: visoes.some((v) => v.cotacao.acimaDoMaximo),
    comissaoPorArrobaCalculadora,
  };
}

/** Campos mínimos para gravar a oportunidade (nada obrigatório que a operação não usa). */
export function validarOportunidade(op: Oportunidade): ErroValidacao[] {
  const e: ErroValidacao[] = [];
  if (!op.fornecedorBP) e.push({ campo: 'fornecedorBP', mensagem: 'Escolha o fornecedor.' });
  if (!op.fazendaId) e.push({ campo: 'fazendaId', mensagem: 'Escolha a fazenda de destino.' });
  if (!op.itens.length) e.push({ campo: 'itens', mensagem: 'A oportunidade precisa de ao menos uma linha.' });
  op.itens.forEach((i, k) => {
    if (!(i.quantidade > 0)) e.push({ campo: `itens.${k}.quantidade`, mensagem: `Linha ${k + 1}: informe a quantidade.` });
    if (!(i.rc > 0 && i.rc <= 1)) e.push({ campo: `itens.${k}.rc`, mensagem: `Linha ${k + 1}: RC entre 1% e 100%.` });
    const cat = CATEGORIAS_GTA.find((c) => c.codigo === i.categoriaGTA);
    if (i.castrado && cat?.sexo === 'F')
      e.push({ campo: `itens.${k}.castrado`, mensagem: `Linha ${k + 1}: fêmea não pode ser castrado.` });
  });
  if (op.compraNegociada === false && !op.motivoReprovacao?.trim())
    e.push({ campo: 'motivoReprovacao', mensagem: 'Informe o motivo de a compra não ter sido negociada.' });
  return e;
}

/** A aprovação do Gestor vale enquanto nenhuma linha acima do máximo tiver subido de valor. */
export function aprovacaoGestorValida(op: Oportunidade, v: VisaoOportunidade): boolean {
  const ap = op.aprovacaoGestor;
  return v.linhas.every((l, k) => {
    if (!l.cotacao.acimaDoMaximo) return true;
    const aprovado = ap?.valores[op.itens[k].id];
    return aprovado != null && (op.itens[k].valorArrobaNegociado ?? 0) <= aprovado;
  });
}

/**
 * O que impede marcar "Compra Negociada = Sim".
 * Com mapa de pesagem: a soma das linhas tem que bater com os animais pesados.
 */
export function bloqueiosCompraNegociada(
  op: Oportunidade,
  v: VisaoOportunidade,
  animais: AnimalPesado[] = [],
): ErroValidacao[] {
  return [...validarOportunidade({ ...op, compraNegociada: true }), ...pendenciasDosItens(op, v, animais)];
}

/** O que falta nas linhas (valor, pesagem, aprovação). Vale ao marcar "Sim" e ao finalizar a negociação. */
export function pendenciasDosItens(op: Oportunidade, v: VisaoOportunidade, animais: AnimalPesado[] = []): ErroValidacao[] {
  const b: ErroValidacao[] = [];
  const sem = op.itens.findIndex((i) => !(i.valorArrobaNegociado != null && i.valorArrobaNegociado > 0));
  if (sem >= 0) b.push({ campo: `itens.${sem}.valorArrobaNegociado`, mensagem: 'Informe o valor da @ negociado em todas as linhas.' });
  if (animais.some((a) => !a.excluido)) b.push(...validarLinhasContraPesagem(op.itens, animais));
  if (v.acimaDoMaximo && !aprovacaoGestorValida(op, v))
    b.push({ campo: 'aprovacaoGestor', mensagem: 'Há linha com R$/@ acima do máximo da calculadora: precisa da aprovação do Gestor.' });
  return b;
}
