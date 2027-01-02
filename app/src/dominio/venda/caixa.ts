import { ajustesDoCaixa, caixaPorMes, contratosAbertos, contratosDoLote, dataNoCaixa, nomesDeLote, normalizarLote, resultadoTrava, type Lote, type MesCaixa, type Trava } from './plataforma';
import type { FechamentoB3 } from './derivativo';
import { embarquesDaLinha, saindoHoje, type EmbarqueFeito } from './solicitacao';
import { vencimentoTrava } from './trava';

/** Um ajuste no caixa: o já lançado ou o que a trava aberta daria pelo último pregão fechado. */
export interface Ajuste {
  id: string;
  trava: Trava;
  /** vazio quando a trava não diz o lote, ou a liquidação vale para vários */
  lote?: string;
  previsto: boolean;
  /** embarque do lote */
  embarque?: string;
  /** dia em que a trava sai */
  execucao: string;
  /** dia útil seguinte: quando o dinheiro entra ou sai */
  data: string;
  contratos: number;
  preco?: number;
  /** dia do fechamento da B3 usado na previsão */
  pregao?: string;
  /** vazio quando a B3 ainda não tem preço para o mês da trava */
  valor?: number;
}

/**
 * Os ajustes de todas as travas. A trava aberta sai no dia do embarque do lote;
 * se ela vence antes, no vencimento. Com o embarque já passado, sai hoje.
 */
export function ajustesDasTravas(travas: Trava[], lotes: Lote[], feitos: EmbarqueFeito[], fechamentos: FechamentoB3[], hoje: string): Ajuste[] {
  const embarqueDe = (trava: Trava, lote?: string) => (lote ? embarquesDaLinha({ trava, lote }, lotes, feitos)[0]?.data : undefined);
  const lancados = ajustesDoCaixa(travas).map(({ trava, liquidacao: q, data, valor }): Ajuste => {
    const nomes = nomesDeLote(trava.lote), lote = q.lote ? normalizarLote(q.lote) : nomes.length === 1 ? nomes[0] : undefined;
    return { id: `${trava.id}|${q.id}`, trava, lote, previsto: false, embarque: embarqueDe(trava, lote), execucao: q.data, data, contratos: q.contratos, preco: q.preco, valor: q.preco == null ? undefined : valor };
  });
  const previstos = travas.flatMap((trava): Ajuste[] => {
    if (trava.ferramenta === 'termo' || !trava.mesVencimento || !(contratosAbertos(trava) > 0)) return [];
    const nomes: (string | undefined)[] = nomesDeLote(trava.lote), vence = vencimentoTrava(trava.mesVencimento);
    return (nomes.length ? nomes : [undefined]).flatMap((lote): Ajuste[] => {
      const contratos = lote ? contratosDoLote(trava, lote) : contratosAbertos(trava);
      if (contratos < 0.05) return [];
      const embarque = embarqueDe(trava, lote);
      const sai = !embarque ? vence : embarque < hoje ? hoje : embarque;
      const execucao = sai < vence ? sai : vence;
      const b3 = saindoHoje(trava, contratos, fechamentos);
      return [{
        id: `${trava.id}|${lote ?? ''}|previsto`, trava, lote, previsto: true, embarque, execucao, data: dataNoCaixa(execucao), contratos,
        ...(b3 && { preco: b3.preco, pregao: b3.data, valor: resultadoTrava({ ...trava, liquidacoes: [{ id: '', tipo: 'liquidacao', data: execucao, contratos, preco: b3.preco }] }) }),
      }];
    });
  });
  return [...lancados, ...previstos].sort((a, b) => a.data.localeCompare(b.data) || a.trava.mesVencimento.localeCompare(b.trava.mesVencimento));
}

/** Todos os meses em seguida, com e sem recebimento, até pelo menos dezembro. */
export function mesesDoCaixa(lotes: Lote[], travas: Trava[], ajustes: Ajuste[], desde: string): MesCaixa[] {
  const vendas = new Map(caixaPorMes(lotes, travas, desde, []).map((m) => [m.mes, m]));
  const doCaixa = ajustes.filter((a) => a.valor && a.data.slice(0, 7) >= desde);
  const ultimo = [desde.slice(0, 4) + '-12', ...vendas.keys(), ...doCaixa.map((a) => a.data.slice(0, 7))].sort().at(-1)!;
  const r: MesCaixa[] = [];
  for (let [a, m] = desde.split('-').map(Number), mes = desde; mes <= ultimo; m === 12 ? (a++, m = 1) : m++, mes = `${a}-${String(m).padStart(2, '0')}`)
    r.push({ ...(vendas.get(mes) ?? { mes, vendas: 0, lotesSemPreco: 0 }), ajustes: doCaixa.reduce((s, x) => s + (x.data.startsWith(mes) ? x.valor! : 0), 0) });
  return r;
}
