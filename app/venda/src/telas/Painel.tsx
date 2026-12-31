import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { dataBR, num } from '../../../src/ui/formato';
import { caixaPorMes, conferencias, contaLote, contaPosicao, contratosAbertos, exposicao, posicoesSemLote, venceu } from '../../../src/dominio/venda/plataforma';
import { NOME_SITUACAO, pedidoDoAviso } from '../../../src/dominio/venda/solicitacao';
import { ARROBAS_POR_CONTRATO } from '../../../src/dominio/venda/trava';
import { mesCurto, nomeFazenda, type DadosVenda } from '../dados';
import { GraficoExposicao, Titulo } from '../ui';
import { RelatorioAcumuladores } from './Derivativo';
import { PorFrigorifico } from './PorFrigorifico';
import { Bloco } from '../../../src/ui/Bloco';
import { podeVer } from '../../../src/dominio/acessos';
import { useUsuario } from '../../../src/dados/sessao';

export default function Painel({ d }: { d: DadosVenda }) {
  const [fazenda, setFazenda] = useState('');
  const [mes, setMes] = useState<string>();
  const [tipo, setTipo] = useState('');
  const [todos, setTodos] = useState(false);
  const u = useUsuario();
  const verTravas = podeVer(u, 'travas');
  const f = useMemo(() => {
    const da = <T extends { fazenda?: string }>(v: T[]) => (fazenda ? v.filter((x) => x.fazenda === fazenda) : v);
    const posicoes = da(d.posicoes), lotes = da(d.lotes), travas = da(d.travas);
    return { posicoes, lotes, travas, meses: exposicao(posicoes, lotes, travas, d.hoje).slice(0, 12), avisos: conferencias(posicoes, lotes, travas, d.hoje, d.avisosEmbarque, d.fechamentos).filter((a) => verTravas || (a.rota.startsWith('/lotes') && !/trava|contrato/i.test(a.texto))), caixa: caixaPorMes(lotes, travas, d.hoje.slice(0, 7)) };
  }, [d, fazenda, verTravas]);
  const fazendas = [...new Set([...d.posicoes, ...d.lotes].map((x) => x.fazenda))].filter(Boolean).sort();

  if (!d.posicoes.length && !d.lotes.length && !d.travas.length)
    return (
      <>
        <Titulo titulo="Página inicial" sub="Ainda não há compras, travas nem lotes." />
        <section className="painel vazio-inicial">
          <h2>Comece trazendo o que já existe</h2>
          <p>Importe a planilha de planejamento para carregar compras, travas e lotes de uma vez. As compras finalizadas no app de compra entram aqui sozinhas.</p>
          <Link className="btn" to="/importar">Importar planilha</Link>
        </section>
      </>
    );

  const soma = (k: 'producao' | 'totalTravado' | 'semTrava' | 'cabecas') => f.meses.reduce((s, m) => s + m[k], 0);
  const producao = soma('producao');
  const sem = soma('semTrava');
  const pct = producao ? (producao - sem) / producao : 0;
  const pendentes = f.posicoes.reduce((s, p) => { const c = contaPosicao(p, f.travas); return c.dataVenda >= d.hoje && c.pendentes < 0 ? s - c.pendentes : s; }, 0);
  const proximo = f.caixa[0];
  const v = proximo?.vendas ?? 0;
  const escolhido = f.meses.find((m) => m.mes === mes);
  const tipos = [...new Set(f.avisos.map((a) => a.tipo))];
  const filtrados = tipo ? f.avisos.filter((a) => a.tipo === tipo) : f.avisos;
  const pedidoNaMesa = (a: (typeof f.avisos)[number]) => { const s = pedidoDoAviso(a, d.solicitacoes); return s && <em className="na-mesa"> Solicitação {s.numero}: {NOME_SITUACAO[s.situacao].toLowerCase()}.</em>; };
  const atual = d.hoje.slice(0, 7);
  const lotesDoMes = escolhido ? f.lotes.filter((l) => !l.embarcadoEm).map((l) => ({ l, c: contaLote(l, f.travas) })).filter(({ c }) => { const m = c.dataEmbarque.slice(0, 7); return (m < atual ? atual : m) === escolhido.mes; }) : [];
  const comprasDoMes = escolhido ? posicoesSemLote(f.posicoes, f.lotes).map((p) => ({ p, c: contaPosicao(p, f.travas) })).filter(({ c }) => c.mesTrava === escolhido.mes) : [];

  return (
    <>
      <Titulo titulo="Página inicial" sub={`Posição de ${dataBR(d.hoje)}`} acoes={
        <select aria-label="Fazenda" value={fazenda} onChange={(e) => { setFazenda(e.target.value); setMes(undefined); }}>
          <option value="">Todas as fazendas</option>{fazendas.map((x) => <option key={x} value={x}>{nomeFazenda(x)}</option>)}
        </select>} />
      <h2 className="grupo">Situação da venda</h2>
      <div className="blocos">
        {verTravas && <><div className="bloco"><b>Produção travada</b><small>{num(producao, 0)} @ a vender</small><span className="valor">{num(pct * 100, 0)}<sub>%</sub></span><div className="medidor" aria-hidden="true"><i style={{ width: `${pct * 100}%` }} /></div></div>
        <Bloco icone="alert" titulo="Sem trava" sub="Exposto ao preço do dia" valor={num(sem / ARROBAS_POR_CONTRATO, 0)} un="contratos" pe={`${num(sem, 0)} @`} />
        <Bloco para="/compras" icone="cart" titulo="Compras a travar" sub="Contratos a executar" valor={num(pendentes, 0)} />
        <Bloco para="/travas" icone="locked" titulo="Travas" sub="Contratos em aberto" valor={num(f.travas.reduce((s, t) => s + (venceu(t, d.hoje) ? 0 : contratosAbertos(t)), 0), 0)} /></>}
        <Bloco para="/lotes" icone="shipping-status" titulo="Lotes e embarques" sub="Lotes na fazenda" valor={num(f.lotes.filter((l) => !l.embarcadoEm).length, 0)} />
        {podeVer(u, 'caixa') && <Bloco para="/caixa" icone="money-bills" titulo="Caixa" sub={proximo ? `A receber em ${mesCurto(proximo.mes)}` : 'A receber'} valor={v >= 1e6 ? num(v / 1e6, 1) : num(v / 1e3, 0)} un={v >= 1e6 ? 'mi' : 'mil'} pe={proximo?.lotesSemPreco ? `${proximo.lotesSemPreco} lotes sem preço` : 'em reais'} />}
      </div>
      {verTravas && <section className="painel">
        <h2>Arrobas a vender por mês</h2>
        <p className="sub">Clique em um mês para ver os lotes e as compras dele.</p>
        {f.meses.length ? <GraficoExposicao meses={f.meses} escolhido={mes} aoEscolher={(m) => setMes(m === mes ? undefined : m)} /> : <p>Nenhuma venda prevista.</p>}
        {escolhido && (
          <div className="detalhe-mes">
            <h3>{mesCurto(escolhido.mes)}: {num(escolhido.producao, 0)} @, faltam travar {num(escolhido.semTrava, 0)} @</h3>
            <div className="tabela-rolagem"><table>
              <thead><tr><th>Lote ou compra</th><th>Fazenda</th><th className="n">Cab.</th><th className="n">@</th><th>Venda</th><th className="n">Contratos travados</th></tr></thead>
              <tbody>
                {lotesDoMes.map(({ l, c }) => <tr key={l.id}><td><Link to={`/lotes/${l.id}`}>{l.nome}</Link></td><td>{nomeFazenda(l.fazenda)}</td><td className="n">{num(c.cabecasVenda, 0)}</td><td className="n">{num(c.arrobas, 0)}</td><td>{dataBR(c.dataEmbarque)}</td><td className="n">{num(c.contratosTravados, 1)}</td></tr>)}
                {comprasDoMes.map(({ p, c }) => <tr key={p.id}><td><Link to={`/compras/${encodeURIComponent(p.id)}`}>Compra {p.pedido ?? p.fornecedor}</Link></td><td>{nomeFazenda(p.fazenda)}</td><td className="n">{num(p.cabecas, 0)}</td><td className="n">{num(c.arrobas, 0)}</td><td>{dataBR(c.dataVenda)}</td><td className="n">{num(c.executados, 0)}</td></tr>)}
              </tbody>
            </table></div>
          </div>
        )}
      </section>}
      <PorFrigorifico lotes={f.lotes} hoje={d.hoje} />
      <section className="painel">
        <h2>Conferência</h2>
        <p className="sub">{f.avisos.length ? `${f.avisos.length} pontos para resolver` : 'Nada pendente: travas, lotes e datas estão casados.'}</p>
        {!!f.avisos.length && <div className="filtro-tipos" role="group" aria-label="Tipo de aviso">
          <button type="button" className={tipo ? '' : 'ativo'} onClick={() => setTipo('')}>Todos</button>
          {tipos.map((t) => <button type="button" key={t} className={tipo === t ? 'ativo' : ''} onClick={() => setTipo(t)}>{t} {f.avisos.filter((a) => a.tipo === t).length}</button>)}
        </div>}
        {verTravas && f.avisos.some((a) => a.pedido) && (!tipo || filtrados.some((a) => a.pedido)) && <p className="sub"><Link to="/mesa">Solicitar à mesa a liquidação ou a rolagem</Link></p>}
        <ul className="avisos">{filtrados.slice(0, todos ? undefined : 8).map((a, i) => <li key={i} className={a.nivel}><Link to={a.rota}><b>{a.nivel === 'grave' ? '▲' : '●'} {a.tipo}</b><span>{a.texto}{verTravas && pedidoNaMesa(a)}</span></Link></li>)}</ul>
        {filtrados.length > 8 && <button type="button" className="btn-sec" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Mostrar os ${filtrados.length}`}</button>}
      </section>
      {verTravas && <RelatorioAcumuladores d={d} fazenda={fazenda} />}
    </>
  );
}
