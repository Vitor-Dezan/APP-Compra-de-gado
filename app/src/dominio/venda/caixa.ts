import { caixaPorMes, type Lote, type MesCaixa, type Trava } from './plataforma';

/** As vendas de todos os meses em seguida, com e sem recebimento, até pelo menos dezembro. */
export function mesesDoCaixa(lotes: Lote[], travas: Trava[], desde: string): Omit<MesCaixa, 'ajustes'>[] {
  const vendas = new Map(caixaPorMes(lotes, travas, desde, []).map((m) => [m.mes, m]));
  const ultimo = [desde.slice(0, 4) + '-12', ...vendas.keys()].sort().at(-1)!;
  const r: Omit<MesCaixa, 'ajustes'>[] = [];
  for (let [a, m] = desde.split('-').map(Number), mes = desde; mes <= ultimo; m === 12 ? (a++, m = 1) : m++, mes = `${a}-${String(m).padStart(2, '0')}`)
    r.push(vendas.get(mes) ?? { mes, vendas: 0, lotesSemPreco: 0 });
  return r;
}
