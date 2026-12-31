/**
 * Lote do Multbovinos que ninguém cadastrou ainda: aparece com o plano que a
 * calculadora faria para ele, refeito a cada relatório. Só vira registro da
 * plataforma quando alguém altera alguma coisa nele.
 */
import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';
import { RACAS } from '../compra/cadastros-padrao';
import { diasEntre, somarDias } from '../compra/datas';
import { BASE_PADRAO, calcular, regraDe, type BasePremissas } from '../precificacao/motor';
import { loteDaPosicao, nomesDeLote, normalizarLote, premissasDe, sisbovDoLote, type Lote, type Posicao } from './plataforma';

const arred = (n: number, casas: number) => Math.round(n * 10 ** casas) / 10 ** casas;
export const idLoteCalculado = (nome: string) => `mb-${nome.replace(/[^A-Z0-9]+/gi, '-')}`;
const racaDaCalculadora = (raca: string) => RACAS.find((r) => r.descricao === raca.trim().toUpperCase())?.racaCalculadora;
/** Só o Angus macho muda de categoria na calculadora quando é castrado. */
export function castracaoMuda(raca: string, sexo: string): boolean {
  const r = racaDaCalculadora(raca) ?? (/angus/i.test(raca) ? 'Angus' : undefined);
  return sexo !== 'Fêmea' && !!r && regraDe(r, 'Macho inteiro') !== regraDe(r, 'Macho castrado');
}
/** ainda não foi gravado por ninguém */
export const ehCalculado = (l: Pick<Lote, 'id' | 'criadoEm'>) => l.id.startsWith('mb-') && !l.criadoEm;

/**
 * GMD, dias de engorda, rendimento e custos vêm da calculadora, pela fazenda,
 * raça, sexo e @ de chegada. O fim da recria sai do último peso: é o dia em que
 * o lote chega (ou chegou) ao peso de engorda. Sem premissa ou sem peso, null.
 */
export function planoDaCalculadora(m: LoteMultbovinos, fazenda: string | undefined, castrado?: boolean, B: BasePremissas = BASE_PADRAO): Partial<Lote> | null {
  const t = m.retrato;
  const F = fazenda ? B.fazendas[fazenda] : undefined;
  const chegada = t.pesoInicialKg ?? t.ultimoPesoKg;
  const entrada = t.dataEntrada ?? t.dataUltimoPeso;
  if (!F || !chegada || !entrada) return null;
  const raca = racaDaCalculadora(m.raca);
  // o Multbovinos não diz se é castrado: enquanto ninguém informa, macho entra como inteiro, igual à oportunidade
  const regra = raca && regraDe(raca, m.sexo === 'Fêmea' ? 'Fêmea' : castrado ? 'Macho castrado' : 'Macho inteiro');
  // o peso de lá já tem a quebra de viagem, e a calculadora desconta de novo: devolve antes de entregar a ela
  const r = regra && calcular(B, { fazenda: fazenda!, regra, arroba: chegada / (1 - F.quebra) / B.geral.kgArroba, b3: 1, agio: 0, margem: 0, comissao: 0, km: 0, cab: 1 });
  const x = r && premissasDe([{ r, q: 1 }]);
  if (!r || !x) return null;

  const engorda = { engordaGmd: arred(x.gmdEngorda, 3), engordaDias: x.diasEngorda, rc: arred(x.rc, 4), custoDiaEngorda: arred(x.custoDiaEngorda, 2) };
  const direto: Partial<Lote> = { ...engorda, recria: undefined, custoDiaRecria: undefined, engordaData: entrada, engordaPesoKg: arred(chegada, 1) };
  if (chegada >= r.pesoAlvo) return direto;

  const pesado = !!(t.ultimoPesoKg && t.dataUltimoPeso && t.dataUltimoPeso >= entrada);
  const peso = pesado ? t.ultimoPesoKg! : chegada;
  const falta = r.pesoAlvo - peso;
  // passou do peso de engorda: volta pelo ganho da engorda até o dia em que chegou nele
  const fim = somarDias(pesado ? t.dataUltimoPeso! : entrada, falta > 0 ? Math.round(falta / r.gmdR) : -Math.round(-falta / r.gmdE));
  const dias = diasEntre(entrada, fim);
  // peso que não combina com os dias (pesagem de outro lote, por exemplo): não inventa uma recria
  if (dias <= 0 || (r.pesoAlvo - chegada) / dias > 3) return direto;
  return { ...engorda, custoDiaRecria: arred(x.custoDiaRecria, 2), engordaData: undefined, engordaPesoKg: undefined,
    recria: { data: entrada, pesoKg: arred(chegada, 1), gmd: arred((r.pesoAlvo - chegada) / dias, 3), dias, pasto: t.local } };
}

/** Os lotes do último relatório que ainda não estão na plataforma, e os que não deu para calcular. */
export function lotesCalculados(lotesMb: LoteMultbovinos[], gravados: Pick<Lote, 'nome'>[], fazendaDe: (m: LoteMultbovinos) => string | undefined, posicoes: Posicao[] = [], B: BasePremissas = BASE_PADRAO): { lotes: Lote[]; semPlano: LoteMultbovinos[] } {
  const ja = new Set(gravados.map((l) => normalizarLote(l.nome)));
  const lotes: Lote[] = [], semPlano: LoteMultbovinos[] = [];
  for (const m of lotesMb) {
    if (ja.has(m.nome)) continue;
    const fazenda = fazendaDe(m);
    // lote de uma compra só do aplicativo: leva dela a castração, o valor pago e a ligação
    const suas = posicoes.filter((p) => nomesDeLote(p.lote).includes(m.nome));
    const p = suas.length === 1 && suas[0].origem === 'compra' ? loteDaPosicao(suas[0]) : undefined;
    const plano = planoDaCalculadora(m, fazenda, p?.castrado, B);
    if (!plano) { semPlano.push(m); continue; }
    lotes.push({
      id: idLoteCalculado(m.nome), nome: m.nome, fazenda: fazenda!, sexo: m.sexo, raca: m.raca, cabecas: m.retrato.cabecas, baia: m.retrato.local,
      dataSisbov: sisbovDoLote(m.retrato), multbovinos: m.retrato, ...plano, ...(p && { posicaoId: p.posicaoId, castrado: p.castrado, valorCompraCab: p.valorCompraCab }),
    } as Lote);
  }
  return { lotes, semPlano };
}
