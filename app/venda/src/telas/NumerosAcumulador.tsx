import { retratoDoAcumulador, type RetratoAcumulador } from '../../../src/dominio/venda/solicitacao';
import type { Trava } from '../../../src/dominio/venda/plataforma';
import { dataBR, num } from '../../../src/ui/formato';
import type { DadosVenda } from '../dados';

export const retrato = (d: DadosVenda, t: Trava) => retratoDoAcumulador(t, d.fechamentos, d.hoje);
/** Contratado, fixado até agora e previsto no fim, da trava inteira. */
export function NumerosAcumulador({ a, junto }: { a: RetratoAcumulador; junto?: string }) {
  return <div className="avaliacao" data-campo="acumulador"><b>Acumulador{junto ? ` (${junto})` : ''}:</b> contratado {num(a.contratado, 1)}, fixado {num(a.fixado, 1)}{a.ate ? ` até ${dataBR(a.ate)}` : ''}, previsto {a.previsto != null ? num(a.previsto, 1) : 'ainda sem preço da B3'} contratos.{a.correndo ? ' Ainda está fixando.' : ''}</div>;
}
