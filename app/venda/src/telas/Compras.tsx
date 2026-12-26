import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { excluirVenda, salvarVenda } from '../../../src/dados/venda';
import { brl, dataBR, num, pct } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { avaliarNivel, contaPosicao, FAZENDAS_VENDA, FERRAMENTAS, mudancasDaPosicao, nomeFerramenta, PERCENTUAL_PADRAO, precoFinalTrava, type Ferramenta, type Posicao } from '../../../src/dominio/venda/plataforma';
import { mesBR, nomeFazenda, URL_COMPRA, type DadosVenda } from '../dados';
import { Erros, Escolha, Numero, Numeros, Texto, Titulo } from '../ui';

type Linha = { p: Posicao; c: ReturnType<typeof contaPosicao> };
const COLUNAS: Coluna<Linha>[] = [
  { id: 'pedido', titulo: 'Pedido', texto: ({ p }) => p.pedido ?? '—' },
  { id: 'fornecedor', titulo: 'Fornecedor', texto: ({ p }) => p.fornecedor ?? '—' },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ p }) => nomeFazenda(p.fazenda), visivel: false },
  { id: 'animal', titulo: 'Animal', texto: ({ p }) => `${p.sexo} ${p.raca}` },
  { id: 'cab', titulo: 'Cab.', numero: true, texto: ({ p }) => num(p.cabecas, 0) },
  { id: 'arr', titulo: '@ a vender', numero: true, texto: ({ c }) => num(c.arrobas, 0) },
  { id: 'venda', titulo: 'Venda', texto: ({ c }) => c.dataVenda, celula: ({ c }) => dataBR(c.dataVenda) },
  { id: 'lote', titulo: 'Lote', texto: ({ p }) => p.lote ?? '—' },
  { id: 'exec', titulo: 'Executar', numero: true, texto: ({ c }) => num(c.paraExecutar, 0) },
  { id: 'feito', titulo: 'Feitos', numero: true, texto: ({ c }) => num(c.executados, 0) },
  { id: 'pend', titulo: 'Pendentes', numero: true, texto: ({ c }) => num(c.pendentes, 0), celula: ({ c }) => <span className={c.pendentes < 0 ? 'negativo' : 'positivo'}>{num(c.pendentes, 0)}</span> },
  { id: 'prev', titulo: 'Previsto R$/@', numero: true, visivel: false, texto: ({ p }) => brl(p.precoPrevisto) },
  { id: 'eq', titulo: 'Equilíbrio R$/@', numero: true, visivel: false, texto: ({ p }) => brl(p.equilibrio) },
];

export function ListaCompras({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useState<'pendentes' | 'abertas' | 'todas'>('abertas');
  const linhas = useMemo(() => d.posicoes.map((p) => ({ p, c: contaPosicao(p, d.travas) }))
    .filter(({ c }) => ver === 'todas' || (c.dataVenda >= d.hoje && (ver === 'abertas' || c.pendentes < 0)))
    .sort((a, b) => a.c.dataVenda.localeCompare(b.c.dataVenda)), [d, ver]);
  return (
    <>
      <Titulo titulo="Compras a travar" sub="As compras finalizadas no app de compra entram aqui sozinhas." acoes={<Link className="btn" to="/compras/nova">Lançar compra</Link>} />
      <section className="painel">
        <div className="segmentado">{([['abertas', 'A vender'], ['pendentes', 'Falta travar'], ['todas', 'Todas']] as const).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
        <TabelaPaginada key={ver} linhas={linhas} colunas={COLUNAS} chave={(l) => l.p.id} aoAbrir={(l) => ir(`/compras/${encodeURIComponent(l.p.id)}`)} nomeExportacao="compras-a-travar" buscaPlaceholder="Pedido, fornecedor ou lote" vazio="Nenhuma compra nesta lista." />
      </section>
    </>
  );
}

const NOVA = (hoje: string): Posicao => ({ id: novoId(), origem: 'manual', fazenda: 'Verde', dataLancada: hoje, sexo: 'Macho', raca: 'Nelore', cabecas: 0, arrobasAbate: 0, dias: 0, percentual: PERCENTUAL_PADRAO });

export function TelaCompra({ d }: { d: DadosVenda }) {
  const { id = '' } = useParams();
  const existente = d.posicoes.find((p) => p.id === id);
  if (id !== 'nova' && !existente) return <section className="painel"><p>Compra não encontrada.</p><Link className="voltar" to="/compras">Compras a travar</Link></section>;
  return <Formulario key={id} d={d} inicial={existente} />;
}

function Formulario({ d, inicial }: { d: DadosVenda; inicial?: Posicao }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [editada, setEditada] = useState<Posicao | null>(inicial ? null : NOVA(d.hoje));
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [dividir, setDividir] = useState<number>();
  // sem edição em andamento, mostra o que a outra pessoa acabou de gravar
  const [base, setBase] = useState(inicial);
  const p = editada ?? inicial!;
  const m = (x: Partial<Posicao>) => { if (!editada) setBase(inicial); setEditada({ ...p, ...x }); setAviso(''); };
  const c = contaPosicao(p, d.travas);
  const doApp = p.origem === 'compra';

  async function salvar() {
    const e: string[] = [];
    if (!p.dataLancada) e.push('Informe a data lançada.');
    if (!(p.cabecas > 0)) e.push('Informe a quantidade de cabeças.');
    if (!(p.arrobasAbate > 0)) e.push('Informe as @ por cabeça no abate.');
    if (!(p.dias > 0)) e.push('Informe os dias até a venda.');
    if (!(p.percentual > 0 && p.percentual <= 1)) e.push('O percentual de trava vai de 1% a 100%.');
    setErros(e);
    if (e.length) return;
    try {
      const orig = d.originais.get(p.id);
      await salvarVenda(banco, u, 'posicoes', mudancasDaPosicao(orig, p), base && mudancasDaPosicao(orig, base));
      setEditada(null);
      if (inicial) setAviso('Compra salva.');
      else ir(`/compras/${encodeURIComponent(p.id)}`, { replace: true });
    } catch (x) { setErros(errosDe(x)); }
  }
  /** Mesmo pedido vendido em dois meses: abre uma segunda linha. */
  async function separar() {
    if (!inicial || !dividir || dividir >= p.cabecas) { setErros(['Informe quantas cabeças vão para a outra linha (menos que o total).']); return; }
    try {
      const orig = d.originais.get(p.id);
      const { id: _i, oportunidadeId: _o, executadosPlanilha: _e, paraExecutar: _p, lote: _l, ...resto } = inicial;
      const nova = novoId();
      await salvarVenda(banco, u, 'posicoes', { ...resto, id: nova, origem: 'manual', cabecas: dividir, observacao: `Separada da compra ${inicial.pedido ?? inicial.fornecedor ?? ''}`.trim() });
      await salvarVenda(banco, u, 'posicoes', mudancasDaPosicao(orig, { ...inicial, cabecas: inicial.cabecas - dividir, paraExecutar: undefined }));
      setDividir(undefined);
      ir(`/compras/${nova}`);
    } catch (x) { setErros(errosDe(x)); }
  }

  return (
    <>
      <Titulo voltar={['/compras', 'Compras a travar']} titulo={inicial ? `Compra ${p.pedido ?? p.fornecedor ?? ''}` : 'Nova compra'}
        sub={doApp ? <>Veio do app de compra. <a href={`${URL_COMPRA}/oportunidades/${p.oportunidadeId}/fechamento`}>Abrir a compra original</a></> : p.origem === 'planilha' ? 'Veio da planilha.' : undefined}
        acoes={inicial && <Link className="btn" to={`/travas/nova?posicao=${encodeURIComponent(p.id)}`}>Lançar trava</Link>} />
      <section className="painel">
        <Numeros itens={[
          ['Data de venda', dataBR(c.dataVenda), `trava para ${mesBR(c.mesTrava)}`],
          ['Arrobas a vender', num(c.arrobas, 0), `${num(p.arrobasAbate)} por cabeça`],
          ['Contratos calculados', num(c.contratosCalculados), '@ ÷ 330'],
          ['Para executar', num(c.paraExecutar, 0), p.paraExecutar == null ? `${pct(p.percentual, 0)} da produção` : 'número digitado'],
          ['Executados', num(c.executados, 0)],
          ['Pendentes', num(c.pendentes, 0), c.pendentes < 0 ? 'falta travar' : 'trava completa'],
        ]} />
      </section>
      <section className="painel">
        <h2>Compra</h2>
        <div className="grade-campos">
          <Texto r="Pedido SAP" v={p.pedido} m={(v) => m({ pedido: v })} />
          <Texto r="Fornecedor" v={p.fornecedor} m={(v) => m({ fornecedor: v })} />
          <Escolha r="Fazenda" v={p.fazenda} m={(v) => m({ fazenda: v })} op={FAZENDAS_VENDA.map((f) => ({ id: f, nome: nomeFazenda(f) }))} />
          <Texto r="Data lançada (compra + 7 dias)" tipo="date" v={p.dataLancada} m={(v) => m({ dataLancada: v ?? '' })} />
          <Escolha r="Sexo" v={p.sexo} m={(v) => m({ sexo: v })} op={['Macho', 'Fêmea', 'Macho e fêmea'].map((x) => ({ id: x, nome: x }))} />
          <Texto r="Raça" v={p.raca} m={(v) => m({ raca: v ?? '' })} />
          <Numero r="Cabeças" inteiro v={p.cabecas} m={(v) => m({ cabecas: v ?? 0 })} />
          <Numero r="Peso médio na compra (@)" v={p.arrobaMedia} m={(v) => m({ arrobaMedia: v })} />
          <Numero r="@ por cabeça no abate" v={p.arrobasAbate} m={(v) => m({ arrobasAbate: v ?? 0 })} />
          <Numero r="Dias até a venda" inteiro v={p.dias} m={(v) => m({ dias: v ?? 0 })} />
          <Numero r="Valor pago (R$/@)" v={p.valorCompra} m={(v) => m({ valorCompra: v })} />
          <Texto r="Lote finalidade" v={p.lote} m={(v) => m({ lote: v })} lista={d.lotes.filter((l) => !l.embarcadoEm).map((l) => l.nome)} />
        </div>
      </section>
      <section className="painel">
        <h2>Trava planejada</h2>
        <div className="grade-campos">
          <Numero r="Percentual a travar (%)" pct casas={0} v={p.percentual} m={(v) => m({ percentual: v ?? 0, paraExecutar: undefined })} />
          <Numero r="Contratos a executar" inteiro v={p.paraExecutar} m={(v) => m({ paraExecutar: v })} dica={`Vazio usa ${num(c.contratosParaExecutar, 0)}, pelo percentual.`} />
          <Escolha r="Ferramenta" v={p.ferramenta} vazio="Escolher" m={(v) => m({ ferramenta: (v || undefined) as Ferramenta | undefined })} op={FERRAMENTAS} />
          <Numero r="Nível (R$/@)" v={p.nivel} m={(v) => m({ nivel: v })} />
          <Numero r="Preço previsto de venda (R$/@)" v={p.precoPrevisto} m={(v) => m({ precoPrevisto: v })} />
          <Numero r="Ponto de equilíbrio (R$/@)" v={p.equilibrio} m={(v) => m({ equilibrio: v })} />
          <Texto largo r="Observação" v={p.observacao} m={(v) => m({ observacao: v })} />
        </div>
        {p.nivel ? <Avaliacao p={p} preco={p.nivel} /> : null}
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editada} onClick={() => void salvar()}>Salvar compra</button>
          {editada && inicial && <button type="button" className="btn-sec" onClick={() => { setEditada(null); setErros([]); }}>Desfazer</button>}
          {inicial && !doApp && !editada && <button type="button" className="btn-sec perigo" disabled={!!c.travas.length} title={c.travas.length ? 'Exclua antes as travas desta compra' : undefined} onClick={() => { if (confirm('Excluir esta compra da plataforma?')) void excluirVenda(banco, u, 'posicoes', p.id).then(() => ir('/compras')); }}>Excluir compra</button>}
        </div>
      </section>
      {inicial && <section className="painel">
        <h2>Travas desta compra</h2>
        {c.travas.length ? <ul className="lista-ligada">{c.travas.map((t) => <li key={t.id}><Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link><span>{t.contratos} contratos, {mesBR(t.mesVencimento)}</span><b>{brl(precoFinalTrava(t))}/@</b></li>)}</ul>
          : <p className="sub">{p.executadosPlanilha ? `${p.executadosPlanilha} contratos executados vieram da planilha.` : 'Nenhuma trava lançada.'}</p>}
        {!editada && <div className="linha-pedido"><Numero r="Vender parte em outro mês: cabeças" inteiro v={dividir} m={setDividir} /><button type="button" className="btn-sec" onClick={() => void separar()}>Separar em outra linha</button></div>}
      </section>}
    </>
  );
}

export function Avaliacao({ p, preco }: { p: Pick<Posicao, 'precoPrevisto' | 'equilibrio'>; preco: number }) {
  const a = avaliarNivel(p, preco);
  return <p className={'avaliacao ' + a.tipo}><b>{a.tipo === 'bom' ? '✓' : a.tipo === 'ruim' ? '▲' : '●'} {brl(preco)}/@</b> {a.texto}{p.precoPrevisto != null && <> Previsto {brl(p.precoPrevisto)}.</>}{p.equilibrio != null && <> Equilíbrio {brl(p.equilibrio)}.</>}</p>;
}
