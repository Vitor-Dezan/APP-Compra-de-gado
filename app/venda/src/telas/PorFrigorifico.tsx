import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Lote } from '../../../src/dominio/venda/plataforma';
import { animaisPorFrigorifico } from '../../../src/dominio/venda/por-frigorifico';
import { dataBR, num } from '../../../src/ui/formato';
import { mesCurto, nomeFazenda } from '../dados';

/** Relatório da página inicial: cabeças programadas para cada frigorífico, mês a mês. */
export function PorFrigorifico({ lotes, hoje }: { lotes: Lote[]; hoje: string }) {
  const r = useMemo(() => animaisPorFrigorifico(lotes, hoje), [lotes, hoje]);
  const [aberto, setAberto] = useState<string>();
  if (!r.linhas.length) return null;
  const escolhido = r.linhas.find((x) => (x.nome ?? '') === aberto);
  const cab = (n?: number) => (n ? num(n, 0) : '—');
  return <section className="painel" data-campo="por-frigorifico">
    <h2>Animais por frigorífico</h2>
    <p className="sub">{num(r.total.cabecas, 0)} cabeças de {r.total.lotes.length} {r.total.lotes.length === 1 ? 'lote' : 'lotes'} na fazenda, pelo mês do embarque programado. Clique no frigorífico para ver os lotes.</p>
    <div className="rolagem-tabela"><table className="engorda-meses">
      <thead><tr><th scope="col">Frigorífico</th><th scope="col">Total</th><th scope="col">Lotes</th>{r.meses.map((m) => <th scope="col" key={m}>{mesCurto(m)}</th>)}</tr></thead>
      <tbody>
        {r.linhas.map((x) => { const k = x.nome ?? ''; return <tr key={k}>
          <th scope="row"><button type="button" className="link" aria-expanded={aberto === k} onClick={() => setAberto(aberto === k ? undefined : k)}>{x.nome ?? 'A definir'}</button></th>
          <td><b>{num(x.cabecas, 0)}</b></td><td>{x.lotes.length}</td>{r.meses.map((m) => <td key={m}>{cab(x.porMes[m])}</td>)}</tr>; })}
        <tr className="total"><th scope="row">Total</th><td>{num(r.total.cabecas, 0)}</td><td>{r.total.lotes.length}</td>{r.meses.map((m) => <td key={m}>{cab(r.total.porMes[m])}</td>)}</tr>
      </tbody>
    </table></div>
    {escolhido && <div className="detalhe-mes">
      <h3>{escolhido.nome ?? 'A definir'}: {num(escolhido.cabecas, 0)} cabeças</h3>
      <div className="tabela-rolagem"><table>
        <thead><tr><th>Lote</th><th>Fazenda</th><th>Animal</th><th className="n">Cab.</th><th>Embarque</th></tr></thead>
        <tbody>{escolhido.lotes.map(({ l, data, cabecas }) => <tr key={l.id}><td><Link to={`/lotes/${l.id}`}>{l.nome}</Link></td><td>{nomeFazenda(l.fazenda)}</td><td>{l.sexo} {l.raca}</td><td className="n">{num(cabecas, 0)}</td><td>{dataBR(data)}</td></tr>)}</tbody>
      </table></div>
    </div>}
  </section>;
}
