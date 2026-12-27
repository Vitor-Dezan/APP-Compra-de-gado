import { Link } from 'react-router-dom';
import { ultimoRelatorio } from '../../../src/dominio/venda/relatorio-robo';
import { num } from '../../../src/ui/formato';
import type { DadosVenda } from '../dados';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

/** Só aparece quando o relatório diário do robô deixou de chegar. */
export function AvisoRobo({ d }: { d: DadosVenda }) {
  const r = ultimoRelatorio(d.lotesMb, Date.now());
  if (!r?.atrasado) return null;
  return <div className="aviso-robo" role="status"><span>Os lotes do Multbovinos estão desatualizados. O último relatório chegou em {quando(r.em)}.</span><Link className="btn-sec" to="/importar">Ver o que fazer</Link></div>;
}

export function SituacaoRobo({ d }: { d: DadosVenda }) {
  const r = ultimoRelatorio(d.lotesMb, Date.now());
  return <div className={'situacao-robo' + (r?.atrasado ? ' atrasado' : '')}>
    <p>{r ? <><b>Último relatório: {quando(r.em)}</b>, com {num(r.lotes, 0)} lotes e {num(r.animais, 0)} animais.</> : <b>Nenhum relatório recebido ainda.</b>}</p>
    <p className="sub">{r?.atrasado
      ? 'O robô deveria ter entregado um relatório mais novo. Veja se o computador dele está ligado e se o login do Multbovinos ou deste site venceu. Enquanto isso, você pode enviar o relatório à mão.'
      : 'O robô entrega um relatório novo todo dia, às 12h. Para atualizar fora desse horário, envie à mão.'}</p>
  </div>;
}
