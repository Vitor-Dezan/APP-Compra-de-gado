import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { ajustesDoCaixa, caixaPorMes, contaLote, nomeFerramenta, nomesDeLote, normalizarLote, textoLotes, type Lote } from '../../../src/dominio/venda/plataforma';
import { fazendaDaTrava, mesCurto, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Titulo } from '../ui';

const FILTROS: Filtro<{ l: Lote; c: ReturnType<typeof contaLote> }>[] = [
  fMes('Mês do recebimento', ({ c }) => c.dataRecebimento), fFazenda(({ l }) => l.fazenda), fTipo(({ c }) => c.travas.map((t) => t.ferramenta)),
  { id: 'frigorifico', r: 'Frigorífico', de: ({ l }) => [l.frigorifico], sem: 'A definir' },
];

/** Quanto entra por mês: vendas (31 dias após o embarque) e ajustes das travas. */
export default function Caixa({ d }: { d: DadosVenda }) {
  const atual = d.hoje.slice(0, 7);
  const [aberto, setAberto] = useState<string>();
  const linhas = useMemo(() => d.lotes.map((l) => ({ l, c: contaLote(l, d.travas) })).filter(({ c }) => c.dataRecebimento.slice(0, 7) >= atual), [d, atual]);
  const { filtradas, barra, aceita, temFiltro } = useFiltros('caixa', linhas, FILTROS);
  // o ajuste segue os mesmos filtros; por frigorífico, só as travas dos lotes dele
  const nomes = new Set(filtradas.map(({ l }) => normalizarLote(l.nome)));
  const doAjuste = d.travas.filter((t) => aceita('fazenda', fazendaDaTrava(d, t)) && aceita('tipo', t.ferramenta) && (!temFiltro('frigorifico') || nomesDeLote(t.lote).some((n) => nomes.has(n))));
  const meses = caixaPorMes(filtradas.map(({ l }) => l), d.travas, atual, doAjuste).filter((m) => aceita('mes', m.mes));
  const teto = Math.max(1, ...meses.map((m) => m.vendas));
  const lotes = aberto ? filtradas.filter(({ c }) => c.dataRecebimento.startsWith(aberto)).sort((a, b) => a.c.dataRecebimento.localeCompare(b.c.dataRecebimento)) : [];
  const ajustes = aberto ? ajustesDoCaixa(doAjuste).filter((a) => a.data.startsWith(aberto) && a.valor) : [];
  return (
    <>
      <Titulo titulo="Caixa" sub={`${brl(meses.reduce((s, m) => s + m.vendas, 0))} previstos a partir de ${mesCurto(atual)}`} />
      {barra}
      <section className="painel">
        <h2>Recebimento por mês</h2>
        <p className="sub">Usa o acerto do frigorífico; sem ele, o preço do lote ou a média das travas. Lote sem preço não entra na soma. O ajuste da trava entra no dia útil seguinte ao da execução (D+1).</p>
        {meses.length ? <div className="tabela-rolagem"><table className="tabela-caixa">
          <thead><tr><th>Mês</th><th aria-hidden="true" /><th className="n">Vendas</th><th className="n">Ajuste das travas</th><th className="n">Lotes sem preço</th></tr></thead>
          <tbody>{meses.map((m) => <tr key={m.mes}>
            <td><button type="button" className="link" aria-expanded={aberto === m.mes} onClick={() => setAberto(aberto === m.mes ? undefined : m.mes)}>{mesCurto(m.mes)}</button></td>
            <td className="barra" aria-hidden="true"><i style={{ width: `${(m.vendas / teto) * 100}%` }} /></td>
            <td className="n">{brl(m.vendas)}</td><td className={'n' + (m.ajustes < 0 ? ' ruim' : '')}>{m.ajustes ? brl(m.ajustes) : '—'}</td><td className="n">{m.lotesSemPreco || '—'}</td>
          </tr>)}</tbody>
        </table></div> : <p>Nenhum recebimento previsto.</p>}
        {aberto && <div className="detalhe-mes"><h3>Lotes que pagam em {mesCurto(aberto)}</h3><div className="tabela-rolagem"><table>
          <thead><tr><th>Lote</th><th>Frigorífico</th><th>OV</th><th>Recebimento</th><th className="n">@</th><th className="n">R$/@</th><th className="n">Valor</th></tr></thead>
          <tbody>{lotes.map(({ l, c }) => <tr key={l.id}><td><Link to={`/lotes/${l.id}`}>{l.nome}</Link></td><td>{l.frigorifico ?? '—'}</td><td>{l.ov ?? '—'}</td><td>{dataBR(c.dataRecebimento)}</td><td className="n">{num(c.arrobas, 0)}</td><td className="n">{brl(c.preco)}</td><td className="n">{brl(l.acerto ?? c.faturamento)}</td></tr>)}</tbody>
        </table></div>
        {ajustes.length > 0 && <><h3>Ajustes das travas em {mesCurto(aberto)}</h3><div className="tabela-rolagem"><table>
          <thead><tr><th>Trava</th><th>Banco</th><th>Tipo</th><th>Executada em</th><th>No caixa em</th><th className="n">Contratos</th><th className="n">Preço R$/@</th><th className="n">Valor</th></tr></thead>
          <tbody>{ajustes.map(({ trava: t, liquidacao: q, data, valor }) => <tr key={t.id + q.id}><td><Link to={`/travas/${t.id}`}>{q.lote ?? (textoLotes(t) || 'Sem lote')}</Link></td><td>{t.contraparte || '—'}</td><td>{nomeFerramenta(t.ferramenta)}, {q.tipo === 'rolagem' ? 'rolagem' : 'liquidação'}</td><td>{dataBR(q.data)}</td><td>{dataBR(data)}</td><td className="n">{num(q.contratos, 0)}</td><td className="n">{brl(q.preco)}</td><td className={'n' + (valor < 0 ? ' ruim' : '')}>{brl(valor)}</td></tr>)}</tbody>
        </table></div></>}</div>}
      </section>
    </>
  );
}
