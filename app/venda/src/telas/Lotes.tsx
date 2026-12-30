import { INICIO } from '../../../src/dominio/venda/inicio';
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
import type { Congelados } from '../../../src/dominio/congelar';
import { congeladosLote, entradaConfirmada, podeRefazer } from '../../../src/dominio/venda/congelar';
import { AvisoCongelado, CamposCongelados } from '../../../src/ui/Congelado';
import { BASE_PADRAO } from '../../../src/dominio/precificacao/motor';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { NovoParceiro } from '../../../src/ui/NovoParceiro';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useGuardado } from '../../../src/ui/guardado';
import { podeMexer, podeVer } from '../../../src/dominio/acessos';
import { comMultbovinos, contaLote, contratosAbertos, contratosDoLote, nomesDeLote, situacaoTrava, contaPosicao, FAZENDAS_VENDA, loteDaPosicao, nomeAparte, nomeFerramenta, entradasPossiveis, posicoesSemLote, precoFinalTrava, sisbovDoLote, situacaoNoventena, somarAcertos, travasSemLote, type Lote } from '../../../src/dominio/venda/plataforma';
import { castracaoMuda, ehCalculado, planoDaCalculadora } from '../../../src/dominio/venda/lote-calculado';
import { textoPrazo } from '../../../src/dominio/calendario';
import { avisosDoDia, comPrazo, diaMaisPerto, diaSemana, type AvisoEmbarque } from '../../../src/dominio/venda/dia-embarque';
import { conferirMes, noventena } from '../../../src/dominio/venda/trava';
import { fazendaDoMultbovinos, mesBR, mesCurto, nomeFazenda, nomesParaLote, noMultbovinos, type DadosVenda } from '../dados';
import { fFazenda, fDia, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { AvisosEmbarque } from './AvisosEmbarque';
import { Embarcados, PlanejadoRealizado } from './Embarcados';
import { EntradaEngorda } from './Engorda';
import { Encerramento } from './Encerramento';
import { Duplo, Erros, Escolha, Numero, Numeros, Progresso, Texto, Titulo } from '../ui';
import { nomeFrigorifico, rotuloFrigorifico } from '../../../src/dominio/venda/frigorificos';
import { BotaoRobo } from './Robo';
import { DietaDoLote } from './Dieta';
import { dietaAtual, entradaPelaDieta, NOME_FASE } from '../../../src/dominio/venda/dieta';

type Linha = { l: Lote; c: ReturnType<typeof contaLote> };
/** Frigorífico direto na lista: escolhe do cadastro e já grava. */
function Frigorifico({ l, lista }: { l: Lote; lista: ParceiroBP[] }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [erro, setErro] = useState('');
  async function gravar(bp: string) {
    if (bp === '+') { ir(`/lotes/${l.id}?frigorifico=novo`); return; }
    const f = lista.find((x) => x.numeroBP === bp);
    try { await salvarVenda(banco, u, 'lotes', { ...l, frigorifico: f && nomeFrigorifico(f), frigorificoBP: f?.numeroBP }, l); setErro(''); } catch (e) { setErro(errosDe(e).join(' ')); }
  }
  return <span onClick={(e) => e.stopPropagation()}><SelecaoFrigorifico preso={!podeMexer(u, 'lotes') || (!!l.embarcadoEm && !!l.frigorificoBP)} l={l} lista={lista} classe="na-lista" rotulo={`Frigorífico do lote ${l.nome}`} aoEscolher={(bp) => void gravar(bp)} />{erro && <small className="negativo">{erro}</small>}</span>;
}
/** Só o que está no cadastro. O nome antigo, da planilha, continua aparecendo até ganhar o nº BP. */
function SelecaoFrigorifico(p: { preso?: boolean; l: Lote; lista: ParceiroBP[]; aoEscolher: (bp: string) => void; classe?: string; rotulo: string }) {
  const { l } = p;
  const antigo = l.frigorifico && !p.lista.some((x) => x.numeroBP === l.frigorificoBP);
  return <select disabled={p.preso} className={p.classe} aria-label={p.rotulo} value={antigo ? 'antigo' : l.frigorificoBP ?? ''} onChange={(e) => p.aoEscolher(e.target.value)}>
    <option value="">Definir</option>
    {antigo && <option value="antigo" disabled>{l.frigorificoBP ? `${l.frigorificoBP} – ${l.frigorifico}` : `${l.frigorifico} (sem BP)`}</option>}
    {p.lista.map((x) => <option key={x.numeroBP} value={x.numeroBP}>{rotuloFrigorifico(x)}</option>)}
    <option value="+">Cadastrar frigorífico…</option>
  </select>;
}

const NOVENTENA = { liberado: ['Liberado', 's-liquidada'], aguarda: ['Aguardando', 's-parcial'], nao_atende: ['Não atende', 's-falta'] } as const;
/** Data com o dia da semana embaixo e a marca de aviso. */
function DataEmbarque({ data, l, avisos }: { data: string; l: Lote; avisos: AvisoEmbarque[] }) {
  const a = l.embarcadoEm ? [] : avisosDoDia(data, avisos, l);
  return <span className="duplo" title={a.join(' ') || undefined}><span>{dataBR(data)}</span><small className={a.length ? 'dia-ruim' : ''}>{a.length > 0 && '▲ '}{diaSemana(data)}</small></span>;
}

const colunas = (frigorificos: ParceiroBP[], avisos: AvisoEmbarque[], hoje: string): Coluna<Linha>[] => [
  { id: 'nome', titulo: 'Lote', texto: ({ l }) => l.nome, celula: ({ l }) => <Duplo forte a={l.nome} b={`${l.sexo} ${l.raca}`} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ l }) => nomeFazenda(l.fazenda), visivel: false },
  { id: 'animal', titulo: 'Animal', texto: ({ l }) => `${l.sexo} ${l.raca}`, visivel: false },
  { id: 'cab', titulo: 'Cabeças', numero: true, texto: ({ c }) => num(c.cabecasVenda, 0) },
  { id: 'baia', titulo: 'Local', texto: ({ l }) => l.baia ?? l.recria?.pasto ?? '—' },
  { id: 'peso', titulo: 'Peso saída kg', numero: true, texto: ({ c }) => num(c.pesoSaidaKg, 1), visivel: false },
  { id: 'arr', titulo: '@', numero: true, texto: ({ c }) => num(c.arrobas, 0) },
  { id: 'embarque', titulo: 'Embarque', texto: ({ c }) => c.dataEmbarque, celula: ({ c, l }) => <DataEmbarque data={c.dataEmbarque} l={l} avisos={avisos} /> },
  { id: 'frigorifico', titulo: 'Frigorífico', texto: ({ l }) => l.frigorifico ?? '—', celula: ({ l }) => (l.embarcadoEm ? l.frigorifico ?? '—' : <Frigorifico l={l} lista={frigorificos} />) },
  { id: 'negociado', titulo: 'Data negociada', texto: ({ l }) => l.embarqueNegociado ?? '—', celula: ({ l }) => (l.embarqueNegociado ? dataBR(l.embarqueNegociado) : '—'), visivel: false },
  { id: 'noventena', titulo: 'Noventena', texto: ({ c }) => (c.noventena ? NOVENTENA[situacaoNoventena(c.noventena, hoje)][0] : 'Sem data'), celula: ({ c }) => (c.noventena ? <Duplo a={<span className={'chip ' + NOVENTENA[situacaoNoventena(c.noventena, hoje)][1]}>{NOVENTENA[situacaoNoventena(c.noventena, hoje)][0]}</span>} b={`${c.noventena.liberadoEm <= hoje ? 'desde' : 'libera'} ${dataBR(c.noventena.liberadoEm)}`} /> : <span className="apagado">Sem data</span>) },
  { id: 'trava', titulo: 'Contratos travados', texto: ({ c }) => `${num(c.contratosTravados, 1)} de ${num(c.contratos, 1)}`, celula: ({ c }) => <Progresso feito={Math.round(c.contratosTravados * 10) / 10} total={Math.round(c.contratos * 10) / 10} /> },
  { id: 'preco', titulo: 'Trava R$/@', numero: true, texto: ({ c }) => brl(c.precoEhTrava ? c.precoTravado : c.preco), celula: ({ c }) => (c.precoEhTrava ? <Duplo a={brl(c.precoTravado)} b={`com bônus ${brl(c.precoDerivativo)}`} /> : brl(c.preco)) },
  { id: 'bonus', titulo: 'Com bonificação R$/@', numero: true, texto: ({ c }) => brl(c.preco), visivel: false },
  { id: 'dieta', titulo: 'Dieta', texto: ({ l }) => dietaAtual(l.multbovinos?.dieta, l.multbovinos?.em ?? hoje)?.nome ?? '—', celula: ({ l }) => { const x = dietaAtual(l.multbovinos?.dieta, l.multbovinos?.em ?? hoje); return x ? <Duplo a={NOME_FASE[x.fase]} b={`${x.nome}, ${x.parada ? `até ${dataBR(x.ate)}` : `desde ${dataBR(x.de)}`}`} /> : '—'; }, visivel: false },
  { id: 'consumo', titulo: 'Consumo MS kg/cab/dia', numero: true, texto: ({ l }) => num(l.multbovinos?.dieta?.msDia, 2), visivel: false },
  { id: 'gpd', titulo: 'GPD kg/dia', numero: true, texto: ({ l }) => num(l.multbovinos?.gpd, 3), visivel: false },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês do embarque', ({ c }) => c.dataEmbarque), fDia('Dia do embarque', ({ c }) => c.dataEmbarque), fFazenda(({ l }) => l.fazenda), fTipo(({ c }) => c.travas.map((t) => t.ferramenta)),
  { id: 'frigorifico', r: 'Frigorífico', de: ({ l }) => [l.frigorifico], sem: 'A definir' }, { id: 'lote', r: 'Lote', de: ({ l }) => [l.nome] },
];

export function ListaLotes({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useGuardado<'fazenda' | 'engorda' | 'programacao' | 'embarcados' | 'semlote'>('lotes', 'fazenda');
  const [avisos, setAvisos] = useState(false);
  const todas = useMemo(() => d.lotes.filter((l) => !l.embarcadoEm).map((l) => ({ l, c: contaLote(l, d.travas) }))
    .sort((a, b) => a.c.dataEmbarque.localeCompare(b.c.dataEmbarque)), [d]);
  const u = useUsuario();
  const mexe = podeMexer(u, 'lotes'), verTravas = podeVer(u, 'travas');
  const cols = useMemo(() => colunas(d.frigorificos, d.avisosEmbarque, d.hoje).filter((c) => verTravas || c.id !== 'trava'), [d.frigorificos, d.avisosEmbarque, d.hoje, verTravas]);
  const { filtradas: linhas, barra } = useFiltros('lotes', todas, FILTROS);
  const semLote = useMemo(() => posicoesSemLote(d.posicoes, d.lotes).map((p) => ({ p, c: contaPosicao(p, d.travas) })).filter((x) => x.c.dataVenda >= d.hoje).sort((a, b) => a.c.dataVenda.localeCompare(b.c.dataVenda)), [d]);
  const calculados = linhas.filter(({ l }) => ehCalculado(l)).length;
  const meses = [...new Set(linhas.map((x) => x.c.dataEmbarque.slice(0, 7)))];
  return (
    <>
      <Titulo titulo="Lotes e embarques" sub={ver === 'embarcados' ? `Embarques registrados no Multbovinos desde ${dataBR(INICIO)}` : ver === 'engorda' ? 'Programação de quem sai da recria' : `${linhas.length} ${linhas.length === 1 ? 'lote' : 'lotes'}, ${num(linhas.reduce((s, x) => s + x.c.cabecasVenda, 0), 0)} cabeças`} acoes={<><button type="button" className="btn-sec" aria-expanded={avisos} onClick={() => setAvisos(!avisos)}>Avisos e feriados</button><BotaoRobo /><Link className="btn" to="/lotes/novo">Criar lote</Link></>} />
      {avisos && (mexe ? <AvisosEmbarque d={d} /> : <><p className="info">Seu acesso aqui é só para ver.</p><fieldset disabled className="so-ver"><AvisosEmbarque d={d} /></fieldset></>)}
      <div className="segmentado">{([['fazenda', 'Na fazenda'], ['engorda', 'Entrada na engorda'], ['programacao', 'Programação'], ['embarcados', 'Embarcados'], ['semlote', `Compras sem lote (${semLote.length})`]] as const).filter(([k]) => k !== 'semlote' || (mexe && verTravas)).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
      {ver === 'semlote' ? <section className="painel">
        <h2>Compras sem lote finalidade</h2>
        <p className="sub">O lote nasce com o GMD da recria e da engorda, os dias, o rendimento e os custos usados para calcular a compra.</p>
        <ul className="lista-sem-lote">{semLote.map(({ p, c }) => <li key={p.id}>
          <Duplo forte a={[p.fornecedor ?? p.pedido ?? 'Compra', nomeAparte(p)].filter(Boolean).join(' · ')} b={`${num(p.cabecas, 0)} cab. · ${p.sexo} ${p.raca} · ${nomeFazenda(p.fazenda)}`} />
          <Duplo a={p.premissas ? `GMD ${p.premissas.diasRecria ? `${num(p.premissas.gmdRecria, 3)} recria · ` : ''}${num(p.premissas.gmdEngorda, 3)} engorda` : 'Sem premissas da calculadora'} b={`venda em ${dataBR(c.dataVenda)}`} />
          <Link className="btn-sec" to={`/lotes/novo?posicao=${encodeURIComponent(p.id)}`}>Criar lote</Link>
        </li>)}</ul>
        {!semLote.length && <p className="sub">Todas as compras já têm lote finalidade.</p>}
      </section> : ver === 'embarcados' ? <Embarcados d={d} /> : ver === 'engorda' ? <EntradaEngorda d={d} /> : <>
      {barra}
      <section className="painel">
        {ver === 'fazenda' && calculados > 0 && <p className="sub">{calculados} {calculados === 1 ? 'lote veio' : 'lotes vieram'} do Multbovinos com o plano da calculadora: GMD, dias, rendimento e custos. Abra o lote para ajustar.{d.semPlano.length > 0 && ` Sem peso ou premissa para calcular: ${d.semPlano.map((m) => m.nome).join(', ')}.`}</p>}
        {ver !== 'programacao' ? <TabelaPaginada key={ver} aba={ver} titulo="Lotes" linhas={linhas} colunas={cols} chave={(x) => x.l.id} aoAbrir={(x) => ir(`/lotes/${x.l.id}`)} nomeExportacao="lotes" buscaPlaceholder="Lote, baia ou frigorífico" vazio="Nenhum lote com estes filtros." />
          : <div className="programacao">{meses.map((m) => { const xs = linhas.filter((x) => x.c.dataEmbarque.startsWith(m)); return (
            <section key={m}><h3>{mesCurto(m)} <small>{num(xs.reduce((s, x) => s + x.c.cabecasVenda, 0), 0)} cab. · {num(xs.reduce((s, x) => s + x.c.arrobas, 0), 0)} @</small></h3>
              <ul>{xs.map(({ l, c }) => { const ruim = avisosDoDia(c.dataEmbarque, d.avisosEmbarque, l); return <li key={l.id} className={c.dataEmbarque < d.hoje ? 'atrasado' : ''}><Link to={`/lotes/${l.id}`} title={ruim.join(' ') || undefined}><time>{c.dataEmbarque.slice(8)}<small className={ruim.length ? 'dia-ruim' : ''}>{ruim.length > 0 && '▲ '}{diaSemana(c.dataEmbarque)}</small></time><b>{l.nome}</b><span>{num(c.cabecasVenda, 0)} {l.sexo.toLowerCase()} {l.raca}{l.baia ? ` · ${l.baia}` : ''}</span><em>{l.frigorifico ?? 'Definir frigorífico'}</em></Link></li>; })}</ul></section>); })}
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
  const [corrigindo, setCorrigindo] = useState(false);
  const [outra, setOutra] = useState<{ data?: string; pesoKg?: number }>();
  const [cadastrando, setCadastrando] = useState(!!novoFrigorifico);
  const encerrar = useRef<HTMLElement>(null);
  const venda = useRef<HTMLHeadingElement>(null);
  // veio de um aviso ou da trava: já mostra a parte certa da tela
  useEffect(() => { (rolar || trava ? encerrar : novoFrigorifico ? venda : null)?.current?.scrollIntoView({ block: 'start' }); }, []);
  const l = comPrazo(editado ?? inicial!, d.avisosEmbarque);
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
  // lote que o sistema calculou e ninguém salvou ainda não congela
  const presos = calculado ? {} : congeladosLote(inicial, d.travas);
  const campos: Congelados = corrigindo ? {} : presos;
  // entrada na engorda: a digitada (ou da planilha) enquanto ninguém confirmou, senão a projetada pela recria
  const entrada = l.engordaData && l.engordaPesoKg ? { data: l.engordaData, pesoKg: l.engordaPesoKg } : c.engordaProjetada;
  const pesagens = entrada && !l.embarcadoEm && !l.terminacaoConfirmada ? entradasPossiveis(achado?.retrato ?? mb, entrada.data) : [];
    // a data que veio da planilha é a mesma de uma pesagem: já está certa
  const confirmada = entradaConfirmada(l, achado?.retrato ?? mb);
  const doMb = achado?.retrato ?? mb;
  const comendo = doMb && dietaAtual(doMb.dieta, doMb.em);
  const pelaDieta = l.embarcadoEm ? undefined : entradaPelaDieta(doMb, l.recria?.gmd);
  // comendo recria, a última pesagem não é a entrada na engorda
  const aindaRecria = !!comendo && !comendo.parada && comendo.fase !== 'terminacao' && comendo.fase !== 'outra';
  const sugerida = aindaRecria || pelaDieta ? undefined : pesagens.find((x) => x.sugerida);
  const acerto = somarAcertos(l.embarques ?? []);
  const embarcadas = (l.embarques ?? []).reduce((s, e) => s + e.cabecas, 0);
  const acertoParcial = !!acerto && acerto.animais < embarcadas;
  const diaRuim = l.embarcadoEm ? [] : avisosDoDia(c.dataEmbarque, d.avisosEmbarque, l);
  const diaBom = diaRuim.length ? diaMaisPerto(c.dataEmbarque, d.avisosEmbarque, l, d.hoje) : undefined;
  const confirmar = (x: Partial<Lote>) => { const y = { ...x, terminacaoConfirmada: true }; if (inicial) void salvar({ ...l, ...y }, 'Terminação confirmada.'); else m(y); };
  const refeito = !calculado && inicial && achado && (podeRefazer(l, achado.retrato) || (corrigindo && !l.embarcadoEm)) ? planoDaCalculadora(achado, l.fazenda, l.castrado) : null;
  const cRefeito = refeito && contaLote({ ...l, ...refeito, embarqueNegociado: undefined }, [], imposto);
  // o Multbovinos não informa a castração, e no Angus macho ela muda a conta
  const perguntaCastrado = castracaoMuda(achado?.raca ?? l.raca, l.sexo);
  const castrar = (castrado?: boolean) => m({ castrado, ...(calculado && achado && planoDaCalculadora(achado, l.fazenda, castrado)) });
  const faltaCastrado = perguntaCastrado && l.castrado === undefined && (calculado || !!refeito);
  // já está igual ao da calculadora: não há o que refazer
  const recalculo = cRefeito && (['engordaGmd', 'engordaDias', 'rc', 'custoDiaEngorda', 'custoDiaRecria'].some((k) => l[k as keyof Lote] !== refeito![k as keyof Lote])
    || cRefeito.dataEntradaEngorda !== c.dataEntradaEngorda || Math.abs(cRefeito.pesoEntradaEngordaKg - c.pesoEntradaEngordaKg) >= 0.05) ? cRefeito : null;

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
      if (inicial) await salvarVenda(banco, u, 'lotes', x, editado ? base : inicial, corrigindo);
      else await criarLote(banco, u, { ...x, nome: x.nome.trim().toUpperCase() });
      if (inicial) { setEditado(null); setCorrigindo(false); setAviso(ok); }
      else ir(`/lotes/${x.id}`, { replace: true });
    } catch (y) { setErros(errosDe(y)); }
  }

  return (
    <CamposCongelados.Provider value={campos}>
      <Titulo voltar={['/lotes', 'Lotes e embarques']} titulo={inicial ? `Lote ${l.nome}` : 'Novo lote finalidade'} sub={inicial && `${nomeFazenda(l.fazenda)} · ${l.sexo} ${l.raca}`} acoes={inicial && !l.embarcadoEm && podeMexer(u, 'travas') && <Link className="btn" to={`/travas/nova?lote=${l.id}`}>Lançar trava</Link>} />
      <section className="painel">
        <ol className="linha-tempo">
          {rec && <li className={rec.data <= d.hoje ? 'feito' : ''}><b>Recria</b><span>{dataBR(rec.data)}</span><small>{num(rec.pesoKg, 1)} kg</small></li>}
          <li className={c.dataEntradaEngorda <= d.hoje ? 'feito' : ''}><b>Engorda</b><span>{dataBR(c.dataEntradaEngorda)}</span><small>{num(c.pesoEntradaEngordaKg, 1)} kg{l.engordaData ? '' : ' previsto'}</small></li>
          <li className={l.embarcadoEm ? 'feito' : ''}><b>Embarque</b><span>{dataBR(c.dataEmbarque)}</span><small className={diaRuim.length ? 'dia-ruim' : ''}>{diaRuim.length > 0 && '▲ '}{diaSemana(c.dataEmbarque)}</small><small>{num(c.pesoSaidaKg, 1)} kg{l.embarcadoEm ? '' : l.embarqueNegociado ? ' · data negociada' : ' projetado'}</small></li>
          <li className={l.acerto != null && c.dataRecebimento <= d.hoje ? 'feito' : ''}><b>Recebimento</b><span>{dataBR(c.dataRecebimento)}</span><small>{brl(l.acerto ?? c.faturamento)}</small></li>
        </ol>
        <Numeros itens={[
          ['Cabeças para venda', num(c.cabecasVenda, 0), l.mortes || l.enfermos ? `${l.mortes ?? 0} mortes, ${l.enfermos ?? 0} enfermos` : undefined],
          ['Arrobas', num(c.arrobas, 0), `${num(c.arrobasPorCabeca)} por cabeça`],
          ['Contratos', num(c.contratos), podeVer(u, 'travas') ? `${num(c.contratosTravados, 1)} travados` : undefined],
          c.precoEhTrava ? ['Preço da trava', `${brl(c.precoTravado)}/@`, `com bonificação: ${brl(c.preco)}/@`] : ['Preço', c.preco ? `${brl(c.preco)}/@` : '—', c.preco ? 'digitado no lote' : undefined],
          ['Ponto de equilíbrio', c.equilibrio ? `${brl(c.equilibrio)}/@` : '—', c.equilibrio ? 'sem juros e frete' : 'faltam custos do lote'],
          ['Noventena', c.noventena ? NOVENTENA[situacaoNoventena(c.noventena, d.hoje, !!l.embarcadoEm)][0] : '—', c.noventena ? `${c.noventena.liberadoEm <= d.hoje ? 'liberado desde' : 'libera em'} ${dataBR(c.noventena.liberadoEm)}, 90 dias da certificação` : 'sem data do SISBOV'],
        ]} />
        {doMb?.sisbovDepois && !l.embarcadoEm && <p className="info">{doMb.sisbovDepois.animais} {doMb.sisbovDepois.animais === 1 ? 'animal foi certificado' : 'animais foram certificados'} depois do lote e só {doMb.sisbovDepois.animais === 1 ? 'libera' : 'liberam'} em {dataBR(noventena(doMb.sisbovDepois.data, c.dataEmbarque).liberadoEm)}.{!noventena(doMb.sisbovDepois.data, c.dataEmbarque).atende && ' Separe antes do embarque.'}</p>}
        {diaRuim.length > 0 && <div className="planejado" data-campo="dia-embarque"><div><b>▲ Confira o dia do embarque</b><span>{diaRuim.join(' ')}</span></div>{diaBom && <button type="button" className="btn-sec" onClick={() => m({ embarqueNegociado: diaBom })}>Usar {diaSemana(diaBom)}, {dataBR(diaBom)}</button>}</div>}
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
            {aberta ? <p className={'avaliacao ' + (s === 'casada' ? 'bom' : s === 'rolar' ? 'ruim' : 'atencao')}><b>{s === 'casada' ? '✓' : s === 'rolar' ? '▲' : '●'} <Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link></b> {num(contratosAbertos(t), 0)} {contratosAbertos(t) === 1 ? 'contrato' : 'contratos'}{n > 1 && ` divididos em ${n} lotes (${num(deste, deste % 1 ? 1 : 0)} deste)`} a {brl(t.valorTravado)}/@{Math.abs(precoFinalTrava(t) - t.valorTravado) >= 0.005 && <> ({brl(precoFinalTrava(t))}/@ com bonificação)</>}, vence em {mesBR(t.mesVencimento)}. {s === 'casada' ? 'Mesmo mês do embarque.' : s === 'rolar' ? 'Vence antes do embarque: rolar.' : 'Vence depois do embarque.'}</p>
              : <p className="sub">{situacaoTrava(t)}: <Link to={`/travas/${t.id}`}>{nomeFerramenta(t.ferramenta)} {t.contraparte}</Link>, vencimento {mesBR(t.mesVencimento)}.</p>}
            {inicial && !editado && <Encerramento t={t} hoje={d.hoje} lote={inicial.nome} embarque={c.dataEmbarque} equilibrio={c.equilibrio} acaoInicial={rolar === t.id ? 'rolagem' : undefined} podeRolar={!l.embarcadoEm} aoRolar={setRolada} />}
          </div>;
        })}
      </section>}
      <PlanejadoRealizado l={l} c={c} />
      {mb && <section className="painel">
        <h2>No Multbovinos</h2>
        <p className="sub">Relatório de {dataBR(mb.em)}</p>
        <Numeros itens={[['Cabeças', num(mb.cabecas, 0), mb.cabecas === c.cabecasVenda ? 'igual ao plano' : `plano tem ${num(c.cabecasVenda, 0)}`], ['Local', mb.local ?? '—'], ['Último peso', mb.ultimoPesoKg ? `${num(mb.ultimoPesoKg, 1)} kg` : '—', dataBR(mb.dataUltimoPeso)], ['Peso inicial', mb.pesoInicialKg ? `${num(mb.pesoInicialKg, 1)} kg` : '—', dataBR(mb.dataEntrada)], ['GPD', mb.gpd ? num(mb.gpd, 3) : '—', mb.gpd ? 'kg por dia até a última pesagem' : 'vem no próximo relatório'], ['SISBOV', dataBR(mb.dataSisbov), mb.semSisbov ? `${mb.semSisbov} animais sem data` : 'todos com data']]} />
        {doMb?.dieta && <DietaDoLote d={doMb.dieta} em={doMb.em} />}
        {mb.fornecedores.length > 0 && <p className="sub">Origem: {mb.fornecedores.join(', ')}</p>}
        {!l.embarcadoEm && !editado && mb.cabecas !== c.cabecasVenda && <button type="button" className="btn-sec" onClick={() => void salvar({ ...l, cabecas: mb.cabecas, mortes: undefined, enfermos: undefined }, 'Quantidade atualizada.')}>Usar {num(mb.cabecas, 0)} cabeças no plano</button>}
      </section>}
      <section className="painel">
        <h2>Planejamento</h2>
        <AvisoCongelado campos={presos} gestor={u.perfis.includes('gestor')} corrigindo={corrigindo} aoCorrigir={() => { setCorrigindo(true); setAviso(''); }} dica={l.embarcadoEm ? 'A OV, o recebimento, a observação e o que está em branco ainda podem ser preenchidos. Só o Gestor corrige.' : presos.engordaData ? 'O frigorífico, a data negociada e o que está em branco continuam abertos. Só o Gestor corrige.' : recalculo ? 'A entrada na engorda, o frigorífico e a data negociada continuam abertos, e o plano pode ser refeito pela calculadora. Só o Gestor corrige o resto.' : 'A entrada na engorda, o frigorífico, a data negociada e o que está em branco continuam abertos. Só o Gestor corrige.'} />
        {calculado && <p className="info">Plano feito pela calculadora com a fazenda, a raça, o sexo e o peso de chegada. O fim da recria sai do último peso do Multbovinos e se ajusta a cada relatório; por isso o GMD da recria é a média desde a entrada. Ao salvar uma mudança, o plano fica como você deixou.</p>}
        {faltaCastrado && <div className="planejado" data-campo="castracao"><div><b>Este Angus macho é castrado ou inteiro?</b><span>O Multbovinos não informa, e a calculadora usa outro ganho e outro peso para o castrado. {calculado ? 'Enquanto não informar, o plano conta como inteiro.' : 'Responda para recalcular o plano.'}</span></div>
          <div className="botoes"><button type="button" className="btn-sec" onClick={() => castrar(true)}>Castrado</button><button type="button" className="btn-sec" onClick={() => castrar(false)}>Inteiro</button></div></div>}
        {recalculo && !faltaCastrado && <div className="planejado" data-campo="refazer"><div><b>{confirmada ? 'Refazer o plano pela calculadora' : 'O lote ainda não entrou na engorda: dá para refazer o plano'}</b>
          <span>Pela calculadora da compra{perguntaCastrado && (l.castrado ? ', como castrado' : ', como inteiro')}: entrada na engorda em {dataBR(recalculo.dataEntradaEngorda)} com {num(recalculo.pesoEntradaEngordaKg, 1)} kg e embarque em {dataBR(recalculo.embarqueProjetado)} com {num(recalculo.pesoSaidaKg, 1)} kg.</span>
          <span>Plano de hoje: entrada em {dataBR(c.dataEntradaEngorda)} com {num(c.pesoEntradaEngordaKg, 1)} kg e embarque em {dataBR(c.embarqueProjetado)}.{l.embarqueNegociado && ' A data negociada não muda.'}</span>
          {abertas.some((t) => conferirMes(t.mesVencimento, c.dataEmbarque) !== 'rolar' && conferirMes(t.mesVencimento, l.embarqueNegociado ?? recalculo.embarqueProjetado) === 'rolar') && <span><b>▲ Com o plano novo, há trava que vence antes do embarque: será preciso rolar.</b></span>}</div>
          <button type="button" className="btn-sec" onClick={() => m({ terminacaoConfirmada: undefined, ...refeito! })}>Refazer pela calculadora</button></div>}
        {origem && <p className="info">Compra {[origem.pedido, origem.fornecedor, nomeAparte(origem)].filter(Boolean).join(' · ')}.{premissas && <> A calculadora usou GMD de {premissas.diasRecria > 0 && <>{num(premissas.gmdRecria, 3)} na recria ({premissas.diasRecria} dias) e </>}{num(premissas.gmdEngorda, 3)} na engorda ({premissas.diasEngorda} dias).</>}</p>}
        <div className="grade-campos">
          <Texto c="nome" r="Lote finalidade" v={l.nome} m={(v) => m({ nome: v ?? '' })} lista={nomesParaLote(d)} />
          {!inicial && <Escolha r="Compra ou aparte" v={l.posicaoId} vazio="Sem compra ligada" m={(v) => { const p = d.posicoes.find((x) => x.id === v); m(p ? { ...(p.premissas && { recria: undefined, engordaData: undefined, engordaPesoKg: undefined }), ...loteDaPosicao(p), nome: l.nome || loteDaPosicao(p).nome } : { posicaoId: undefined }); }} op={d.posicoes.filter((p) => p.id === l.posicaoId || contaPosicao(p, []).dataVenda >= d.hoje).map((p) => ({ id: p.id, nome: [p.pedido, p.fornecedor, nomeAparte(p), `${p.cabecas} cab.`].filter(Boolean).join(' · ') }))} />}
          <Escolha c="fazenda" r="Fazenda" v={l.fazenda} m={(v) => m({ fazenda: v })} op={FAZENDAS_VENDA.map((f) => ({ id: f, nome: nomeFazenda(f) }))} />
          <Escolha c="sexo" r="Sexo" v={l.sexo} m={(v) => m({ sexo: v })} op={[...new Set(['Macho', 'Fêmea', l.sexo])].filter(Boolean).map((x) => ({ id: x, nome: x }))} />
          <Texto c="raca" r="Raça" v={l.raca} m={(v) => m({ raca: v ?? '' })} />
          {perguntaCastrado && <Escolha c="castrado" r="Castração" v={l.castrado === undefined ? '' : l.castrado ? 'sim' : 'nao'} vazio="Não informada" m={(v) => castrar(v ? v === 'sim' : undefined)} op={[{ id: 'sim', nome: 'Castrado' }, { id: 'nao', nome: 'Inteiro' }]} />}
          <Numero c="cabecas" r="Cabeças" inteiro v={l.cabecas} m={(v) => m({ cabecas: v ?? 0 })} />
          <Numero c="mortes" r="Mortes" inteiro v={l.mortes} m={(v) => m({ mortes: v })} />
          <Numero c="enfermos" r="Enfermos" inteiro v={l.enfermos} m={(v) => m({ enfermos: v })} />
          <Texto c="dataSisbov" r="Certificação no SISBOV" tipo="date" v={l.dataSisbov} m={(v) => m({ dataSisbov: v })} travado={!!mb && !!sisbovDoLote(mb)} dica={mb && sisbovDoLote(mb) ? 'Vem do Multbovinos.' : undefined} />
        </div>
        {!l.embarcadoEm && (achado && l.multbovinos?.em !== achado.retrato.em ? <div className="planejado">
          <div><b>{achado.nome} está no Multbovinos: {num(achado.retrato.cabecas, 0)} cabeças{achado.retrato.local ? `, ${achado.retrato.local}` : ''}</b><span>{achado.retrato.pesoInicialKg ? `Peso de entrada ${num(achado.retrato.pesoInicialKg, 1)} kg, já com a quebra de viagem. ` : ''}Relatório de {dataBR(achado.retrato.em)}.</span></div>
          <button type="button" className="btn-sec" onClick={() => m(comMultbovinos(l, achado, fazendaDoMultbovinos(achado)))}>Usar estes dados</button>
        </div> : !achado && l.nome && !mb && <p className="sub">{d.lotesMb.length ? `${l.nome} não está no último relatório do Multbovinos. ` : 'A lista de lotes do Multbovinos ainda não foi trazida. '}<Link to="/importar">Trazer do Multbovinos</Link></p>)}
        <label className="check"><input type="checkbox" checked={!!rec} disabled={!!(campos['recria.data'] ?? campos.engordaData ?? campos.engordaGmd)} onChange={(e) => m({ recria: e.target.checked ? { data: d.hoje, pesoKg: 0, gmd: 0, dias: 0 } : undefined })} />O lote passa pela recria</label>
        {rec && <div className="grade-campos fase">
          <Texto c="recria.pasto" r="Pasto" v={rec.pasto} m={(v) => m({ recria: { ...rec, pasto: v } })} />
          <Texto c="recria.data" r="Entrada na recria" tipo="date" v={rec.data} m={(v) => m({ recria: { ...rec, data: v ?? '' } })} />
          <Numero c="recria.pesoKg" r="Peso de entrada na recria (kg)" v={rec.pesoKg} m={(v) => m({ recria: { ...rec, pesoKg: v ?? 0 } })} dica="Peso na chegada, já com a quebra de viagem (é o do Multbovinos)." />
          <Numero c="recria.gmd" r="GMD da recria (kg/dia)" v={rec.gmd} m={(v) => m({ recria: { ...rec, gmd: v ?? 0 } })} />
          <Numero c="recria.dias" r="Dias de recria" inteiro v={rec.dias} m={(v) => m({ recria: { ...rec, dias: v ?? 0 } })} />
          <Numero c="custoDiaRecria" r="Custo da recria (R$/dia)" v={l.custoDiaRecria} m={(v) => m({ custoDiaRecria: v })} />
        </div>}
        <h3>Engorda</h3>
        {entrada && !l.embarcadoEm && (confirmada ? <p className="sub"><b>Terminação confirmada</b> desde {dataBR(entrada.data)}, com {num(entrada.pesoKg, 1)} kg.{!campos.engordaData && <> <button type="button" className="link" onClick={() => m({ terminacaoConfirmada: undefined, ...(rec && { engordaData: undefined, engordaPesoKg: undefined }) })}>Desfazer</button></>}{pelaDieta && Math.abs(diasEntre(entrada.data, pelaDieta.data)) > 3 && <> Pela dieta, a terminação começou em {dataBR(pelaDieta.data)}.</>}{aindaRecria && <> <b>▲ Pelo Multbovinos, o lote ainda come a dieta de {NOME_FASE[comendo!.fase].toLowerCase()}.</b></>}</p>
          : <div className="entrada-engorda" data-campo="terminacao">
            <b>Qual é a entrada na engorda?</b>
            {pelaDieta && <div className="pela-dieta" data-campo="pela-dieta"><span><b>A dieta de terminação começou em {dataBR(pelaDieta.data)}</b><small>{comendo!.nome}</small></span>
              <span><b>{pelaDieta.pesoKg ? `${num(pelaDieta.pesoKg, 1)} kg` : 'Sem peso'}</b><small>{!pelaDieta.pesoKg ? 'informe o peso' : pelaDieta.estimado ? 'estimado pelo ganho da recria' : 'pesagem mais perto deste dia'}</small></span>
              <button type="button" className="btn" onClick={() => (pelaDieta.pesoKg ? confirmar({ engordaData: pelaDieta.data, engordaPesoKg: pelaDieta.pesoKg }) : setOutra({ data: pelaDieta.data }))}>{pelaDieta.pesoKg ? 'Confirmar' : 'Informar peso'}</button></div>}
            <span>{aindaRecria ? `Ainda não entrou: o lote come a dieta de ${NOME_FASE[comendo!.fase].toLowerCase()} (${comendo!.nome}). Confirme quando começar a terminação.` : pelaDieta ? 'Se a entrada foi em outro dia, escolha a pesagem abaixo.' : !pesagens.length ? 'O Multbovinos ainda não tem pesagem deste lote.' : sugerida ? `Confirme se o lote entrou na engorda na última pesagem.${sugerida.perto ? '' : ' Ela está a mais de 90 dias do planejado: confira antes.'}` : 'O lote só tem a pesagem da recepção.'} Planejado: {dataBR(entrada.data)}, {num(entrada.pesoKg, 1)} kg.</span>
            {pesagens.length > 0 && <ul>{pesagens.map((x) => <li key={x.data} className={x === sugerida ? 'sugerida' : ''}>
              <span><b>{x.ordem}ª pesagem</b><small>{x.ordem === 1 ? 'recepção' : x.sugerida ? 'última' : ''}{x.ordem === 1 || x.sugerida ? ', ' : ''}{num(x.animais, 0)} {x.animais === 1 ? 'animal' : 'animais'}</small></span>
              <span><b>{num(x.pesoKg, 1)} kg</b><small>{dataBR(x.data)}</small></span>
              <small>{x.dias === 0 ? 'no dia planejado' : `${num(Math.abs(x.dias), 0)} ${Math.abs(x.dias) === 1 ? 'dia' : 'dias'} ${x.dias < 0 ? 'antes' : 'depois'} do planejado`}</small>
              <button type="button" className={x === sugerida ? 'btn' : 'btn-sec'} aria-label={`Confirmar a ${x.ordem}ª pesagem`} onClick={() => confirmar({ engordaData: x.data, engordaPesoKg: x.pesoKg })}>{x === sugerida ? 'Confirmar' : 'Usar esta'}</button>
            </li>)}</ul>}
            {!!(achado?.retrato ?? mb)?.todasPesagens && <span>Pesagens com menos de 5% do lote não aparecem.</span>}
            {outra ? <div className="grade-campos">
              <Texto r="Data da entrada" tipo="date" perto={entrada?.data} v={outra.data} m={(v) => setOutra({ ...outra, data: v })} />
              <Numero r="Peso na entrada (kg)" v={outra.pesoKg} m={(v) => setOutra({ ...outra, pesoKg: v })} />
              <div className="botoes"><button type="button" className="btn" disabled={!outra.data || !outra.pesoKg || outra.data > d.hoje} onClick={() => { confirmar({ engordaData: outra.data, engordaPesoKg: outra.pesoKg }); setOutra(undefined); }}>Confirmar outra data</button><button type="button" className="btn-sec" onClick={() => setOutra(undefined)}>Cancelar</button></div>
              {outra.data && outra.data > d.hoje && <p className="sub">A data ainda não chegou.</p>}
            </div> : <div className="botoes"><button type="button" className="btn-sec" onClick={() => setOutra({ data: l.engordaData, pesoKg: l.engordaPesoKg })}>Outra data</button>{l.engordaData && l.engordaPesoKg && <button type="button" className="btn-sec" onClick={() => confirmar({})}>Manter {dataBR(l.engordaData)}</button>}</div>}
          </div>)}
        <div className="grade-campos">
          <Texto c="baia" r="Baia" v={l.baia} m={(v) => m({ baia: v })} />
          <Texto c="engordaData" r={rec ? 'Entrada real na engorda' : 'Entrada na engorda'} tipo="date" perto={c.engordaProjetada?.data} v={l.engordaData} m={(v) => m({ engordaData: v })} dica={c.engordaProjetada && `Projetada: ${dataBR(c.engordaProjetada.data)}`} />
          <Numero c="engordaPesoKg" r={rec ? 'Peso real de entrada (kg)' : 'Peso de entrada (kg)'} v={l.engordaPesoKg} m={(v) => m({ engordaPesoKg: v })} dica={c.engordaProjetada && `Projetado: ${num(c.engordaProjetada.pesoKg, 1)} kg. Ao preencher o real, o embarque se ajusta sozinho.`} />
          <Numero c="engordaGmd" r="GMD da engorda (kg/dia)" v={l.engordaGmd} m={(v) => m({ engordaGmd: v ?? 0 })} />
          <Numero c="engordaDias" r="Dias de engorda" inteiro v={l.engordaDias} m={(v) => m({ engordaDias: v ?? 0 })} />
          <Numero c="rc" r="RC (%)" pct v={l.rc} m={(v) => m({ rc: v ?? 0 })} />
          <Numero c="custoDiaEngorda" r="Custo da engorda (R$/dia)" v={l.custoDiaEngorda} m={(v) => m({ custoDiaEngorda: v })} />
          <Numero c="valorCompraCab" r="Valor de compra (R$/cab)" v={l.valorCompraCab} m={(v) => m({ valorCompraCab: v })} />
        </div>
        <h3 ref={venda} data-campo="venda">Venda e recebimento</h3>
        <div className="projetado"><Numeros itens={[
          ['Embarque projetado', dataBR(c.embarqueProjetado), `${diaSemana(c.embarqueProjetado)}, ${num(l.engordaDias, 0)} dias de engorda`],
          [l.embarcadoEm ? 'Peso real no embarque' : 'Peso projetado no embarque', `${num(c.pesoSaidaKg, 1)} kg`, `${num(c.arrobasPorCabeca)} @ por cabeça`],
          ['Preço da trava', c.precoTravado ? `${brl(c.precoTravado)}/@` : '—', c.precoTravado ? `com bonificação: ${brl(c.precoDerivativo)}/@${abertas.length > 1 ? ', média das travas' : ''}` : planejado ? `sem trava. Planejado na compra: ${brl(planejado)}/@` : 'sem trava neste lote'],
        ]} /></div>
        <div className="projetado" data-campo="acerto"><Numeros itens={[
          ['Embarque', l.embarcadoEm ? dataBR(l.embarcadoEm) : 'Ainda não embarcou', l.embarcadoEm ? `${diaSemana(l.embarcadoEm)}, informado pelo Multbovinos` : l.embarques ? `saíram ${num(l.embarques.reduce((s, e) => s + e.cabecas, 0), 0)} cabeças` : 'o Multbovinos informa quando embarcar'],
          ['Acerto previsto', brl(c.faturamento), c.faturamento ? `${num(c.arrobas, 0)} @ a ${brl(c.preco)}` : 'falta o preço ou a trava'],
          ['Acerto do frigorífico', acerto ? brl(acerto.liquido) : '—', acerto ? `${brl(acerto.liquido / acerto.arrobas)}/@ líquido, ${num(acerto.arrobas, 0)} @${acertoParcial ? `, só ${num(acerto.animais, 0)} de ${num(embarcadas, 0)} animais` : ''}` : l.embarques ? 'o frigorífico ainda não acertou' : 'vem do Multbovinos depois do embarque'],
          ...(acerto && l.embarcadoEm && !acertoParcial && c.faturamento ? [['Diferença', brl(acerto.liquido - c.faturamento), 'do previsto para o acerto'] as [string, string, string]] : []),
        ]} /></div>
        <div className="grade-campos">
          <label>Frigorífico do abate<SelecaoFrigorifico preso={!!campos.frigorificoBP} l={l} lista={d.frigorificos} rotulo="Frigorífico do abate" aoEscolher={(bp) => { if (bp === '+') { setCadastrando(true); return; } const f = d.frigorificos.find((x) => x.numeroBP === bp); m({ frigorifico: f && nomeFrigorifico(f), frigorificoBP: f?.numeroBP }); }} />
            {l.frigorifico && !l.frigorificoBP && <small>Nome da planilha, sem BP. Escolha um do cadastro.</small>}</label>
          <Texto c="embarqueNegociado" r="Data negociada com o frigorífico" tipo="date" perto={c.embarqueProjetado} aviso={(x) => avisosDoDia(x, d.avisosEmbarque, l).join(' ') || undefined} v={l.embarqueNegociado} m={(v) => m({ embarqueNegociado: v })} dica={!l.embarqueNegociado ? 'Vazia usa a projetada.' : (diaSemana(l.embarqueNegociado) + '. ') + (dif ? `${num(Math.abs(dif), 0)} ${Math.abs(dif) === 1 ? 'dia' : 'dias'} ${dif < 0 ? 'antes' : 'depois'} da projetada: cerca de ${num(c.pesoSaidaKg + dif * l.engordaGmd, 1)} kg.` : 'Igual à projetada.')} />
          <Numero c="precoVenda" r="Preço de venda (R$/@)" v={l.precoVenda ?? c.precoDerivativo} m={(v) => m({ precoVenda: v })} dica={l.precoVenda != null ? (c.precoDerivativo ? `Digitado. O do derivativo é ${brl(c.precoDerivativo)}: apague para voltar a ele.` : 'Digitado.') : c.precoDerivativo ? 'Veio do derivativo.' : 'Virá do derivativo quando houver trava.'} />
          <Texto c="ov" r="OV" v={l.ov} m={(v) => m({ ov: v })} />
          <Texto c="recebimentoEm" r="Recebimento previsto" tipo="date" v={l.recebimentoEm} perto={contaLote({ ...l, recebimentoEm: undefined }).dataRecebimento} m={(v) => m({ recebimentoEm: v })} dica={l.recebimentoEm ? undefined : `Vazia usa ${dataBR(c.dataRecebimento)}, ${l.prazo ? `${textoPrazo(l.prazo)} depois do embarque` : '31 dias depois do embarque'}.`} />
          <Texto largo r="Observação" v={l.observacao} m={(v) => m({ observacao: v })} />
        </div>
        {cadastrando && <NovoParceiro tipo="frigorifico" nome={l.frigorificoBP ? undefined : l.frigorifico} aoCancelar={() => setCadastrando(false)} aoCriar={(b) => { setCadastrando(false); m({ frigorifico: nomeFrigorifico(b), frigorificoBP: b.numeroBP }); }} />}
        {mesmos > 0 && <div className="planejado"><div><b>{mesmos} {mesmos === 1 ? 'outro lote tem' : 'outros lotes têm'} o nome antigo “{nomeAntigo}”</b><span>Trocar também para {rotuloBP(l.frigorificoBP!, l.frigorifico!)}.</span></div>
          <button type="button" className="btn-sec" onClick={() => void trocarFrigorifico(banco, u, nomeAntigo!, { numeroBP: l.frigorificoBP!, nome: l.frigorifico! }, l.id).then((q) => setAviso(`${q} ${q === 1 ? 'lote trocado' : 'lotes trocados'}. Falta salvar este.`), (x) => setErros(errosDe(x)))}>Trocar nos outros</button></div>}
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editado} onClick={() => void salvar()}>Salvar lote</button>
          {editado && inicial && <button type="button" className="btn-sec" onClick={() => { setEditado(null); setErros([]); setCorrigindo(false); }}>Desfazer</button>}
          {inicial && !editado && !calculado && <button type="button" className="btn-sec perigo" onClick={() => { if (confirm(`Excluir o lote ${l.nome}?`)) void excluirVenda(banco, u, 'lotes', l.id).then(() => ir('/lotes')); }}>Excluir lote</button>}
        </div>
      </section>
    </CamposCongelados.Provider>
  );
}
