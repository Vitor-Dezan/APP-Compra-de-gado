/**
 * Estimativa do aparte na fazenda e do mês de venda.
 *
 * Aparte como na fazenda: separa por sexo e raça e, dentro de cada grupo, faz
 * poucos lotes grandes, do mais pesado ao mais leve (250 cab. = 125 pesados e
 * 125 leves). Peso de CHEGADA = peso da origem × (1 − quebra da fazenda).
 * Cada baia passa pelo mesmo motor da calculadora com o seu peso médio: baia
 * pesada fica menos dias, baia leve fica mais. Daí saem a data de abate, o
 * contrato da B3 daquele mês, as @ a vender e o preço de equilíbrio.
 */
import { BASE_PADRAO, calcular, type BasePremissas, type ResultadoCalculo, type SexoCalculadora } from '../precificacao/motor';
import { animaisAtivos, arrobas } from './calculos';
import { CATEGORIAS_GTA, RACAS } from './cadastros-padrao';
import { dataAbate, dataEntrada } from './cotacao';
import { contratoB3, somarDias, type ContratoB3 } from './datas';
import { categoriaCalculadora, sexoCalculadora } from './ponte-calculadora';
import type { AnimalPesado, ItemOportunidade, Oportunidade, ParametrosAparte } from './tipos';
import { visaoOportunidade } from './visao-oportunidade';

export const APARTE_PADRAO: ParametrosAparte = { cabecasPorBaia: 150, diferencaKg: 30 };
/** tamanho do contrato futuro de boi gordo (BGI) na B3, em @ líquidas */
export const ARROBAS_POR_CONTRATO = 330;

export interface AnimalDaLinha {
  item: ItemOportunidade;
  /** vazio = animal ainda não pesado (entra com o peso médio da linha) */
  animal?: AnimalPesado;
  pesoOrigemKg: number;
}

/**
 * Liga cada animal pesado à linha da oportunidade (categoria e carga), de onde
 * vêm raça, RC e R$/@. O que falta pesar entra com o peso médio da linha.
 */
export function animaisPorLinha(op: Pick<Oportunidade, 'itens'>, animais: AnimalPesado[]): AnimalDaLinha[] {
  const livres = [...animaisAtivos(animais)];
  const saida: AnimalDaLinha[] = [];
  const serve = (i: ItemOportunidade, a: AnimalPesado) => a.categoriaGTA === i.categoriaGTA && (i.carga == null || i.carga === a.carga);
  const medias = op.itens.map((i) => {
    const m = livres.filter((a) => serve(i, a));
    return m.length ? m.reduce((s, a) => s + a.pesoVivoKg, 0) / m.length : (i.pesoMedioEstimadoKg ?? 0);
  });
  op.itens.forEach((item, k) => {
    let n = 0;
    for (let j = 0; j < livres.length && n < item.quantidade;) {
      if (serve(item, livres[j])) {
        const [animal] = livres.splice(j, 1);
        saida.push({ item, animal, pesoOrigemKg: animal.pesoVivoKg });
        n++;
      } else j++;
    }
    for (; n < item.quantidade; n++) saida.push({ item, pesoOrigemKg: medias[k] });
  });
  return saida;
}

export interface LoteAparte {
  numero: number;
  sexo: SexoCalculadora;
  /** código da raça */
  raca: string;
  cabecas: number;
  /** pesos de chegada estimados (kg) */
  pesoMin: number;
  pesoMax: number;
  pesoMedio: number;
  desvio: number;
  /** cabeças sem pesagem individual (entraram pela média) */
  estimados: number;
  ids: { idUsual: string; pesoChegadaKg: number }[];
  resultado: ResultadoCalculo;
  dataAbate: string;
  contrato: ContratoB3;
  arrobasAbate: number;
  /** custo da compra do lote: animais + SENAR + comissão + frete + outros */
  custoCompra: number;
  custoProducao: number;
  juros: number;
}

export interface MesVenda {
  contrato: ContratoB3;
  primeira: string;
  ultima: string;
  lotes: number[];
  cabecas: number;
  arrobasAbate: number;
  /** @ do mês ÷ 330 */
  contratos: number;
  precoB3: number;
  receitaLiquida: number;
  custo: number;
  juros: number;
  /** sem juros, mesma base da meta da calculadora */
  lucro: number;
  margem: number;
  /** preço da B3 que paga todos os custos (sem e com juros) */
  equilibrio: number;
  equilibrioComJuros: number;
}

export interface EstimativaAparte {
  dataEntrada: string;
  quebra: number;
  cabecas: number;
  estimados: number;
  /** animais sem peso nenhum informado: ficam fora da estimativa */
  semPeso: number;
  lotes: LoteAparte[];
  /** menor quantidade de apartes possível: um por sexo e raça */
  minimoLotes: number;
  meses: MesVenda[];
}

/**
 * Reparte a quantidade de apartes escolhida entre os grupos de sexo e raça:
 * um para cada e o resto, um a um, para o grupo com os lotes maiores.
 */
export function distribuirLotes(tamanhos: number[], total: number): number[] {
  const k = tamanhos.map(() => 1);
  for (let falta = Math.floor(total) - k.length; falta > 0; falta--) {
    let maior = -1;
    tamanhos.forEach((n, i) => { if (n > k[i] && (maior < 0 || n / k[i] > tamanhos[maior] / k[maior])) maior = i; });
    if (maior < 0) break; // já tem um animal por lote
    k[maior]++;
  }
  return k;
}

/** Grupo que cabe numa baia só é dividido se cada lote ficar com pelo menos 1/3 da baia. */
const OCUPACAO_MINIMA = 1 / 3;

/**
 * Lotes do mais pesado para o mais leve, com quantidades parecidas. A lotação
 * define quantos lotes são. Grupo que cabe numa baia só vira pesado + leve
 * quando a MÉDIA dos dois difere pelo menos `diferencaKg` e nenhum fica pequeno.
 * Animal muito leve ou muito pesado fica no lote mais próximo, sem baia própria.
 * Com `quantidade`, faz exatamente essa quantidade de lotes, mesmo acima da lotação.
 */
export function formarBaias<T extends { peso: number }>(animais: T[], p: ParametrosAparte, quantidade?: number): T[][] {
  const n = animais.length;
  if (!n) return [];
  const cab = Math.max(1, Math.floor(p.cabecasPorBaia));
  const ordem = [...animais].sort((x, y) => y.peso - x.peso);
  // a sobra da divisão vai para os lotes mais leves
  const dividir = (k: number) => Array.from({ length: k }, (_, i) => ordem.slice(Math.floor((i * n) / k), Math.floor(((i + 1) * n) / k)));
  const media = (l: T[]) => l.reduce((s, a) => s + a.peso, 0) / l.length;
  if (quantidade) return dividir(Math.min(n, Math.max(1, Math.floor(quantidade))));
  if (n > cab) return dividir(Math.ceil(n / cab));
  const [pesado, leve] = dividir(2);
  const separa = pesado.length >= Math.max(1, cab * OCUPACAO_MINIMA) && media(pesado) - media(leve) >= p.diferencaKg - 1e-9;
  return separa ? [pesado, leve] : [ordem];
}

export function estimarAparte(p: {
  op: Oportunidade;
  animais: AnimalPesado[];
  dataEmbarque: string;
  /** entrada real, quando o desembarque já aconteceu */
  dataEntradaReal?: string;
  parametros?: ParametrosAparte;
  /** preço da B3 por mês de abate; sem ele, o da oportunidade */
  precosB3?: Record<string, number>;
  base?: BasePremissas;
}): EstimativaAparte {
  const B = p.base ?? BASE_PADRAO;
  const { op } = p;
  const param = p.parametros ?? APARTE_PADRAO;
  const quebra = B.fazendas[op.fazendaId]?.quebra ?? 0;
  const v = visaoOportunidade(op, p.animais, B);
  const ind = v.indicadores;
  // SENAR, comissão, frete e outros custos rateados por @ comprada
  const extraPorArroba = ind.totalArrobas ? (ind.custoTotalReal - ind.valorAnimais) / ind.totalArrobas : 0;

  const todos = animaisPorLinha(op, p.animais);
  const comPeso = todos.filter((a) => a.pesoOrigemKg > 0);
  const grupos = new Map<string, (AnimalDaLinha & { peso: number; sexo: SexoCalculadora })[]>();
  for (const a of comPeso) {
    const cat = CATEGORIAS_GTA.find((c) => c.codigo === a.item.categoriaGTA);
    const raca = RACAS.find((r) => r.codigo === a.item.raca);
    if (!cat || !raca || !categoriaCalculadora(cat, raca, a.item.castrado)) continue;
    const sexo = sexoCalculadora(cat, a.item.castrado);
    const k = sexo + '|' + a.item.raca;
    const g = grupos.get(k) ?? [];
    g.push({ ...a, sexo, peso: a.pesoOrigemKg * (1 - quebra) });
    grupos.set(k, g);
  }

  const lotes: LoteAparte[] = [];
  const gs = [...grupos.values()];
  const escolhidos = param.quantidadeLotes ? distribuirLotes(gs.map((g) => g.length), param.quantidadeLotes) : [];
  for (const [k, g] of gs.entries()) {
    for (const baia of formarBaias(g, param, escolhidos[k])) {
      const { item, sexo } = baia[0];
      const raca = RACAS.find((r) => r.codigo === item.raca);
      const cat = CATEGORIAS_GTA.find((c) => c.codigo === item.categoriaGTA);
      const regra = raca && cat ? categoriaCalculadora(cat, raca, item.castrado) : null;
      if (!raca || !regra) continue;
      const n = baia.length;
      const pesoMedio = baia.reduce((s, a) => s + a.peso, 0) / n;
      const origem = baia.reduce((s, a) => s + a.pesoOrigemKg, 0) / n;
      const resultado = calcular(B, {
        fazenda: op.fazendaId, regra, arroba: origem / B.geral.kgArroba, b3: op.precoB3 ?? 0,
        agio: B.racas[raca.racaCalculadora]?.agio ?? 0, comissao: 0, km: 0, cab: 0,
      });
      if (!resultado) continue;
      const abate = p.dataEntradaReal ? somarDias(p.dataEntradaReal, resultado.dias) : dataAbate(p.dataEmbarque, resultado.dias, B);
      let valorAnimais = 0;
      let arrobasCompra = 0;
      for (const a of baia) {
        const arr = arrobas(a.pesoOrigemKg, a.item.rc);
        arrobasCompra += arr;
        valorAnimais += arr * (a.item.valorArrobaNegociado ?? 0);
      }
      lotes.push({
        numero: 0,
        sexo,
        raca: item.raca,
        cabecas: n,
        pesoMin: baia[n - 1].peso,
        pesoMax: baia[0].peso,
        pesoMedio,
        desvio: Math.sqrt(baia.reduce((s, a) => s + (a.peso - pesoMedio) ** 2, 0) / n),
        estimados: baia.filter((a) => !a.animal).length,
        ids: baia.filter((a) => a.animal).map((a) => ({ idUsual: a.animal!.idUsual, pesoChegadaKg: a.peso })),
        resultado,
        dataAbate: abate,
        contrato: contratoB3(abate),
        arrobasAbate: resultado.arrobaAbate * n,
        custoCompra: valorAnimais + extraPorArroba * arrobasCompra,
        custoProducao: resultado.custoProducao * n,
        juros: valorAnimais * (Math.pow(1 + resultado.jurosMes, resultado.dias / (B.geral.diasMes || 30.4)) - 1),
      });
    }
  }
  // quem sai primeiro aparece primeiro
  lotes.sort((a, b) => a.dataAbate.localeCompare(b.dataAbate) || b.pesoMedio - a.pesoMedio);
  lotes.forEach((l, k) => { l.numero = k + 1; });

  const meses: MesVenda[] = [];
  for (const mes of [...new Set(lotes.map((l) => l.contrato.mes))]) {
    const ls = lotes.filter((l) => l.contrato.mes === mes);
    const soma = (f: (l: LoteAparte) => number) => ls.reduce((s, l) => s + f(l), 0);
    const precoB3 = p.precosB3?.[mes] ?? op.precoB3 ?? 0;
    // R$ líquidos por R$ 1,00 de B3: @ × (1 + ágio) × (1 − imposto)
    const fator = soma((l) => l.arrobasAbate * (1 + l.resultado.agio) * (1 - l.resultado.impostoPct));
    const receitaLiquida = fator * precoB3;
    const custo = soma((l) => l.custoCompra + l.custoProducao);
    const juros = soma((l) => l.juros);
    const arrobasAbate = soma((l) => l.arrobasAbate);
    meses.push({
      contrato: ls[0].contrato,
      primeira: ls[0].dataAbate,
      ultima: ls[ls.length - 1].dataAbate,
      lotes: ls.map((l) => l.numero),
      cabecas: soma((l) => l.cabecas),
      arrobasAbate,
      contratos: arrobasAbate / ARROBAS_POR_CONTRATO,
      precoB3,
      receitaLiquida,
      custo,
      juros,
      lucro: receitaLiquida - custo,
      margem: receitaLiquida ? (receitaLiquida - custo) / receitaLiquida : 0,
      equilibrio: fator ? custo / fator : 0,
      equilibrioComJuros: fator ? (custo + juros) / fator : 0,
    });
  }

  return {
    dataEntrada: p.dataEntradaReal ?? dataEntrada(p.dataEmbarque, B),
    quebra,
    cabecas: comPeso.length,
    estimados: comPeso.filter((a) => !a.animal).length,
    semPeso: todos.length - comPeso.length,
    lotes,
    minimoLotes: gs.length,
    meses,
  };
}
