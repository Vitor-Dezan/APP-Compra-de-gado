import { textoRobo, trabalhando, ultimoRelatorio } from '../../../src/dominio/venda/relatorio-robo';
import { num } from '../../../src/ui/formato';
import type { DadosVenda } from '../dados';
import { pedirRelatorio, useRobo } from '../robo';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

export function BotaoRobo() {
  const { estado } = useRobo();
  const ocupado = trabalhando(estado);
  return <button type="button" className="btn-sec" disabled={ocupado} onClick={() => void pedirRelatorio()}>{ocupado ? 'Atualizando…' : 'Atualizar pelo Multbovinos'}</button>;
}

/** Fica no alto de todas as telas: o andamento do pedido ou o lembrete de lotes velhos. */
export function AvisoRobo({ d }: { d: DadosVenda }) {
  const { estado, falha } = useRobo();
  const t = falha ? { tom: 'ruim' as const, texto: falha } : textoRobo(estado, Date.now());
  if (t) return <div className={'aviso-robo ' + t.tom} role="status"><span>{t.texto}</span></div>;
  const r = ultimoRelatorio(d.lotesMb, Date.now());
  if (!r?.velho) return null;
  return <div className="aviso-robo" role="status"><span>Os lotes do Multbovinos estão desatualizados. O último relatório é de {quando(r.em)}.</span><BotaoRobo /></div>;
}

export function SituacaoRobo({ d }: { d: DadosVenda }) {
  const r = ultimoRelatorio(d.lotesMb, Date.now());
  return <div className={'situacao-robo' + (r?.velho ? ' velho' : '')}>
    <p>{r ? <><b>Último relatório: {quando(r.em)}</b>, com {num(r.lotes, 0)} lotes e {num(r.animais, 0)} animais.</> : <b>Nenhum relatório recebido ainda.</b>}</p>
    <p className="sub">O robô atualiza todo dia às 12h, com as três fazendas. Para atualizar agora, clique no botão. O computador dele precisa estar ligado.</p>
    <BotaoRobo />
  </div>;
}
