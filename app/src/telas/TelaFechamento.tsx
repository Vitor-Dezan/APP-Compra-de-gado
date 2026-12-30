import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { carregarCompra, finalizarCompra, pendenciasDe, reabrirCompra, salvarPedidoSAP } from '../dados/compra';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import { chegada, montarFechamento, pendenciasFechamento, type Secao } from '../dominio/compra/fechamento';
import { ROTULO_STATUS } from '../dominio/compra/status';
import { baixar, baixarCSV } from '../integracoes/arquivo';
import { COLUNAS_MULTBOVINOS, exportarMultbovinos } from '../integracoes/multbovinos';
import { csvPedidoSAP, linhasPedidoSAP } from '../integracoes/pedido-sap';
import { excelFechamento, pdfFechamento, textoCelula } from '../integracoes/relatorio';
import { useCadastros } from '../ui/cadastros';
import { ListaErros, useCampoRecebido } from '../ui/ListaErros';
import type { ErroValidacao } from '../dominio/compra/validacoes';
import { brl, dataHoraBR, num } from '../ui/formato';

/** Pedido SAP, entrada no Multbovinos, relatório de fechamento e finalização da compra. */
export default function TelaFechamento() {
  const { id = '' } = useParams();
  const u = useUsuario();
  const cad = useCadastros();
  const compra = useLiveQuery(() => carregarCompra(banco, id), [id]);
  const avisoRecebido = (useLocation().state as { aviso?: string } | null)?.aviso ?? '';
  const [aviso, setAviso] = useState(avisoRecebido);
  useCampoRecebido();
  const [erros, setErros] = useState<ErroValidacao[]>([]);
  const [pedido, setPedido] = useState('');
  const pedidoGravado = compra?.op.numeroPedidoSAP ?? '';
  useEffect(() => setPedido(pedidoGravado), [pedidoGravado]);

  const nomes = useMemo(() => ({
    bp: cad.nomeBP,
    fazenda: cad.nomeFazenda,
    categoria: (c: string) => cad.categorias.find((x) => x.codigo === c)?.descricao ?? c,
    raca: (c: string) => cad.racas.find((x) => x.codigo === c)?.descricao ?? c,
    condicao: cad.condicoes.find((x) => x.codigo === compra?.op.condicaoPagamento)?.descricao,
    forma: cad.formas.find((x) => x.codigo === compra?.op.formaPagamento)?.descricao,
  }), [cad, compra]);

  if (compra === undefined) return <section className="painel"><p>Carregando…</p></section>;
  if (!compra?.neg) return <section className="painel"><p>Esta oportunidade ainda não tem negociação.</p><Link className="voltar" to="/negociacoes">Voltar para as negociações</Link></section>;

  const { op, animais } = compra;
  const finalizada = op.status === 'compra_finalizada';
  const pode = podeMexer(u, 'pedido') && !finalizada;
  const pendencias = pendenciasFechamento(compra);
  const linhasSAP = linhasPedidoSAP(op, animais);
  const fornecedor = cad.parceiros.find((p) => p.numeroBP === op.fornecedorBP);
  const mb = exportarMultbovinos(compra, fornecedor);
  const receb = chegada(compra);
  const f = montarFechamento(compra, nomes);
  const nomeArquivo = `fechamento-${op.numero}${f.previa ? '-previa' : ''}`;

  async function tentar(acao: () => Promise<unknown>, ok: string) {
    setErros([]);
    setAviso('');
    try {
      await acao();
      setAviso(ok);
    } catch (e) {
      setErros(pendenciasDe(e));
    }
  }

  return (
    <div className="tela-oportunidade">
      <section className="painel">
        <div className="titulo-acoes">
          <div>
            <Link to={`/oportunidades/${id}/negociacao`} className="voltar">Voltar para a negociação nº {op.numero}</Link>
            <h2>Pedido SAP e fechamento</h2>
            <p className="sub">
              <span className={'chip st-' + op.status}>{ROTULO_STATUS[op.status]}</span> · oportunidade nº {op.numero} · {cad.nomeBP(op.fornecedorBP)}
              {finalizada && <> · finalizada em {dataHoraBR(op.finalizadaEm)}</>}
            </p>
          </div>
          <div className="botoes">
            {pode && <button className="btn" onClick={() => tentar(() => finalizarCompra(banco, u, id), 'Compra finalizada. O relatório agora é definitivo.')}>Finalizar compra</button>}
            {finalizada && u.perfis.includes('gestor') && <button className="btn-sec" onClick={() => tentar(() => reabrirCompra(banco, u, id), 'Compra reaberta.')}>Reabrir compra</button>}
          </div>
        </div>
        <ListaErros erros={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        {!finalizada && !erros.length && <ListaErros tom="pendencias" titulo="Para finalizar a compra falta:" erros={pendencias} />}
        {pode && <div className="botoes"><Link className="btn-sec" to={`/oportunidades/${id}/gta/nova`}>+ GTA</Link></div>}
      </section>

      <section className="painel">
        <h3>Pedido de compra SAP</h3>
        <p className="sub">Uma linha por item, com o SENAR de 0,20% em cada uma. Lance no SAP e informe aqui o número gerado.</p>
        <div className="tabela-rolagem">
          <table>
            <thead><tr><th>Categoria</th><th>Raça</th><th className="n">Qtd.</th><th className="n">Total @</th><th className="n">R$/@</th><th className="n">Valor</th><th className="n">SENAR</th></tr></thead>
            <tbody>
              {linhasSAP.map((l, k) => (
                <tr key={k}>
                  <td>{nomes.categoria(l.categoriaGTA)}</td><td>{nomes.raca(l.raca)}</td><td className="n">{l.quantidade}</td><td className="n">{num(l.arrobas)}</td>
                  <td className="n">{brl(l.valorArroba)}</td><td className="n">{brl(l.valor)}</td><td className="n">{brl(l.senar)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="linha-pedido">
          <label data-campo="numeroPedidoSAP">Nº do pedido SAP
            <input inputMode="numeric" maxLength={10} placeholder="45000xxxxx" value={pedido} readOnly={!pode} onChange={(e) => setPedido(e.target.value)} />
          </label>
          {pode && <button className="btn" disabled={pedido.trim() === pedidoGravado} onClick={() => tentar(() => salvarPedidoSAP(banco, u, id, pedido), 'Nº do pedido SAP salvo.')}>Salvar nº</button>}
          <button className="btn-sec" onClick={() => baixarCSV(`pedido-sap-${op.numero}.csv`, csvPedidoSAP(linhasSAP, {
            oportunidade: op.numero, fornecedorBP: op.fornecedorBP, centro: cad.fazendas.find((x) => x.id === op.fazendaId)?.codigoSAP ?? '', condicao: nomes.condicao ?? '',
          }, nomes))}>Exportar linhas do pedido</button>
        </div>
      </section>

      <section className="painel">
        <h3>Entrada individual no Multbovinos</h3>
        <p className="sub">Um animal por linha, com o peso da pesagem na origem (não a média do lote). O layout das colunas ainda precisa ser confirmado com o modelo de importação.</p>
        <p className="sub">Chegada na fazenda: {receb.total ? `${receb.recebidas} de ${receb.total} GTAs conferidas no desembarque` : 'nenhuma GTA lançada'}. O arquivo sai depois da chegada, mesmo com a compra já finalizada.</p>
        {mb.bloqueios.length > 0 && <p className="info">Para exportar falta: {mb.bloqueios.join(' ')}</p>}
        {mb.avisos.map((a) => <p className="info" key={a}>{a}</p>)}
        <button className="btn-sec" disabled={mb.bloqueios.length > 0} onClick={() => baixarCSV(`multbovinos-${op.numeroPedidoSAP}.csv`, [COLUNAS_MULTBOVINOS, ...mb.linhas])}>
          Exportar entrada individual{mb.bloqueios.length ? '' : ` (${mb.linhas.length} animais)`}
        </button>
      </section>

      <section className="painel">
        <div className="titulo-acoes">
          <div>
            <h3>Relatório de fechamento {f.previa && <span className="chip">Prévia</span>}</h3>
            <p className="sub">{f.previa ? 'Sai como prévia até a compra ser finalizada.' : 'Relatório definitivo.'}</p>
          </div>
          <div className="botoes">
            <button className="btn-sec" onClick={() => tentar(async () => baixar(nomeArquivo + '.pdf', new Blob([await pdfFechamento(f)], { type: 'application/pdf' })), 'PDF gerado.')}>Baixar PDF</button>
            <button className="btn-sec" onClick={() => tentar(async () => baixar(nomeArquivo + '.xlsx', await excelFechamento(f)), 'Excel gerado.')}>Baixar Excel</button>
          </div>
        </div>
        {f.secoes.map((s) => <VerSecao key={s.titulo} s={s} />)}
      </section>
    </div>
  );
}

function VerSecao({ s }: { s: Secao }) {
  const conteudo = (
    <>
      {s.pares && (
        <div className="blocos-calculo sem-margem"><ul>{s.pares.slice(0, Math.ceil(s.pares.length / 2)).map(par)}</ul><ul>{s.pares.slice(Math.ceil(s.pares.length / 2)).map(par)}</ul></div>
      )}
      {s.tabela && (
        <div className="tabela-rolagem">
          <table>
            <thead><tr>{s.tabela.cabecalho.map((t, k) => <th key={k} className={typeof s.tabela!.linhas[0]?.[k] === 'object' ? 'n' : ''}>{t}</th>)}</tr></thead>
            <tbody>{s.tabela.linhas.map((l, k) => <tr key={k}>{l.map((x, j) => <td key={j} className={typeof x === 'object' ? 'n' : ''}>{textoCelula(x)}</td>)}</tr>)}</tbody>
            {s.tabela.total && <tfoot><tr className="subtotal">{s.tabela.total.map((x, j) => <td key={j} className={typeof x === 'object' ? 'n' : ''}>{textoCelula(x)}</td>)}</tr></tfoot>}
          </table>
        </div>
      )}
    </>
  );
  if (s.anexo) return <details className="detalhe-calculo"><summary>{s.titulo} ({s.tabela?.linhas.length})</summary><div style={{ padding: 12 }}>{conteudo}</div></details>;
  return <div className="secao-relatorio"><h4>{s.titulo}</h4>{conteudo}</div>;
}
const par = ([r, v]: NonNullable<Secao['pares']>[number]) => <li key={r}><span>{r}</span><b>{textoCelula(v)}</b></li>;
