import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { criarLote, excluirVenda, salvarVenda, trocarFrigorifico } from '../../../src/dados/venda';
import { rotuloBP } from '../../../src/dominio/compra/cadastros-padrao';
import { diasEntre } from '../../../src/dominio/compra/datas';
import type { ParceiroBP } from '../../../src/dominio/compra/tipos';
import { BASE_PADRAO } from '../../../src/dominio/precificacao/motor';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { NovoParceiro } from '../../../src/ui/NovoParceiro';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { comMultbovinos, contaLote, contratosAbertos, contratosDoLote, nomesDeLote, situacaoTrava, contaPosicao, FAZENDAS_VENDA, loteDaPosicao, nomeAparte, nomeFerramenta, pesagemTerminacao, posicoesSemLote, precoFinalTrava, travasSemLote, type Lote } from '../../../src/dominio/venda/plataforma';
import { ehCalculado, planoDaCalculadora } from '../../../src/dominio/venda/lote-calculado';
import { conferirMes } from '../../../src/dominio/venda/trava';
import { fazendaDoMultbovinos, mesBR, mesCurto, nomeFazenda, nomesParaLote, noMultbovinos, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Encerramento } from './Encerramento';
import { Duplo, Erros, Escolha, Numero, Numeros, Progresso, Texto, Titulo } from '../ui';
import { BotaoRobo } from './Robo';

type Linha = { l: Lote; c: ReturnType<typeof contaLote> };
/** Frigorífico direto na lista: escolhe do cadastro e já grava. */
function Frigorifico({ l, lista }: { l: Lote; lista: ParceiroBP[] }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [erro, setErro] = useState('');
  async function gravar(bp: string) {
    if (bp === '+') { ir(`/lotes/${l.id}?frigorifico=novo`); return; }
    const f = lista.find((x) => x.numeroBP === bp);
    try { await salvarVenda(banco, u, 'lotes', { ...l, frigorifico: f?.nome, frigorificoBP: f?.numeroBP }, l); setErro(''); } catch (e) { setErro(errosDe(e).join(' ')); }
  }
  return <span onClick={(e) => e.stopPropagation()}><SelecaoFrigorifico l={l} lista={lista} classe="na-lista" rotulo={`Frigorífico do lote ${l.nome}`} aoEscolher={(bp) => void gravar(bp)} />{erro && <small className="negativo">{erro}</small>}</span>;
}
/** Só o que está no cadastro. O nome antigo, da planilha, continua aparecendo até ganhar o nº BP. */
function SelecaoFrigorifico(p: { l: Lote; lista: ParceiroBP[]; aoEscolher: (bp: string) => void; classe?: string; rotulo: string }) {
  const { l } = p;
  const antigo = l.frigorifico && !p.lista.some((x) => x.numeroBP === l.frigorificoBP);
  return <select className={p.classe} aria-label={p.rotulo} value={antigo ? 'antigo' : l.frigorificoBP ?? ''} onChange={(e) => p.aoEscolher(e.target.value)}>
    <option value="">Definir</option>
    {antigo && <option value="antigo" disabled>{l.frigorificoBP ? `${l.frigorificoBP} – ${l.frigorifico}` : `${l.frigorifico} (sem BP)`}</option>}
    {p.lista.map((x) => <option key={x.numeroBP} value={x.numeroBP}>{rotuloBP(x.numeroBP, x.nome)}</option>)}
    <option value="+">Cadastrar frigorífico…</option>
  </select>;
}

const colunas = (frigorificos: ParceiroBP[]): Coluna<Linha>[] => [
  { id: 'nome', titulo: 'Lote', texto: ({ l }) => l.nome, celula: ({ l }) => <Duplo forte a={l.nome} b={`${l.sexo} ${l.raca}`} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ l }) => nomeFazenda(l.fazenda), visivel: false },
  { id: 'animal', titulo: 'Animal', texto: ({ l }) => `${l.sexo} ${l.raca}`, visivel: false },
  { id: 'cab', titulo: 'Cabeças', numero: true, texto: ({ c }) => num(c.cabecasVenda, 0) },
  { id: 'baia', titulo: 'Local', texto: ({ l }) => l.baia ?? l.recria?.pasto ?? '—' },
  { id: 'peso', titulo: 'Peso saída kg', numero: true, texto: ({ c }) => num(c.pesoSaidaKg, 1), visivel: false },
  { id: 'arr', titulo: '@', numero: true, texto: ({ c }) => num(c.arrobas, 0) },
  { id: 'embarque', titulo: 'Embarque', texto: ({ c }) => c.dataEmbarque, celula: ({ c }) => dataBR(c.dataEmbarque) },
  { id: 'frigorifico', titulo: 'Frigorífico', texto: ({ l }) => l.frigorifico ?? '—', celula: ({ l }) => (l.embarcadoEm ? l.frigorifico ?? '—' : <Frigorifico l={l} lista={frigorificos} />) },
  { id: 'negociado', titulo: 'Data negociada', texto: ({ l }) => l.embarqueNegociado ?? '—', celula: ({ l }) => (l.embarqueNegociado ? dataBR(l.embarqueNegociado) : '—'), visivel: false },
  { id: 'noventena', titulo: 'Noventena', texto: ({ c }) => (c.noventena ? (c.noventena.atende ? 'Liberado' : 'Não atende') : 'Sem data'), celula: ({ c }) => (c.noventena ? <span className={'chip ' + (c.noventena.atende ? 's-liquidada' : 's-falta')}>{c.noventena.atende ? 'Liberado' : `Só em ${dataBR(c.noventena.liberadoEm)}`}</span> : <span className="apagado">Sem data</span>) },
  { id: 'trava', titulo: 'Contratos travados', texto: ({ c, l }) => (l.balcao && !c.contratosTravados ? 'Balcão' : `${num(c.contratosTravados, 1)} de ${num(c.contratos, 1)}`), celula: ({ c, l }) => (l.balcao && !c.contratosTravados ? <span className="chip">Balcão</span> : <Progresso feito={Math.round(c.contratosTravados * 10) / 10} total={Math.round(c.contratos * 10) / 10} />) },
  { id: 'preco', titulo: 'R$/@', numero: true, texto: ({ c }) => brl(c.preco) },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês do embarque', ({ c }) => c.dataEmbarque), fFazenda(({ l }) => l.fazenda), fTipo(({ c }) => c.travas.map((t) => t.ferramenta)),
  { id: 'frigorifico', r: 'Frigorífico', de: ({ l }) => [l.frigorifico], sem: 'A definir' },
];

export function ListaLotes({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useState<'fazenda' | 'programacao' | 'embarcados' | 'semlote'>('fazenda');
  const todas = useMemo(() => d.lotes.filter((l) => !!l.embarcadoEm === (ver === 'embarcados')).map((l) => ({ l, c: contaLote(l, d.travas) }))
    .sort((a, b) => (ver === 'embarcados' ? -1 : 1) * a.c.dataEmbarque.localeCompare(b.c.dataEmbarque)), [d, ver]);
  const cols = useMemo(() => colunas(d.frigorificos), [d.frigorificos]);
  const { filtradas: linhas, barra } = useFiltros('lotes', todas, FILTROS);
  const semLote = useMemo(() => posicoesSemLote(d.posicoes, d.lotes).map((p) => ({ p, c: contaPosicao(p, d.travas) })).filter((x) => x.c.dataVenda >= d.hoje).sort((a, b) => a.c.dataVenda.localeCompare(b.c.dataVenda)), [d]);
  const calculados = linhas.filter(({ l }) => ehCalculado(l)).length;
  const meses = [...new Set(linhas.map((x) => x.c.dataEmbarque.slice(0, 7)))];
  return (
    <>
      <Titulo titulo="Lotes e embarques" sub={`${linhas.length} ${linhas.length === 1 ? 'lote' : 'lotes'}, ${num(linhas.reduce((s, x) => s + x.c.cabecasVenda, 0), 0)} cabeças`} acoes={<><BotaoRobo /><Link className="btn" to="/lotes/novo">Criar lote</Link></>} />
      <div className="segmentado">{([['fazenda', 'Na fazenda'], ['programacao', 'Programação'], ['embarcados', 'Embarcados'], ['semlote', `Compras sem lote (${semLote.length})`]] as const).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
      {ver === 'semlote' ? <section className="painel">
        <h2>Compras sem lote finalidade</h2>
        <p className="sub">O lote nasce com o GMD da recria e da engorda, os dias, o rendimento e os custos usados para calcular a compra.</p>
        <ul className="lista-sem-lote">{semLote.map(({ p, c }) => <li key={p.id}>
          <Duplo forte a={[p.fornecedor ?? p.pedido ?? 'Compra', nomeAparte(p)].filter(Boolean).join(' · ')} b={`${num(p.cabecas, 0)} cab. · ${p.sexo} ${p.raca} · ${nomeFazenda(p.fazenda)}`} />
          <Duplo a={p.premissas ? `GMD ${p.premissas.diasRecria ? `${num(p.premissas.gmdRecria, 3)} recria · ` : ''}${num(p.premissas.gmdEngorda, 3)} engorda` : 'Sem premissas da calculadora'} b={`venda em ${dataBR(c.dataVenda)}`} />
          <Link className="btn-sec" to={`/lotes/novo?posicao=${encodeURIComponent(p.id)}`}>Criar lote</Link>
        </li>)}</ul>
        {!semLote.length && <p className="sub">Todas as compras já têm lote finalidade.</p>}
      </section> : <>
      {barra}
      <section className="painel">
        {ver === 'fazenda' && calculados > 0 && <p className="sub">{calculados} {calculados === 1 ? 'lote veio' : 'lotes vieram'} do Multbovinos com o plano da calculadora: GMD, dias, rendimento e custos. Abra o lote para ajustar.{d.semPlano.length > 0 && ` Sem peso ou premissa para calcular: ${d.semPlano.map((m) => m.nome).join(', ')}.`}</p>}
        {ver !== 'programacao' ? <TabelaPaginada key={ver} titulo="Lotes" linhas={linhas} colunas={cols} chave={(x) => x.l.id} aoAbrir={(x) => ir(`/lotes/${x.l.id}`)} nomeExportacao="lotes" buscaPlaceholder="Lote, baia ou frigorífico" vazio="Nenhum lote com estes filtros." />
          : <div className="programacao">{meses.map((m) => { const xs = linhas.filter((x) => x.c.dataEmbarque.startsWith(m)); return (
            <section key={m}><h3>{mesCurto(m)} <small>{num(xs.reduce((s, x) => s + x.c.cabecasVenda, 0), 0)} cab. · {num(xs.reduce((s, x) => s + x.c.arrobas, 0), 0)} @</small></h3>
              <ul>{xs.map(({ l, c }) => <li key={l.id} className={c.dataEmbarque < d.hoje ? 'atrasado' : ''}><Link to={`/lotes/${l.id}`}><time>{c.dataEmbarque.slice(8)}</time><b>{l.nome}</b><span>{num(c.cabecasVenda, 0)} {l.sexo.toLowerCase()} {l.raca}{l.baia ? ` · ${l.baia}` : ''}</span><em>{l.frigorifico ?? 'Definir frigorífico'}</em></Link></li>)}</ul></section>); })}
            {!meses.length && <p className="sub">Nenhum embarque com estes filtros.</p>}</div>}
      </section></>}
    </>
  );
}

export function TelaLote({ d }: { d: DadosVenda }) {
  const { id = '' } = useParams();
  const [busca] = useSearchParams();
  const sugestao = (useLocation().state as { lote?: Partial<Lote> } | null)?.lote;
  const existente = d.lotes.find((l) => l.id === id);
  const posicao = d.posicoes.find((p) => p.id === busca.get('posicao'));
  if (id !== 'novo' && !existente) return <section className="painel"><p>Lote não encontrado.</p><Link className="voltar" to="/lotes">Lotes e embarques</Link></section>;
  return <Formulario key={id} d={d} inicial={existente} rolar={busca.get('rolar') ?? undefined} trava={busca.get('trava') ?? undefined} novoFrigorifico={busca.get('frigorifico') === 'novo'} sugestao={posicao ? daCompra(d, posicao) : sugestao} />;
}

/** plano da compra; se ela já tem lote e ele está no Multbovinos, com os números de lá */
function daCompra(d: DadosVenda, p: DadosVenda['posicoes'][number]): Partial<Lote> {
  const l = loteDaPosicao(p);
  const mb = noMultbovinos(d, l.nome);
  return mb ? comMultbovinos(l, mb, fazendaDoMultbovinos(mb)) : l;
}

function Formulario({ d, inicial, rolar, trava, novoFrigorifico, sugestao }: { d: DadosVenda; inicial?: Lote; rolar?: string; trava?: string; novoFrigorifico?: boolean; sugestao?: Partial<Lote> }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [editado, setEditado] = useState<Lote | null>(() => (inicial ? null : { nome: '', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 0, engordaGmd: 0, engordaDias: 0, rc: 0, ...sugestao, id: novoId() }));
  const [base, setBase] = useState(inicial);
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [rolada, setRolada] = useState('');
  const [cadastrando, setCadastrando] = useState(!!novoFrigorifico);
  const encerrar = useRef<HTMLElement>(null);
  const venda = useRef<HTMLHeadingElement>(null);
  // veio de um aviso ou da trava: já mostra a parte certa da tela
  useEffect(() => { (rolar || trava ? encerrar : novoFrigorifico ? venda : null)?.current?.scrollIntoView({ block: 'start' }); }, []);
  const l = editado ?? inicial!;
  const m = (x: Partial<Lote>) => { if (!editado) setBase(inicial); setEditado({ ...l, ...x }); setAviso(''); };
  const imposto = (BASE_PADRAO.fazendas as unknown as Record<string, { imposto?: number }>)[l.fazenda]?.imposto ?? 0;
  // lote ainda não salvo: a trava da compra dele já aparece
  const soltas = inicial ? [] : travasSemLote(l.posicaoId, d.travas, d.lotes);
  const travas = soltas.length ? d.travas.map((t) => (soltas.includes(t) ? { ...t, lote: l.nome || 'NOVO LOTE' } : t)) : d.travas;
  const c = contaLote({ ...l, nome: l.nome || 'NOVO LOTE' }, travas, imposto);
  const abertas = c.travas.filter((t) => contratosAbertos(t) > 0);
  const nomeAntigo = editado && editado.frigorificoBP && !inicial?.frigorificoBP ? inicial?.frigorifico : undefined;
  const mesmos = nomeAntigo ? d.lotes.filter((x) => x.id !== l.id && !x.frigorificoBP && x.frigorifico === nomeAntigo).length : 0;
  const dif = l.embarqueNegociado ? diasEntre(c.embarqueProjetado, l.embarqueNegociado) : 0;
  const mb = l.multbovinos;
  const achado = noMultbovinos(d, l.nome);
  const origem = d.posicoes.find((p) => p.id === l.posicaoId);
  const premissas = origem?.premissas;
  const planejado = origem?.nivel ?? origem?.precoPrevisto;
  const rec = l.recria;
  const calculado = !!inicial && ehCalculado(inicial);
  // entrada na engorda: a digitada (ou da planilha) enquanto ninguém confirmou, senão a projetada pela recria
  const entrada = l.engordaData && l.engordaPesoKg ? { data: l.engordaData, pesoKg: l.engordaPesoKg } : c.engordaProjetada;
  const pesagem = entrada && !l.embarcadoEm && !l.terminacaoConfirmada ? pesagemTerminacao(l, entrada.data, achado?.retrato ?? mb) : null;
  const confirmada = l.terminacaoConfirmada || (!!l.engordaData && pesagem?.dias === 0);
  const confirmar = (x: Partial<Lote>) => { const y = { ...x, terminacaoConfirmada: true }; if (inicial) void salvar({ ...l, ...y }, 'Terminação confirmada.'); else m(y); };
  const recalculo = !l.embarcadoEm && !calculado && inicial && achado ? planoDaCalculadora(achado, l.fazenda) : null;

  async function salvar(x: Lote = l, ok = 'Lote salvo.') {
    const e: string[] = [];
    if (!x.nome.trim()) e.push('Informe o nome do lote finalidade.');
    if (!(x.cabecas > 0)) e.push('Informe a quantidade de cabeças.');
    if (!x.recria && !(x.engordaData && x.engordaPesoKg)) e.push('Informe a data e o peso de entrada na engorda, ou planeje a recria.');
    if (x.recria && !(x.recria.data && x.recria.pesoKg > 0)) e.push('Informe a data e o peso de entrada na recria.');
    if (!(x.engordaDias > 0) || !(x.engordaGmd > 0)) e.push('Informe os dias e o GMD da engorda.');
    if (!(x.rc > 0 && x.rc <= 1)) e.push('Informe o rendimento de carcaça (RC).');
    if (!!x.engordaData !== !!x.engordaPesoKg) e.push('Data e peso de entrada na engorda são informados juntos.');
    setErros(e);
    if (e.length) return;
    try {
      if (inicial) await salvarVenda(banco, u, 'lotes', x, editado ? base : inicial);
      else await criarLote(banco, u, { ...x, nome: x.nome.trim().toUpperCase() });
      if (inicial) { setEditado(null); setAviso(ok); }
      else ir(`/lotes/${x.id}`, { replace: true });
    } catch (y) { setErros(errosDe(y)); }
  }

  return (
    <>
      <Titulo voltar={['/lotes', 'Lotes e embarques']} titulo={inicial ? `Lote ${l.nome}` : 'Novo lote finalidade'} sub={inicial && `${nomeFazenda(l.fazenda)} · ${l.sexo} ${l.raca}`} acoes={inicial && !l.embarcadoEm && <Link className="btn" to={`/travas/nova?lote=${l.id}`}>Lançar trava</Link>} />
      <section className="painel">
        <ol className="linha-tempo">
          {rec && <li className={rec.data <= d.hoje ? 'feito' : ''}><b>Recria</b><span>{dataBR(rec.data)}</span><small>{num(rec.pesoKg, 1)} kg</small></li>}
          <li className={c.dataEntradaEngorda <= d.hoje ? 'feito' : ''}><b>Engorda</b><span>{dataBR(c.dataEntradaEngorda)}</span><small>{num(c.pesoEntradaEngordaKg, 1)} kg{l.engordaData ? '' : ' previsto'}</small></li>
          <li className={l.embarcadoEm ? 'feito' : ''}><b>Embarque</b><span>{dataBR(c.dataEmbarque)}</span><small>{num(c.pesoSaidaKg, 1)} kg{l.embarcadoEm ? '' : l.embarqueNegociado ? ' · data negociada' : ' projetado'}</small></li>
          <li className={l.recebido ? 'feito' : ''}><b>Recebimento</b><span>{dataBR(c.dataRecebimento)}</span><small>{brl(l.acerto ?? c.faturamento)}</small></li>
        </ol>
        <Numeros itens={[
          ['Cabeças para venda', num(c.cabecasVenda, 0), l.mortes || l.enfermos ? `${l.mortes ?? 0} mortes, ${l.enfermos ?? 0} enfermos` : undefined],
          ['Arrobas', num(c.arrobas, 0), `${num(c.arrobasPorCabeca)} por cabeça`],
          ['Contratos', num(c.contratos), `${num(c.contratosTravados, 1)} travados`],
          ['Preço', c.preco ? `${brl(c.preco)}/@` : '—', c.precoEhTrava ? 'média das travas' : undefined],
          ['Ponto de equilíbrio', c.equilibrio ? `${brl(c.equilibrio)}/@` : '—', c.equilibrio ? 'sem juros e frete' : 'faltam custos do lote'],
          ['Noventena', c.noventena ? (c.noventena.atende ? 'Liberado' : 'Não atende') : '—', c.noventena ? `libera em ${dataBR(c.noventena.liberadoEm)}` : 'sem data do SISBOV'],
        ]} />
      </section>
      {c.travas.length > 0 && <section className="painel" ref={encerrar} data-campo="encerrar">
        <h2>Liquidação e rolagem</h2>
        <p className="sub">{inicial && !editado ? 'Travas ligadas a este lote.' : 'Salve o lote para liquidar ou rolar as travas.'}</p>
        {rolada && <p className="ok" role="status">Trava rolada. <Link to={`/travas/${rolada}`}>Abrir a nova trava</Link></p>}
        {[...abertas, ...c.travas.filter((t) => !contratosAbertos(t))].map((t) => {
          const aberta = contratosAbertos(t) > 0;
          const s = conferirMes(t.mesVencimento, c.dataEmbarque);
          const n = nomesDeLote(t.lote).length;
          const deste = contratosDoLote(t, l.nome);
          return <div key={t.id} className="trava-do-lote">
            {aberta ? <p className={'avaliacao ' + (s === 'casada' ? 'bom' : s === 'rolar' ? 'ruim' : 'atencao')}><b>{s === 'casada' ? '✓' : s === 'rolar' ? '▲' : '●'} <Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link></b> {num(contratosAbertos(t), 0)} {contratosAbertos(t) === 1 ? 'contrato' : 'contratos'}{n > 1 && ` divididos em ${n} lotes (${num(deste, deste % 1 ? 1 : 0)} deste)`} a {brl(precoFinalTrava(t))}/@, vence em {mesBR(t.mesVencimento)}. {s === 'casada' ? 'Mesmo mês do embarque.' : s === 'rolar' ? 'Vence antes do embarque: rolar.' : 'Vence depois do embarque.'}</p>
              : <p className="sub">{situacaoTrava(t)}: <Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link>, vencimento {mesBR(t.mesVencimento)}.</p>}
            {inicial && !editado && <Encerramento t={t} hoje={d.hoje} lote={inicial.nome} embarque={c.dataEmbarque} equilibrio={c.equilibrio} acaoInicial={rolar === t.id ? 'rolagem' : undefined} podeRolar={!l.embarcadoEm} aoRolar={setRolada} />}
          </div>;
        })}
      </section>}
      {mb && <section className="painel">
        <h2>No Multbovinos</h2>
        <p className="sub">Relatório de {dataBR(mb.em)}</p>
        <Numeros itens={[['Cabeças', num(mb.cabecas, 0), mb.cabecas === c.cabecasVenda ? 'igual ao plano' : `plano tem ${num(c.cabecasVenda, 0)}`], ['Local', mb.local ?? '—'], ['Último peso', mb.ultimoPesoKg ? `${num(mb.ultimoPesoKg, 1)} kg` : '—', dataBR(mb.dataUltimoPeso)], ['Peso inicial', mb.pesoInicialKg ? `${num(mb.pesoInicialKg, 1)} kg` : '—', dataBR(mb.dataEntrada)], ['SISBOV', dataBR(mb.dataSisbov), mb.semSisbov ? `${mb.semSisbov} animais sem data` : 'todos com data']]} />
        {mb.fornecedores.length > 0 && <p className="sub">Origem: {mb.fornecedores.join(', ')}</p>}
        {!l.embarcadoEm && !editado && mb.cabecas !== c.cabecasVenda && <button type="button" className="btn-sec" onClick={() => void salvar({ ...l, cabecas: mb.cabecas, mortes: undefined, enfermos: undefined }, 'Quantidade atualizada.')}>Usar {num(mb.cabecas, 0)} cabeças no plano</button>}
      </section>}
      <section className="painel">
        <h2>Planejamento</h2>
        {calculado && <p className="info">Plano feito pela calculadora com a fazenda, a raça, o sexo e o peso de chegada. O fim da recria sai do último peso do Multbovinos e se ajusta a cada relatório; por isso o GMD da recria é a média desde a entrada. Ao salvar uma mudança, o plano fica como você deixou.</p>}
        {recalculo && <button type="button" className="btn-sec" onClick={() => m(recalculo)}>Refazer pela calculadora</button>}
        {origem && <p className="info">Compra {[origem.pedido, origem.fornecedor, nomeAparte(origem)].filter(Boolean).join(' · ')}.{premissas && <> A calculadora usou GMD de {premissas.diasRecria > 0 && <>{num(premissas.gmdRecria, 3)} na recria ({premissas.diasRecria} dias) e </>}{num(premissas.gmdEngorda, 3)} na engorda ({premissas.diasEngorda} dias).</>}</p>}
        <div className="grade-campos">
          <Texto r="Lote finalidade" v={l.nome} m={(v) => m({ nome: v ?? '' })} lista={nomesParaLote(d)} />
          {!inicial && <Escolha r="Compra ou aparte" v={l.posicaoId} vazio="Sem compra ligada" m={(v) => { const p = d.posicoes.find((x) => x.id === v); m(p ? { ...(p.premissas && { recria: undefined, engordaData: undefined, engordaPesoKg: undefined }), ...loteDaPosicao(p), nome: l.nome || loteDaPosicao(p).nome } : { posicaoId: undefined }); }} op={d.posicoes.filter((p) => p.id === l.posicaoId || contaPosicao(p, []).dataVenda >= d.hoje).map((p) => ({ id: p.id, nome: [p.pedido, p.fornecedor, nomeAparte(p), `${p.cabecas} cab.`].filter(Boolean).join(' · ') }))} />}
          <Escolha r="Fazenda" v={l.fazenda} m={(v) => m({ fazenda: v })} op={FAZENDAS_VENDA.map((f) => ({ id: f, nome: nomeFazenda(f) }))} />
          <Escolha r="Sexo" v={l.sexo} m={(v) => m({ sexo: v })} op={[...new Set(['Macho', 'Fêmea', l.sexo])].filter(Boolean).map((x) => ({ id: x, nome: x }))} />
          <Texto r="Raça" v={l.raca} m={(v) => m({ raca: v ?? '' })} />
          <Numero r="Cabeças" inteiro v={l.cabecas} m={(v) => m({ cabecas: v ?? 0 })} />
          <Numero r="Mortes" inteiro v={l.mortes} m={(v) => m({ mortes: v })} />
          <Numero r="Enfermos" inteiro v={l.enfermos} m={(v) => m({ enfermos: v })} />
          <Texto r="Entrada no SISBOV" tipo="date" v={l.dataSisbov} m={(v) => m({ dataSisbov: v })} />
        </div>
        {!l.embarcadoEm && (achado && l.multbovinos?.em !== achado.retrato.em ? <div className="planejado">
          <div><b>{achado.nome} está no Multbovinos: {num(achado.retrato.cabecas, 0)} cabeças{achado.retrato.local ? `, ${achado.retrato.local}` : ''}</b><span>{achado.retrato.pesoInicialKg ? `Peso de entrada ${num(achado.retrato.pesoInicialKg, 1)} kg, já com a quebra de viagem. ` : ''}Relatório de {dataBR(achado.retrato.em)}.</span></div>
          <button type="button" className="btn-sec" onClick={() => m(comMultbovinos(l, achado, fazendaDoMultbovinos(achado)))}>Usar estes dados</button>
        </div> : !achado && l.nome && !mb && <p className="sub">{d.lotesMb.length ? `${l.nome} não está no último relatório do Multbovinos. ` : 'A lista de lotes do Multbovinos ainda não foi trazida. '}<Link to="/importar">Trazer do Multbovinos</Link></p>)}
        <label className="check"><input type="checkbox" checked={!!rec} onChange={(e) => m({ recria: e.target.checked ? { data: d.hoje, pesoKg: 0, gmd: 0, dias: 0 } : undefined })} />O lote passa pela recria</label>
        {rec && <div className="grade-campos fase">
          <Texto r="Pasto" v={rec.pasto} m={(v) => m({ recria: { ...rec, pasto: v } })} />
          <Texto r="Entrada na recria" tipo="date" v={rec.data} m={(v) => m({ recria: { ...rec, data: v ?? '' } })} />
          <Numero r="Peso de entrada na recria (kg)" v={rec.pesoKg} m={(v) => m({ recria: { ...rec, pesoKg: v ?? 0 } })} dica="Peso na chegada, já com a quebra de viagem (é o do Multbovinos)." />
          <Numero r="GMD da recria (kg/dia)" v={rec.gmd} m={(v) => m({ recria: { ...rec, gmd: v ?? 0 } })} />
          <Numero r="Dias de recria" inteiro v={rec.dias} m={(v) => m({ recria: { ...rec, dias: v ?? 0 } })} />
          <Numero r="Custo da recria (R$/dia)" v={l.custoDiaRecria} m={(v) => m({ custoDiaRecria: v })} />
        </div>}
        <h3>Engorda</h3>
        {entrada && !l.embarcadoEm && (confirmada ? <p className="sub"><b>Terminação confirmada</b> desde {dataBR(entrada.data)}, com {num(entrada.pesoKg, 1)} kg. <button type="button" className="link" onClick={() => m({ terminacaoConfirmada: undefined, ...(rec && { engordaData: undefined, engordaPesoKg: undefined }) })}>Desfazer</button></p>
          : !pesagem ? <p className="sub">O Multbovinos ainda não tem pesagem deste lote.</p>
          : pesagem.serve ? <div className="planejado" data-campo="terminacao">
            <div><b>Última pesagem no Multbovinos: {num(pesagem.pesoKg, 1)} kg em {dataBR(pesagem.data)}{pesagem.local ? `, ${pesagem.local}` : ''}</b>
              <span>{pesagem.dias === 0 ? 'No dia planejado' : `${num(Math.abs(pesagem.dias), 0)} ${Math.abs(pesagem.dias) === 1 ? 'dia' : 'dias'} ${pesagem.dias < 0 ? 'antes' : 'depois'} do planejado`} ({dataBR(entrada.data)}, {num(entrada.pesoKg, 1)} kg).{pesagem.daChegada && ' Atenção: é a pesagem da chegada, o lote ainda não foi pesado de novo.'} O lote já está na terminação?</span></div>
            <div className="botoes"><button type="button" className="btn" onClick={() => confirmar({ engordaData: pesagem.data, engordaPesoKg: pesagem.pesoKg })}>Confirmar terminação</button>
              {l.engordaData && <button type="button" className="btn-sec" onClick={() => confirmar({})}>Manter {dataBR(l.engordaData)}</button>}</div>
          </div>
          : <p className="sub">A última pesagem no Multbovinos é de {dataBR(pesagem.data)} ({num(pesagem.pesoKg, 1)} kg), a mais de 90 dias do planejado. O botão de confirmação aparece quando houver uma pesagem mais próxima.</p>)}
        <div className="grade-campos">
          <Texto r="Baia" v={l.baia} m={(v) => m({ baia: v })} />
          <Texto r={rec ? 'Entrada real na engorda' : 'Entrada na engorda'} tipo="date" v={l.engordaData} m={(v) => m({ engordaData: v })} dica={c.engordaProjetada && `Projetada: ${dataBR(c.engordaProjetada.data)}`} />
          <Numero r={rec ? 'Peso real de entrada (kg)' : 'Peso de entrada (kg)'} v={l.engordaPesoKg} m={(v) => m({ engordaPesoKg: v })} dica={c.engordaProjetada && `Projetado: ${num(c.engordaProjetada.pesoKg, 1)} kg. Ao preencher o real, o embarque se ajusta sozinho.`} />
          <Numero r="GMD da engorda (kg/dia)" v={l.engordaGmd} m={(v) => m({ engordaGmd: v ?? 0 })} />
          <Numero r="Dias de engorda" inteiro v={l.engordaDias} m={(v) => m({ engordaDias: v ?? 0 })} />
          <Numero r="RC (%)" pct v={l.rc} m={(v) => m({ rc: v ?? 0 })} />
          <Numero r="Custo da engorda (R$/dia)" v={l.custoDiaEngorda} m={(v) => m({ custoDiaEngorda: v })} />
          <Numero r="Valor de compra (R$/cab)" v={l.valorCompraCab} m={(v) => m({ valorCompraCab: v })} />
        </div>
        <h3 ref={venda} data-campo="venda">Venda e recebimento</h3>
        <div className="projetado"><Numeros itens={[
          ['Embarque projetado', dataBR(c.embarqueProjetado), `${num(l.engordaDias, 0)} dias de engorda`],
          ['Peso projetado no embarque', `${num(c.pesoSaidaKg, 1)} kg`, `${num(c.arrobasPorCabeca)} @ por cabeça`],
          ['Preço do derivativo', c.precoDerivativo ? `${brl(c.precoDerivativo)}/@` : '—', c.precoDerivativo ? (abertas.length > 1 ? 'média das travas' : 'com base, bônus e opção') : planejado ? `sem trava. Planejado na compra: ${brl(planejado)}/@` : 'sem trava neste lote'],
        ]} /></div>
        <div className="grade-campos">
          <label>Frigorífico do abate<SelecaoFrigorifico l={l} lista={d.frigorificos} rotulo="Frigorífico do abate" aoEscolher={(bp) => { if (bp === '+') { setCadastrando(true); return; } const f = d.frigorificos.find((x) => x.numeroBP === bp); m({ frigorifico: f?.nome, frigorificoBP: f?.numeroBP }); }} />
            {l.frigorifico && !l.frigorificoBP && <small>Nome da planilha, sem BP. Escolha um do cadastro.</small>}</label>
          <Texto r="Data negociada com o frigorífico" tipo="date" v={l.embarqueNegociado} m={(v) => m({ embarqueNegociado: v })} dica={!l.embarqueNegociado ? 'Vazia usa a projetada.' : dif ? `${num(Math.abs(dif), 0)} ${Math.abs(dif) === 1 ? 'dia' : 'dias'} ${dif < 0 ? 'antes' : 'depois'} da projetada: cerca de ${num(c.pesoSaidaKg + dif * l.engordaGmd, 1)} kg.` : 'Igual à projetada.'} />
          <Texto r="Embarcado em" tipo="date" v={l.embarcadoEm} m={(v) => m({ embarcadoEm: v })} dica="Preencha só depois do embarque." />
          <Numero r="Preço de venda (R$/@)" v={l.precoVenda ?? c.precoDerivativo} m={(v) => m({ precoVenda: v })} dica={l.precoVenda != null ? (c.precoDerivativo ? `Digitado. O do derivativo é ${brl(c.precoDerivativo)}: apague para voltar a ele.` : 'Digitado.') : c.precoDerivativo ? 'Veio do derivativo.' : 'Virá do derivativo quando houver trava.'} />
          <Texto r="OV" v={l.ov} m={(v) => m({ ov: v })} />
          <Texto r="Recebimento previsto" tipo="date" v={l.recebimentoEm} m={(v) => m({ recebimentoEm: v })} />
          <Numero r="Acerto do frigorífico (R$)" v={l.acerto} m={(v) => m({ acerto: v })} dica={l.acerto != null && c.faturamento ? `Diferença do previsto: ${brl(l.acerto - c.faturamento)}` : undefined} />
          <label className="check"><input type="checkbox" checked={!!l.balcao} onChange={(e) => m({ balcao: e.target.checked || undefined })} />Venda no balcão (preço do dia)</label>
          <label className="check"><input type="checkbox" checked={!!l.recebido} onChange={(e) => m({ recebido: e.target.checked || undefined })} />Pagamento recebido</label>
          <Texto largo r="Observação" v={l.observacao} m={(v) => m({ observacao: v })} />
        </div>
        {cadastrando && <NovoParceiro tipo="frigorifico" nome={l.frigorificoBP ? undefined : l.frigorifico} aoCancelar={() => setCadastrando(false)} aoCriar={(b) => { setCadastrando(false); m({ frigorifico: b.nome, frigorificoBP: b.numeroBP }); }} />}
        {mesmos > 0 && <div className="planejado"><div><b>{mesmos} {mesmos === 1 ? 'outro lote tem' : 'outros lotes têm'} o nome antigo “{nomeAntigo}”</b><span>Trocar também para {rotuloBP(l.frigorificoBP!, l.frigorifico!)}.</span></div>
          <button type="button" className="btn-sec" onClick={() => void trocarFrigorifico(banco, u, nomeAntigo!, { numeroBP: l.frigorificoBP!, nome: l.frigorifico! }, l.id).then((q) => setAviso(`${q} ${q === 1 ? 'lote trocado' : 'lotes trocados'}. Falta salvar este.`), (x) => setErros(errosDe(x)))}>Trocar nos outros</button></div>}
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editado} onClick={() => void salvar()}>Salvar lote</button>
          {editado && inicial && <button type="button" className="btn-sec" onClick={() => { setEditado(null); setErros([]); }}>Desfazer</button>}
          {inicial && !editado && !calculado && <button type="button" className="btn-sec perigo" onClick={() => { if (confirm(`Excluir o lote ${l.nome}?`)) void excluirVenda(banco, u, 'lotes', l.id).then(() => ir('/lotes')); }}>Excluir lote</button>}
        </div>
      </section>
    </>
  );
}
