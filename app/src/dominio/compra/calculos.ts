/**
 * Cálculos da compra: arrobas, valores por linha, SENAR, indicadores da
 * oportunidade, comissão e frete. Funções puras: recebem os dados e devolvem
 * o resultado, então qualquer alteração (valor da @, pesos, linhas) recalcula tudo.
 */
import type { AnimalPesado, ItemOportunidade, Oportunidade, TipoComissao } from './tipos';

/** SENAR: 0,20% sobre o valor dos animais, calculado linha a linha (pedido SAP). */
export const ALIQUOTA_SENAR = 0.002;
/** kg de carcaça por arroba */
export const KG_POR_ARROBA_CARCACA = 15;

/** arredonda para centavos (meio para longe do zero, como o ROUND do Excel) */
export function arred2(x: number): number {
  const s = x < 0 ? -1 : 1;
  return (s * Math.round(Math.abs(x) * 100 + 1e-9)) / 100;
}

/** peso líquido (kg) = peso vivo × RC */
export function pesoLiquidoKg(pesoVivoKg: number, rc: number): number {
  return pesoVivoKg * rc;
}

/** arrobas = peso vivo × RC ÷ 15 */
export function arrobas(pesoVivoKg: number, rc: number): number {
  return pesoLiquidoKg(pesoVivoKg, rc) / KG_POR_ARROBA_CARCACA;
}

export function animaisAtivos(animais: AnimalPesado[]): AnimalPesado[] {
  return animais.filter((a) => !a.excluido);
}

/** Totais do mapa de pesagem (o RC vem da oportunidade). */
export function totaisMapa(animais: AnimalPesado[], rc: number) {
  const ativos = animaisAtivos(animais);
  const pesoVivoTotal = ativos.reduce((s, a) => s + a.pesoVivoKg, 0);
  const cabecas = ativos.length;
  const porCarga = new Map<number, number>();
  const porCategoria = new Map<string, number>();
  for (const a of ativos) {
    porCarga.set(a.carga, (porCarga.get(a.carga) ?? 0) + 1);
    porCategoria.set(a.categoriaGTA, (porCategoria.get(a.categoriaGTA) ?? 0) + 1);
  }
  return {
    cabecas,
    pesoVivoTotal,
    pesoMedio: cabecas ? pesoVivoTotal / cabecas : 0,
    totalArrobas: arrobas(pesoVivoTotal, rc),
    porCarga,
    porCategoria,
  };
}

/** Animais pesados que correspondem a uma linha (mesma categoria e, se informada, mesma carga). */
export function animaisDaLinha(item: ItemOportunidade, animais: AnimalPesado[]): AnimalPesado[] {
  return animaisAtivos(animais).filter(
    (a) => a.categoriaGTA === item.categoriaGTA && (item.carga == null || a.carga === item.carga),
  );
}

export interface CalculoLinha {
  itemId: string;
  quantidade: number;
  /** peso vivo médio usado (real, se pesado; senão o estimado) */
  pesoMedioKg: number;
  pesoVivoTotal: number;
  arrobas: number;
  arrobaMedia: number;
  valorArroba: number;
  valor: number;
  valorPorAnimal: number;
  senar: number;
  /** true se usou peso real do mapa de pesagem */
  pesado: boolean;
}

/**
 * Calcula uma linha. Depois da pesagem, usa o peso médio real dos animais
 * daquela categoria/carga; antes, o peso médio estimado da linha.
 */
export function calcularLinha(item: ItemOportunidade, animais: AnimalPesado[]): CalculoLinha {
  const doMapa = animaisDaLinha(item, animais);
  const pesado = doMapa.length > 0;
  const pesoMedioKg = pesado
    ? doMapa.reduce((s, a) => s + a.pesoVivoKg, 0) / doMapa.length
    : (item.pesoMedioEstimadoKg ?? 0);
  const pesoVivoTotal = pesoMedioKg * item.quantidade;
  const arr = arrobas(pesoVivoTotal, item.rc);
  const valorArroba = item.valorArrobaNegociado ?? 0;
  const valor = arred2(arr * valorArroba);
  return {
    itemId: item.id,
    quantidade: item.quantidade,
    pesoMedioKg,
    pesoVivoTotal,
    arrobas: arr,
    arrobaMedia: item.quantidade ? arr / item.quantidade : 0,
    valorArroba,
    valor,
    valorPorAnimal: item.quantidade ? valor / item.quantidade : 0,
    senar: arred2(valor * ALIQUOTA_SENAR),
    pesado,
  };
}

export interface IndicadoresCompra {
  cabecas: number;
  totalArrobas: number;
  /** Peso Médio Arrobas = total de @ ÷ cabeças */
  pesoMedioArrobas: number;
  valorAnimais: number;
  valorPorAnimal: number;
  /** Média Valor Negociado = valor total dos animais ÷ total de @ */
  mediaValorNegociado: number;
  senarTotal: number;
  comissaoTotal: number;
  comissaoPorCabeca: number;
  freteTotal: number;
  fretePorCabeca: number;
  fretePorArroba: number;
  outrosCustos: number;
  /** true se o SENAR entrou no custo total real */
  senarNoCusto: boolean;
  /** custo total real = animais (@) + SENAR + comissão + frete + outros custos */
  custoTotalReal: number;
  /** Valor Total da Arroba = custo total real ÷ total de @ */
  valorTotalArroba: number;
}

/**
 * Como a comissão foi informada. Oportunidades antigas vindas da calculadora
 * ficaram gravadas como 'total' só com o R$/@ preenchido: valem como 'arroba'.
 */
export function tipoComissao(op: Pick<Oportunidade, 'comissaoTipo' | 'comissaoTotal' | 'comissaoPorArroba'>): TipoComissao {
  if (op.comissaoTipo && op.comissaoTipo !== 'total') return op.comissaoTipo;
  return op.comissaoTotal == null && op.comissaoPorArroba != null ? 'arroba' : 'total';
}

/**
 * Indicadores (cards) da oportunidade. Recebe os totais já somados para que a
 * mesma função sirva para dados calculados a partir do mapa ou informados.
 */
export function indicadores(p: {
  cabecas: number;
  totalArrobas: number;
  valorAnimais: number;
  senarTotal?: number;
  comissaoTotal?: number;
  comissaoPorArroba?: number;
  comissaoPorCabeca?: number;
  /** fração do valor dos animais (0,02 = 2%) */
  comissaoPercentual?: number;
  freteTotal?: number;
  outrosCustos?: number;
  /** o SENAR é custo nosso (resposta do usuário); false reproduz o AgriX */
  senarNoCusto?: boolean;
}): IndicadoresCompra {
  const { cabecas, totalArrobas, valorAnimais } = p;
  const comissaoTotal =
    p.comissaoTotal ??
    (p.comissaoPorCabeca != null ? arred2(p.comissaoPorCabeca * cabecas)
      : p.comissaoPercentual != null ? arred2(p.comissaoPercentual * valorAnimais)
      : p.comissaoPorArroba != null ? arred2(p.comissaoPorArroba * totalArrobas)
      : 0);
  const freteTotal = p.freteTotal ?? 0;
  const outrosCustos = p.outrosCustos ?? 0;
  const senarTotal = p.senarTotal ?? 0;
  const senarNoCusto = p.senarNoCusto ?? true;
  const custoTotalReal = arred2(
    valorAnimais + (senarNoCusto ? senarTotal : 0) + comissaoTotal + freteTotal + outrosCustos,
  );
  return {
    cabecas,
    totalArrobas,
    pesoMedioArrobas: cabecas ? totalArrobas / cabecas : 0,
    valorAnimais,
    valorPorAnimal: cabecas ? valorAnimais / cabecas : 0,
    mediaValorNegociado: totalArrobas ? valorAnimais / totalArrobas : 0,
    senarTotal,
    comissaoTotal,
    comissaoPorCabeca: cabecas ? comissaoTotal / cabecas : 0,
    freteTotal,
    fretePorCabeca: cabecas ? freteTotal / cabecas : 0,
    fretePorArroba: totalArrobas ? freteTotal / totalArrobas : 0,
    outrosCustos,
    senarNoCusto,
    custoTotalReal,
    valorTotalArroba: totalArrobas ? custoTotalReal / totalArrobas : 0,
  };
}

/** Calcula todas as linhas e os indicadores de uma oportunidade. */
export function calcularOportunidade(op: Oportunidade, animais: AnimalPesado[]) {
  const linhas = op.itens.map((i) => calcularLinha(i, animais));
  const cabecas = linhas.reduce((s, l) => s + l.quantidade, 0);
  const totalArrobas = linhas.reduce((s, l) => s + l.arrobas, 0);
  const valorAnimais = arred2(linhas.reduce((s, l) => s + l.valor, 0));
  const senarTotal = arred2(linhas.reduce((s, l) => s + l.senar, 0));
  const tipo = tipoComissao(op);
  return {
    linhas,
    indicadores: indicadores({
      cabecas,
      totalArrobas,
      valorAnimais,
      senarTotal,
      // só o valor do tipo escolhido (por cabeça, por @ e % recalculam com a quantidade e o valor)
      ...(tipo === 'cabeca' ? { comissaoPorCabeca: op.comissaoPorCabeca ?? 0 }
        : tipo === 'percentual' ? { comissaoPercentual: op.comissaoPercentual ?? 0 }
        : tipo === 'arroba' ? { comissaoPorArroba: op.comissaoPorArroba ?? 0 }
        : { comissaoTotal: op.comissaoTotal }),
      freteTotal: op.freteTotal,
      outrosCustos: op.outrosCustos,
    }),
  };
}

/** Sugestão do próximo ID usual: último número + 1, mantendo zeros à esquerda. */
export function proximoIdUsual(animais: AnimalPesado[], inicial = '1'): string {
  const ativos = animaisAtivos(animais);
  if (!ativos.length) return inicial;
  const ultimo = ativos[ativos.length - 1].idUsual;
  const m = /^(.*?)(\d+)$/.exec(ultimo);
  if (!m) return ultimo + '-1';
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return m[1] + n;
}

/** Parcelas pela condição de pagamento do SAP (dias a partir da data base). */
export function gerarParcelas(valorTotal: number, parcelasDias: number[], dataBase: string) {
  const n = parcelasDias.length || 1;
  const base = arred2(valorTotal / n);
  return (parcelasDias.length ? parcelasDias : [0]).map((dias, idx) => {
    const [a, m, d] = dataBase.split('-').map(Number);
    const dt = new Date(Date.UTC(a, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + dias);
    // a última parcela absorve a diferença de centavos
    const valor = idx === n - 1 ? arred2(valorTotal - base * (n - 1)) : base;
    return { numero: idx + 1, vencimento: dt.toISOString().slice(0, 10), valor };
  });
}
