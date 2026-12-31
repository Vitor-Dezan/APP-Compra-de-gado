/** Quantos animais vão para cada frigorífico, pelo plano de embarque dos lotes que ainda estão na fazenda. */
import { contaLote, type Lote } from './plataforma';

export interface DoFrigorifico { nome?: string; cabecas: number; porMes: Record<string, number>; lotes: { l: Lote; data: string; cabecas: number }[] }

export function animaisPorFrigorifico(lotes: Lote[], hoje: string): { meses: string[]; linhas: DoFrigorifico[]; total: DoFrigorifico } {
  const atual = hoje.slice(0, 7), m = new Map<string, DoFrigorifico>(), total: DoFrigorifico = { cabecas: 0, porMes: {}, lotes: [] };
  for (const l of lotes) {
    if (l.embarcadoEm) continue;
    const c = contaLote(l), mes = c.dataEmbarque.slice(0, 7) < atual ? atual : c.dataEmbarque.slice(0, 7), k = l.frigorifico ?? '';
    if (!m.has(k)) m.set(k, { nome: l.frigorifico, cabecas: 0, porMes: {}, lotes: [] });
    for (const x of [m.get(k)!, total]) {
      x.cabecas += c.cabecasVenda;
      x.porMes[mes] = (x.porMes[mes] ?? 0) + c.cabecasVenda;
      x.lotes.push({ l, data: c.dataEmbarque, cabecas: c.cabecasVenda });
    }
  }
  for (const x of m.values()) x.lotes.sort((a, b) => a.data.localeCompare(b.data));
  // sem frigorífico fica por último: é o que falta decidir
  const linhas = [...m.values()].sort((a, b) => Number(!a.nome) - Number(!b.nome) || b.cabecas - a.cabecas);
  return { meses: Object.keys(total.porMes).sort(), linhas, total };
}
