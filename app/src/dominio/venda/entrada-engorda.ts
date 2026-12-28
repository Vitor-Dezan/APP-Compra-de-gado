/** Programação da entrada na engorda: quem sai da recria, quando e com que peso. */
import { diasEntre, somarDias } from '../compra/datas';
import { cabecasDoLote, contaLote, loteDaPosicao, type ContaLote, type Lote, type Posicao } from './plataforma';

/** diferença de peso que ainda conta como "no peso" */
export const FOLGA_PESO_KG = 10;
/** depois disso, uma entrada que ninguém confirmou deixa de ser cobrada */
export const DIAS_PARA_CONFIRMAR = 30;
/** até esta quantidade, com a data vencida, é sobra de lote antigo (enfermaria): conta como já na engorda */
export const CABECAS_SOBRA = 10;
/** o ganho medido só vale com pelo menos este tempo entre a recepção e a última pesagem */
const DIAS_MINIMOS_GPD = 30;

export interface Entrada {
  l: Lote;
  c: ContaLote;
  data: string;
  pesoPlanoKg: number;
  /** peso no dia da entrada, pela última pesagem e pelo ganho medido no Multbovinos */
  pesoEstimadoKg?: number;
  gmdUsado?: number;
  /** quando chega ao peso planejado, no ritmo de hoje */
  chegaAoPesoEm?: string;
  abaixo: boolean;
  /** `confirmar`: a data já passou e nenhuma pesagem mostra a entrada */
  situacao: 'prevista' | 'confirmar';
  /** compra que ainda não tem lote finalidade */
  posicao?: Posicao;
}

function pesoNoDia(l: Lote, data: string, pesoPlanoKg: number): Pick<Entrada, 'pesoEstimadoKg' | 'gmdUsado' | 'chegaAoPesoEm' | 'abaixo'> {
  const r = l.multbovinos;
  if (!r?.ultimoPesoKg || !r.dataUltimoPeso) return { abaixo: false };
  const medido = r.gpd && r.gpd > 0 && r.gpd < 3 && r.dataEntrada && diasEntre(r.dataEntrada, r.dataUltimoPeso) >= DIAS_MINIMOS_GPD ? r.gpd : undefined;
  const gmd = medido ?? l.recria?.gmd;
  if (!gmd || !(gmd > 0)) return { abaixo: false };
  const pesoEstimadoKg = r.ultimoPesoKg + gmd * Math.max(0, diasEntre(r.dataUltimoPeso, data));
  const falta = pesoPlanoKg - r.ultimoPesoKg;
  return { pesoEstimadoKg, gmdUsado: gmd, abaixo: pesoEstimadoKg < pesoPlanoKg - FOLGA_PESO_KG, chegaAoPesoEm: somarDias(r.dataUltimoPeso, falta > 0 ? Math.ceil(falta / gmd) : 0) };
}

/** Lotes (e compras sem lote) que ainda vão entrar na engorda, por data. */
export function entradasNaEngorda(lotes: Lote[], semLote: Posicao[], hoje: string): Entrada[] {
  const saida: Entrada[] = [];
  for (const l of lotes) {
    if (l.embarcadoEm || l.terminacaoConfirmada) continue;
    if (l.engordaData && l.engordaPesoKg) {
      const pesada = (l.multbovinos?.pesagens ?? []).some((p, k) => k > 0 && p.data === l.engordaData) || l.multbovinos?.dataUltimoPeso === l.engordaData;
      if (l.engordaData <= hoje && (!l.recria || pesada || diasEntre(l.engordaData, hoje) > DIAS_PARA_CONFIRMAR)) continue;
    } else if (!l.recria) continue;
    const c = contaLote(l);
    const data = c.dataEntradaEngorda;
    if (data < hoje && c.cabecasVenda <= CABECAS_SOBRA) continue;
    saida.push({ l, c, data, pesoPlanoKg: c.pesoEntradaEngordaKg, situacao: data < hoje ? 'confirmar' : 'prevista', ...pesoNoDia(l, data, c.pesoEntradaEngordaKg) });
  }
  for (const p of semLote) {
    if (!p.premissas) continue;
    const l = { ...loteDaPosicao(p), id: p.id, nome: p.fornecedor ?? p.pedido ?? 'Compra' } as Lote;
    const c = contaLote(l);
    if (c.dataEntradaEngorda < hoje) continue;
    saida.push({ l, c, data: c.dataEntradaEngorda, pesoPlanoKg: c.pesoEntradaEngordaKg, situacao: 'prevista', abaixo: false, posicao: p });
  }
  return saida.sort((a, b) => a.data.localeCompare(b.data) || a.l.nome.localeCompare(b.l.nome, 'pt-BR', { numeric: true }));
}

export interface MesEngorda { mes: string; entram: number; embarcam: number; noFim: number }

/** Animais na engorda em cada mês. O que está atrasado conta no mês atual. */
export function engordaPorMes(lotes: Lote[], entradas: Entrada[], hoje: string, meses = 12): { hoje: number; meses: MesEngorda[] } {
  const atual = hoje.slice(0, 7);
  const doMes = (data: string) => (data.slice(0, 7) < atual ? atual : data.slice(0, 7));
  const vaoEntrar = new Set(entradas.map((e) => e.l.id));
  const dentro = lotes.filter((l) => !l.embarcadoEm && !vaoEntrar.has(l.id));
  const agora = dentro.reduce((s, l) => s + cabecasDoLote(l), 0);
  const m = new Map<string, MesEngorda>();
  const pega = (mes: string) => m.get(mes) ?? m.set(mes, { mes, entram: 0, embarcam: 0, noFim: 0 }).get(mes)!;
  for (const e of entradas) { pega(doMes(e.data)).entram += e.c.cabecasVenda; pega(doMes(e.c.dataEmbarque)).embarcam += e.c.cabecasVenda; }
  for (const l of dentro) pega(doMes(contaLote(l).dataEmbarque)).embarcam += cabecasDoLote(l);
  const ultimo = [...m.keys()].sort().at(-1) ?? atual;
  const lista: MesEngorda[] = [];
  let saldo = agora;
  for (let mes = atual; mes <= ultimo && lista.length < meses; mes = somarDias(`${mes}-28`, 5).slice(0, 7)) {
    const x = pega(mes);
    saldo += x.entram - x.embarcam;
    lista.push({ ...x, noFim: saldo });
  }
  return { hoje: agora, meses: lista };
}

/**
 * Muda só a data: o peso planejado de entrada continua o mesmo, então o GMD da
 * recria se ajusta. O embarque projetado anda junto.
 */
export function comNovaEntrada(l: Lote, data: string): Lote {
  if (!/^20\d\d-\d\d-\d\d$/.test(data)) throw new Error('Informe a data de entrada na engorda.');
  if (l.engordaData && l.engordaPesoKg) {
    if (l.recria && data <= l.recria.data) throw new Error('A entrada na engorda é depois da entrada na recria.');
    return { ...l, engordaData: data };
  }
  const r = l.recria;
  if (!r) throw new Error('Este lote não tem recria planejada.');
  const dias = diasEntre(r.data, data);
  if (dias <= 0) throw new Error('A entrada na engorda é depois da entrada na recria.');
  const gmd = Math.round(((r.gmd * r.dias) / dias) * 1e4) / 1e4;
  if (!(gmd < 3)) throw new Error('Não dá tempo de chegar ao peso planejado nessa data. Ajuste o peso no lote.');
  return { ...l, recria: { ...r, dias, gmd } };
}
