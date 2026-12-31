import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useUsuario } from '../../../src/dados/sessao';
import { podeMexer } from '../../../src/dominio/acessos';
import { codigoB3 } from '../../../src/dominio/venda/derivativo';
import { historiaDaOperacao } from '../../../src/dominio/venda/historia-operacao';
import { textoLotes, type Liquidacao } from '../../../src/dominio/venda/plataforma';
import { impedeSolicitar, NOME_PEDIDO, NOME_SITUACAO, saindoHoje, saldoDaMesa, solicitacaoDaTrava, textoOrdem, valorDaNova } from '../../../src/dominio/venda/solicitacao';
import { ARROBAS_POR_CONTRATO } from '../../../src/dominio/venda/trava';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { fazendaDaTrava, mesBR, nomeFazenda, type DadosVenda } from '../dados';
import { Numeros, Tipo, Titulo } from '../ui';
import { NumerosAcumulador, retrato } from './NumerosAcumulador';

/** Uma linha de Solicitações aberta: o que sai, o que entra e a história desde a compra. */
export default function Operacao({ d }: { d: DadosVenda }) {
  const { id = '' } = useParams();
  const [q] = useSearchParams();
  const ir = useNavigate();
  const mexe = podeMexer(useUsuario(), 'travas');
  const pedido = d.solicitacoes.find((x) => x.id === q.get('s'));
  const t = d.travas.find((x) => x.id === id);
  const lote = pedido ? pedido.lote : q.get('lote') ?? undefined;
  const passos = useMemo(() => (t ? historiaDaOperacao({ trava: t, lote, travas: d.travas, posicoes: d.posicoes, lotes: d.lotes, feitos: d.embarques, solicitacoes: d.solicitacoes, hoje: d.hoje }) : []), [d, t, lote]);
  if (!t || (q.get('s') && !pedido)) return <section className="painel"><p>Operação não encontrada.</p><Link className="voltar" to="/mesa">Solicitações</Link></section>;

  const tipo: Liquidacao['tipo'] = pedido?.tipo ?? (q.get('tipo') === 'liquidacao' ? 'liquidacao' : 'rolagem');
  const s = pedido ?? solicitacaoDaTrava(t, { id: '', tipo, lote, novoMes: q.get('mes') ?? undefined, hoje: d.hoje, todas: d.solicitacoes });
  const rola = tipo === 'rolagem';
  const impede = pedido ? undefined : impedeSolicitar(t, tipo, d.hoje);
  const contratos = pedido?.situacao === 'enviada' ? saldoDaMesa(pedido) : s.contratos;
  const b3 = saindoHoje(t, contratos, d.fechamentos);
  const acum = retrato(d, t);
  const semBanco = s.novaFerramenta === 'termo' ? 'Frigorífico a definir' : 'A definir';
  const linhas: [string, ReactNode, ReactNode][] = [
    ['Operação', <Tipo f={s.ferramenta} />, s.novaFerramenta ? <Tipo f={s.novaFerramenta} /> : 'A definir'],
    [s.novaFerramenta === 'termo' ? 'Banco ou frigorífico' : 'Banco', s.contraparte || 'A definir', s.novoBanco || semBanco],
    ['Vencimento', mesBR(s.mes), s.novoMes ? mesBR(s.novoMes) : 'A definir'],
    ['Contrato na B3', codigoB3(s.mes), s.novaFerramenta === 'termo' ? 'Fora da mesa' : s.novoMes ? codigoB3(s.novoMes) : 'A definir'],
    ['Valor por @', brl(s.valorTravado), valorDaNova(s)],
  ];
  return (
    <>
      <Titulo voltar={['/mesa', 'Solicitações']} titulo={lote ?? (textoLotes(t) || 'Trava sem lote')}
        sub={`${pedido ? `Solicitação ${pedido.numero}, ${NOME_PEDIDO[tipo].toLowerCase()}: ${NOME_SITUACAO[pedido.situacao].toLowerCase()}` : rola ? 'Rolagem ainda não solicitada' : 'Liquidação ainda não solicitada'} · ${nomeFazenda(fazendaDaTrava(d, t))}`}
        acoes={mexe && (pedido?.situacao === 'pendente' ? <button type="button" className="btn" onClick={() => ir('/mesa', { state: { corrigir: pedido.id } })}>Corrigir pedido</button>
          : pedido?.situacao === 'enviada' ? <button type="button" className="btn" onClick={() => ir('/mesa', { state: { lancar: pedido.id } })}>Lançar execução</button>
            : !pedido && !impede && s.contratos > 0 && <Link className="btn" to={`/mesa?${new URLSearchParams({ trava: t.id, tipo, ...(lote && { lote }) })}`}>Preencher pedido</Link>)} />
      <section className="painel" data-campo="operacao">
        <h2>{rola ? 'O que muda na rolagem' : 'O que vai ser liquidado'}</h2>
        <Numeros itens={[
          ['Contratos', num(contratos, 0), `${num(contratos * ARROBAS_POR_CONTRATO, 0)} @`],
          ['Ordem', textoOrdem(s), pedido ? `executar em ${dataBR(s.executarEm)}` : 'ainda sem pedido'],
          ['Preço na B3', b3 ? brl(b3.preco) : '—', b3 ? `${codigoB3(t.mesVencimento)} em ${dataBR(b3.data)}` : 'sem preço deste mês'],
          ['Ajuste se sair por ele', b3?.ajuste != null ? brl(b3.ajuste) : '—', b3?.ajuste != null ? (b3.ajuste < 0 ? 'a pagar' : 'a receber') : undefined],
        ]} />
        <div className="tabela-rolagem"><table className="sai-entra">
          <thead><tr><th></th><th scope="col">Sai (hoje)</th>{rola && <th scope="col">Entra (nova)</th>}</tr></thead>
          <tbody>{linhas.map(([r, a, b]) => <tr key={r}><th scope="row">{r}</th><td>{a}</td>{rola && <td>{b}</td>}</tr>)}</tbody>
        </table></div>
        {acum && <NumerosAcumulador a={acum} />}
        {s.observacao && <p className="sub"><b>Observação:</b> {s.observacao}</p>}
        {impede && <p className="avaliacao atencao"><b>●</b> {impede}</p>}
      </section>
      <section className="painel" data-campo="historia">
        <h2>História da operação</h2>
        <p className="sub">Da compra do gado até o embarque. Clique para abrir cada etapa.</p>
        <ol className="historia">{passos.map((p, i) => <li key={i} className={p.previsto ? 'previsto' : ''}>
          <time dateTime={p.data}>{dataBR(p.data)}</time>
          <div><b>{p.rota ? <Link to={p.rota}>{p.titulo}</Link> : p.titulo}</b>{p.previsto && <em> previsto</em>}<span>{p.detalhe}</span></div>
        </li>)}</ol>
        {!passos.some((p) => p.titulo === 'Compra do gado') && <p className="sub">A compra deste gado não está na plataforma. A história começa pela chegada na fazenda ou pela trava.</p>}
      </section>
    </>
  );
}
