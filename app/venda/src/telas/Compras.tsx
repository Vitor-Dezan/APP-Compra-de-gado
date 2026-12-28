import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { escolherApartes, excluirVenda, ligarTravasAoLote, salvarVenda } from '../../../src/dados/venda';
import { congeladosPosicao } from '../../../src/dominio/venda/congelar';
import { AvisoCongelado, CamposCongelados } from '../../../src/ui/Congelado';
import { brl, dataBR, num, pct } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { apartesDaCompra, avaliarNivel, contaPosicao, FAZENDAS_VENDA, FERRAMENTAS, mudancasDaPosicao, nomeAparte, nomeFerramenta, precoFinalTrava, type Ferramenta, type Posicao } from '../../../src/dominio/venda/plataforma';
import { mesBR, mesCurto, nomeFazenda, nomesParaLote, URL_COMPRA, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Duplo, Erros, Escolha, Numero, Numeros, Progresso, Texto, Tipo, Titulo } from '../ui';

type Linha = { p: Posicao; c: ReturnType<typeof contaPosicao> };
const travado = (c: Linha['c']) => (c.pendentes < 0 ? `Faltam ${num(-c.pendentes, 0)}` : c.paraExecutar > 0 ? 'Completa' : 'Sem trava');
const tipos = ({ p, c }: Linha) => [...new Set([...c.travas.map((t) => t.ferramenta), ...(c.travas.length ? [] : [p.ferramenta])])];
const COLUNAS: Coluna<Linha>[] = [
  { id: 'compra', titulo: 'Compra', texto: ({ p }) => [p.fornecedor, p.pedido, nomeAparte(p)].filter(Boolean).join(' · ') || '—', celula: ({ p }) => <Duplo forte a={p.fornecedor ?? p.pedido ?? 'Sem fornecedor'} b={[p.fornecedor && p.pedido, nomeAparte(p)].filter(Boolean).join(' · ')} /> },
  { id: 'pedido', titulo: 'Pedido', texto: ({ p }) => p.pedido ?? '—', visivel: false },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ p }) => nomeFazenda(p.fazenda), visivel: false },
  { id: 'animal', titulo: 'Animal', texto: ({ p }) => `${p.sexo} ${p.raca}`, celula: ({ p }) => <Duplo a={`${num(p.cabecas, 0)} cab.`} b={`${p.sexo} ${p.raca}`} /> },
  { id: 'cab', titulo: 'Cab.', numero: true, texto: ({ p }) => num(p.cabecas, 0), visivel: false },
  { id: 'arr', titulo: '@ a vender', numero: true, texto: ({ c }) => num(c.arrobas, 0) },
  { id: 'venda', titulo: 'Venda', texto: ({ c }) => c.dataVenda, celula: ({ c }) => <Duplo a={mesCurto(c.mesTrava)} b={dataBR(c.dataVenda)} /> },
  { id: 'lote', titulo: 'Lote', texto: ({ p }) => p.lote ?? '—' },
  { id: 'tipo', titulo: 'Tipo de trava', texto: (l) => tipos(l).map(nomeFerramenta).join(', '), celula: (l) => tipos(l).map((f, k) => <Tipo key={k} f={f} />) },
  { id: 'feito', titulo: 'Contratos travados', texto: ({ c }) => `${num(c.executados, 0)} de ${num(c.paraExecutar, 0)}`, celula: ({ c }) => <Progresso feito={Math.round(c.executados)} total={c.paraExecutar} /> },
  { id: 'exec', titulo: 'Executar', numero: true, texto: ({ c }) => num(c.paraExecutar, 0), visivel: false },
  { id: 'pend', titulo: 'Pendentes', numero: true, texto: ({ c }) => num(c.pendentes, 0), visivel: false },
  { id: 'sit', titulo: 'Situação', texto: ({ c }) => travado(c), celula: ({ c }) => <span className={'chip ' + (c.pendentes < 0 ? 's-falta' : c.paraExecutar > 0 ? 's-liquidada' : '')}>{travado(c)}</span> },
  { id: 'prev', titulo: 'Previsto R$/@', numero: true, visivel: false, texto: ({ p }) => brl(p.precoPrevisto) },
  { id: 'eq', titulo: 'Equilíbrio R$/@', numero: true, visivel: false, texto: ({ p }) => brl(p.equilibrio) },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês da trava', ({ c }) => c.mesTrava), fFazenda(({ p }) => p.fazenda), fTipo(tipos),
  { id: 'animal', r: 'Animal', de: ({ p }) => [`${p.sexo} ${p.raca}`] },
];

export function ListaCompras({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useState<'pendentes' | 'abertas' | 'todas'>('abertas');
  const linhas = useMemo(() => d.posicoes.map((p) => ({ p, c: contaPosicao(p, d.travas) }))
    .filter(({ c }) => ver === 'todas' || (c.dataVenda >= d.hoje && (ver === 'abertas' || c.pendentes < 0)))
    .sort((a, b) => a.c.dataVenda.localeCompare(b.c.dataVenda)), [d, ver]);
  const { filtradas, barra } = useFiltros('compras', linhas, FILTROS);
  const faltam = filtradas.reduce((s, { c }) => s + Math.max(0, -c.pendentes), 0);
  return (
    <>
      <Titulo titulo="Compras a travar" sub={`${num(filtradas.reduce((s, { c }) => s + c.arrobas, 0), 0)} @ a vender, ${faltam ? `faltam ${num(faltam, 0)} contratos` : 'nenhum contrato pendente'}`} acoes={<a className="btn-sec" href={URL_COMPRA + '/'} title="Compra de gado entra só pelo aplicativo de compra">Nova compra no aplicativo ↗</a>} />
      <div className="segmentado">{([['abertas', 'A vender'], ['pendentes', 'Falta travar'], ['todas', 'Todas']] as const).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
      {barra}
      <section className="painel">
        <TabelaPaginada key={ver} titulo="Compras" linhas={filtradas} colunas={COLUNAS} chave={(l) => l.p.id} aoAbrir={(l) => ir(`/compras/${encodeURIComponent(l.p.id)}`)} nomeExportacao="compras-a-travar" buscaPlaceholder="Pedido, fornecedor ou lote" vazio="Nenhuma compra com estes filtros. As compras finalizadas no app de compra entram aqui sozinhas." />
      </section>
    </>
  );
}

export function TelaCompra({ d }: { d: DadosVenda }) {
  const { id = '' } = useParams();
  const existente = d.posicoes.find((p) => p.id === id);
  if (!existente) return <section className="painel"><p>{id === 'nova' ? <>Compra de gado entra só pelo aplicativo. <a href={URL_COMPRA + '/'}>Abrir o aplicativo de compra</a></> : 'Compra não encontrada.'}</p><Link className="voltar" to="/compras">Compras a travar</Link></section>;
  return <Formulario key={id} d={d} inicial={existente} />;
}

function Formulario({ d, inicial }: { d: DadosVenda; inicial: Posicao }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [editada, setEditada] = useState<Posicao | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [dividir, setDividir] = useState<number>();
  // sem edição em andamento, mostra o que a outra pessoa acabou de gravar
  const [base, setBase] = useState(inicial);
  const p = editada ?? inicial;
  const [corrigindo, setCorrigindo] = useState(false);
  const presos = congeladosPosicao(inicial, d.travas, d.gravados);
  const campos = corrigindo ? {} : presos;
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
      await salvarVenda(banco, u, 'posicoes', mudancasDaPosicao(orig, p), base && mudancasDaPosicao(orig, base), corrigindo);
      await ligarTravasAoLote(banco, u, p.id, base?.lote, p.lote);
      setEditada(null); setCorrigindo(false); setAviso('Compra salva.');
    } catch (x) { setErros(errosDe(x)); }
  }
  /** Mesmo pedido vendido em dois meses: abre uma segunda linha. */
  async function separar() {
    if (!dividir || dividir >= p.cabecas) { setErros(['Informe quantas cabeças vão para a outra linha (menos que o total).']); return; }
    try {
      const orig = d.originais.get(p.id);
      const { id: _i, premissas: _pr, compradas: _c, perdas: _pe, oportunidadeId: _o, executadosPlanilha: _e, paraExecutar: _p, lote: _l, aparte: _a, apartes: _b, grupo: _g, ...resto } = inicial;
      const nova = novoId();
      await salvarVenda(banco, u, 'posicoes', { ...resto, id: nova, origem: 'manual', separadaDe: inicial.id, cabecas: dividir, observacao: `Separada da compra ${inicial.pedido ?? inicial.fornecedor ?? ''}`.trim() });
      await salvarVenda(banco, u, 'posicoes', mudancasDaPosicao(orig, { ...inicial, cabecas: inicial.cabecas - dividir, paraExecutar: undefined }));
      setDividir(undefined);
      ir(`/compras/${nova}`);
    } catch (x) { setErros(errosDe(x)); }
  }

  return (
    <CamposCongelados.Provider value={campos}>
      <Titulo voltar={['/compras', 'Compras a travar']} titulo={`Compra ${p.pedido ?? p.fornecedor ?? ''}${p.apartes ? `, ${nomeAparte(p)}` : ''}`}
        sub={doApp ? <>Veio do app de compra. <a href={`${URL_COMPRA}/oportunidades/${p.oportunidadeId}/fechamento`}>Abrir a compra original</a></> : p.origem === 'planilha' ? 'Veio da planilha.' : undefined}
        acoes={<>{!p.lote && <Link className="btn-sec" to={`/lotes/novo?posicao=${encodeURIComponent(p.id)}`}>Criar lote finalidade</Link>}<Link className="btn" to={`/travas/nova?posicao=${encodeURIComponent(p.id)}`}>Lançar trava</Link></>} />
      <AvisoCongelado campos={presos} gestor={u.perfis.includes('gestor')} corrigindo={corrigindo} aoCorrigir={() => { setCorrigindo(true); setAviso(''); }} />
      <Apartes d={d} p={inicial} corrigindo={corrigindo} />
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
        {doApp ? <>
          <p className="sub">Vem da pesagem e da negociação e não muda aqui. Só o lote finalidade é informado nesta tela.</p>
          <Numeros itens={[
            ['Pedido SAP', p.pedido ?? '—'],
            ['Fornecedor', p.fornecedor ?? '—'],
            ['Fazenda', nomeFazenda(p.fazenda)],
            ['Data lançada', dataBR(p.dataLancada), 'embarque + 7 dias'],
            ['Animal', `${p.sexo} ${p.raca}`],
            ['Cabeças', num(p.cabecas, 0), p.apartes ? `${nomeAparte(p)}, compra de ${num(p.compradas, 0)}` : p.perdas ? `${num(p.compradas, 0)} compradas, ${num(p.perdas, 0)} mortos ou faltantes` : 'da pesagem e negociação'],
            ['Peso médio na compra', p.arrobaMedia ? `${num(p.arrobaMedia)} @` : '—'],
            ['No abate', `${num(p.arrobasAbate)} @`, `${num(p.dias, 0)} dias até a venda`],
            ['Valor pago', `${brl(p.valorCompra)}/@`],
          ]} />
          <div className="grade-campos"><Texto c="lote" r="Lote finalidade" v={p.lote} m={(v) => m({ lote: v })} lista={nomesParaLote(d)} /></div>
        </> : <div className="grade-campos">
          <Texto c="pedido" r="Pedido SAP" v={p.pedido} m={(v) => m({ pedido: v })} />
          <Texto c="fornecedor" r="Fornecedor" v={p.fornecedor} m={(v) => m({ fornecedor: v })} />
          <Escolha c="fazenda" r="Fazenda" v={p.fazenda} m={(v) => m({ fazenda: v })} op={FAZENDAS_VENDA.map((f) => ({ id: f, nome: nomeFazenda(f) }))} />
          <Texto c="dataLancada" r="Data lançada (compra + 7 dias)" tipo="date" v={p.dataLancada} m={(v) => m({ dataLancada: v ?? '' })} />
          <Escolha c="sexo" r="Sexo" v={p.sexo} m={(v) => m({ sexo: v })} op={['Macho', 'Fêmea', 'Macho e fêmea'].map((x) => ({ id: x, nome: x }))} />
          <Texto c="raca" r="Raça" v={p.raca} m={(v) => m({ raca: v ?? '' })} />
          <Numero c="cabecas" r="Cabeças" inteiro v={p.cabecas} m={(v) => m({ cabecas: v ?? 0 })} />
          <Numero c="arrobaMedia" r="Peso médio na compra (@)" v={p.arrobaMedia} m={(v) => m({ arrobaMedia: v })} />
          <Numero c="arrobasAbate" r="@ por cabeça no abate" v={p.arrobasAbate} m={(v) => m({ arrobasAbate: v ?? 0 })} />
          <Numero c="dias" r="Dias até a venda" inteiro v={p.dias} m={(v) => m({ dias: v ?? 0 })} />
          <Numero c="valorCompra" r="Valor pago (R$/@)" v={p.valorCompra} m={(v) => m({ valorCompra: v })} />
          <Texto c="lote" r="Lote finalidade" v={p.lote} m={(v) => m({ lote: v })} lista={nomesParaLote(d)} />
        </div>}
      </section>
      <section className="painel">
        <h2>Trava planejada</h2>
        <div className="grade-campos">
          <Numero c="percentual" r="Percentual a travar (%)" pct casas={0} v={p.percentual} m={(v) => m({ percentual: v ?? 0, paraExecutar: undefined })} />
          <Numero c="paraExecutar" r="Contratos a executar" inteiro v={c.paraExecutar} m={(v) => m({ paraExecutar: v === c.contratosParaExecutar ? undefined : v })} dica={p.paraExecutar == null || p.paraExecutar === c.contratosParaExecutar ? `Calculado: ${pct(p.percentual, 0)} de ${num(c.contratosCalculados)} contratos.` : `Digitado. Pelo percentual seriam ${num(c.contratosParaExecutar, 0)}.`} />
          <Escolha c="ferramenta" r="Ferramenta" v={p.ferramenta} vazio="Escolher" m={(v) => m({ ferramenta: (v || undefined) as Ferramenta | undefined })} op={FERRAMENTAS} />
          <Numero c="nivel" r="Nível (R$/@)" v={p.nivel} m={(v) => m({ nivel: v })} dica={p.precoPrevisto ? `Vazio continua com o planejado na calculadora: ${brl(p.precoPrevisto)}.` : undefined} />
          {!doApp && <><Numero c="precoPrevisto" r="Preço previsto de venda (R$/@)" v={p.precoPrevisto} m={(v) => m({ precoPrevisto: v })} />
          <Numero c="equilibrio" r="Ponto de equilíbrio (R$/@)" v={p.equilibrio} m={(v) => m({ equilibrio: v })} /></>}
          <Texto largo r="Observação" v={p.observacao} m={(v) => m({ observacao: v })} />
        </div>
        {p.nivel || p.precoPrevisto ? <Avaliacao p={p} preco={(p.nivel || p.precoPrevisto)!} /> : null}
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editada} onClick={() => void salvar()}>Salvar compra</button>
          {editada && <button type="button" className="btn-sec" onClick={() => { setEditada(null); setErros([]); setCorrigindo(false); }}>Desfazer</button>}
          {!doApp && !editada && <button type="button" className="btn-sec perigo" disabled={!!c.travas.length} title={c.travas.length ? 'Exclua antes as travas desta compra' : undefined} onClick={() => { if (confirm('Excluir esta compra da plataforma?')) void excluirVenda(banco, u, 'posicoes', p.id).then(() => ir('/compras')); }}>Excluir compra</button>}
        </div>
      </section>
      <section className="painel">
        <h2>Travas desta compra</h2>
        {c.travas.length ? <ul className="lista-ligada">{c.travas.map((t) => <li key={t.id}><Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link><span>{t.contratos} contratos, {mesBR(t.mesVencimento)}</span><b>{brl(precoFinalTrava(t))}/@</b></li>)}</ul>
          : <p className="sub">{p.executadosPlanilha ? `${p.executadosPlanilha} contratos executados vieram da planilha.` : 'Nenhuma trava lançada.'}</p>}
        {!editada && !doApp && !campos.cabecas && <div className="linha-pedido"><Numero r="Vender parte em outro mês: cabeças" inteiro v={dividir} m={setDividir} /><button type="button" className="btn-sec" onClick={() => void separar()}>Separar em outra linha</button></div>}
      </section>
    </CamposCongelados.Provider>
  );
}

/** Os apartes da compra, cada um com o seu mês, e a escolha de quantos são. */
function Apartes({ d, p, corrigindo }: { d: DadosVenda; p: Posicao; corrigindo: boolean }) {
  const u = useUsuario();
  const [erros, setErros] = useState<string[]>([]);
  const irmaos = apartesDaCompra(p, d.posicoes);
  const compra = p.origem === 'compra' ? d.compras.find((c) => c.op.id === p.oportunidadeId) : undefined;
  if (!compra && !irmaos.length) return null;
  const linhas = d.posicoes.filter((x) => x.origem === 'compra' && x.oportunidadeId === p.oportunidadeId);
  const minimo = compra ? new Set(linhas.map((x) => x.sexo + x.raca)).size : 1;
  const atual = irmaos.length || minimo;
  // com trava ou lote em qualquer aparte, a divisão das cabeças já está valendo
  const presa = !corrigindo && linhas.some((x) => d.travas.some((t) => t.posicaoId === x.id) || d.gravados.some((l) => l.posicaoId === x.id));
  const cabecas = irmaos.reduce((s, x) => s + x.cabecas, 0);
  const comprado = irmaos[0]?.compradas && !p.grupo ? [...new Map(linhas.map((x) => [x.sexo + x.raca, x.compradas ?? 0])).values()].reduce((s, x) => s + x, 0) : 0;
  async function mudar(n: number) {
    setErros([]);
    try { await escolherApartes(banco, u, compra!, n, corrigindo); } catch (x) { setErros(errosDe(x)); }
  }
  async function escolherTrava(x: Posicao, ferramenta?: Ferramenta) {
    setErros([]);
    const orig = d.originais.get(x.id);
    try { await salvarVenda(banco, u, 'posicoes', mudancasDaPosicao(orig, { ...x, ferramenta }), mudancasDaPosicao(orig, x), corrigindo); } catch (e) { setErros(errosDe(e)); }
  }
  return (
    <section className="painel">
      <div className="topo-aparte">
        <div><h2>Apartes desta compra</h2><p className="sub">{irmaos.length ? `${num(cabecas, 0)} cabeças${comprado ? comprado === cabecas ? ', as mesmas da pesagem e da negociação' : ` de ${num(comprado, 0)} compradas` : ''}. Escolha a trava de cada aparte.` : 'Escolha em quantos apartes vender: aparece uma trava para cada, no mês certo.'}</p></div>
        {compra && <Escolha travado={presa} r="Quantidade de apartes" v={String(atual)} m={(v) => void mudar(Number(v))} op={Array.from({ length: Math.max(10, atual) - minimo + 1 }, (_, k) => k + minimo).map((n) => ({ id: String(n), nome: String(n) }))} />}
      </div>
      <Erros e={erros} />
      {irmaos.length > 0 && <ul className="lista-apartes">{irmaos.map((x) => {
        const c = contaPosicao(x, d.travas);
        return <li key={x.id} className={x.id === p.id ? 'atual' : ''}>
          <span className="mes">{mesCurto(c.mesTrava)}</span>
          <Duplo forte a={x.id === p.id ? `Aparte ${x.aparte}` : <Link to={`/compras/${encodeURIComponent(x.id)}`}>Aparte {x.aparte}</Link>} b={`${num(x.cabecas, 0)} cab. · ${x.sexo} ${x.raca}${x.arrobaMedia ? ` · ${num(x.arrobaMedia)} @ na compra` : ''} · venda em ${dataBR(c.dataVenda)}`} />
          <select disabled={!corrigindo && !!congeladosPosicao(x, d.travas, d.gravados).ferramenta} aria-label={`Trava do aparte ${x.aparte}`} value={x.ferramenta ?? ''} onChange={(e) => void escolherTrava(x, (e.target.value || undefined) as Ferramenta | undefined)}><option value="">Escolher trava</option>{FERRAMENTAS.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
          <Progresso feito={Math.round(c.executados)} total={c.paraExecutar} />
          {c.pendentes < 0 ? <Link className="btn-sec" to={`/travas/nova?posicao=${encodeURIComponent(x.id)}`}>Lançar {num(-c.pendentes, 0)}</Link> : <span className="chip s-liquidada">Completa</span>}
        </li>;
      })}</ul>}
    </section>
  );
}

export function Avaliacao({ p, preco }: { p: Pick<Posicao, 'precoPrevisto' | 'equilibrio'>; preco: number }) {
  const a = avaliarNivel(p, preco);
  return <p className={'avaliacao ' + a.tipo}><b>{a.tipo === 'bom' ? '✓' : a.tipo === 'ruim' ? '▲' : '●'} {brl(preco)}/@</b> {a.texto}{p.precoPrevisto != null && <> Previsto {brl(p.precoPrevisto)}.</>}{p.equilibrio != null && <> Equilíbrio {brl(p.equilibrio)}.</>}</p>;
}
