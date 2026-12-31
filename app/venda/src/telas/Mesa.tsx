import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { cancelarSolicitacao, lancarExecucao, marcarEnviadas, salvarSolicitacoes } from '../../../src/dados/solicitacoes';
import { podeMexer } from '../../../src/dominio/acessos';
import { conferencias, contaLote, contratosAbertos, FERRAMENTAS, nomeFerramenta, nomesDeLote, normalizarLote, textoLotes, type Ferramenta, type Liquidacao, type Trava } from '../../../src/dominio/venda/plataforma';
import { codigoB3 } from '../../../src/dominio/venda/derivativo';
import { ARROBAS_POR_CONTRATO } from '../../../src/dominio/venda/trava';
import { contratosAPedir, contratosExecutados, dispoeParaRolar, embarquesDaLinha, impedeSolicitar, mesesDoAbate, NOME_PEDIDO, NOME_SITUACAO, NOME_VALOR, novaDe, oQueFazer, pedeSozinha, porDiferenca, saindoHoje, saldoDaMesa, solicitacaoDaTrava, sugestoes, textoAcumulador, textoOrdem, textoParaMesa, valorDaNova, type EmbarqueDaLinha, type OperacaoNova, type SolicitacaoMesa, type Sugestao } from '../../../src/dominio/venda/solicitacao';
import { diaLocal } from '../../../src/dominio/venda/historia-operacao';
import { baixar } from '../../../src/integracoes/arquivo';
import { useGuardado } from '../../../src/ui/guardado';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { bancosUsados, fazendaDaTrava, mesBR, type DadosVenda } from '../dados';
import { fFazenda, fMes, fMeses, fTipo, useFiltros, type Filtro } from '../filtros';
import { NiveisDaNova } from './NovaOperacao';
import { NumerosAcumulador, retrato } from './NumerosAcumulador';
import { Duplo, Erros, Escolha, EscolhaBanco, Numero, Texto, Tipo, Titulo } from '../ui';

type Aba = 'pedir' | 'outras' | 'pendente' | 'enviada' | 'fim';
const ABAS: [Aba, string][] = [['pedir', 'A rolar'], ['outras', 'Liquidar ou aguardar'], ['pendente', 'Para enviar'], ['enviada', 'Com a mesa'], ['fim', 'Concluídas']];
const quantos = (n: number) => `${num(n, 0)} ${n === 1 ? 'contrato' : 'contratos'}`;

const operacao = (s: Sugestao) => (s.decidir ? 'Decidir' : NOME_PEDIDO[s.tipo]);
const nomeLote = (s: Sugestao) => s.lote ?? (textoLotes(s.trava) || 'Sem lote');
type Linha = Sugestao & { fazenda?: string; abate: string[]; embarques: EmbarqueDaLinha[] };
const frigorificos = (s: Linha) => [...new Set(s.embarques.flatMap((e) => e.frigorificos))];
const quandoEmbarca = (e: EmbarqueDaLinha) => `${e.feito ? 'embarcou em' : 'embarca em'} ${dataBR(e.data)}`;
const F_PEDIR: Filtro<Linha>[] = [
  { id: 'operacao', r: 'Operação', de: (l) => [operacao(l)] }, fTipo((l) => [l.trava.ferramenta]), fMes('Mês que vence', (l) => l.trava.mesVencimento), fMeses('abate', 'Mês do abate', (l) => l.abate, 'Sem data de abate'), fFazenda((l) => l.fazenda),
  { id: 'frigorifico', r: 'Frigorífico', de: frigorificos, sem: 'A definir' }, { id: 'banco', r: 'Banco', de: (l) => [l.trava.contraparte] },
];
const F_FEITAS: Filtro<SolicitacaoMesa>[] = [
  { id: 'operacao', r: 'Operação', de: (s) => [NOME_PEDIDO[s.tipo]] },
  { ...fTipo<SolicitacaoMesa>((s) => [s.ferramenta]), r: 'Trava que sai' },
  { id: 'entra', r: 'Trava que entra', de: (s) => [s.tipo === 'rolagem' ? s.novaFerramenta ?? 'definir' : undefined], nome: (v) => (v === 'definir' ? 'A definir' : nomeFerramenta(v as Ferramenta)), sem: 'Só liquidar' },
  fMes('Mês que vence', (s) => s.mes), fMeses('novo', 'Novo vencimento', (s) => (s.novoMes ? [s.novoMes] : []), 'Liquidação'), fFazenda((s) => s.fazenda),
  { id: 'banco', r: 'Banco', de: (s) => [s.contraparte] },
];

const fazendaCurta = (f?: string) => (f === 'JB' ? 'Jotabasso' : f ?? '—');
const textoEmbarque = (es: EmbarqueDaLinha[]) => es.map((e) => `${e.nome}: ${quandoEmbarca(e)}, ${e.frigorificos.join(', ') || 'frigorífico a definir'}`).join('; ') || '—';
const Embarca = ({ es }: { es: EmbarqueDaLinha[] }) => (es.length ? <>{es.map((e) => <Duplo key={e.nome} a={`${es.length > 1 ? `${e.nome} ` : ''}${dataBR(e.data)}${e.feito ? ' (feito)' : ''}`} b={e.frigorificos.join(', ') || (e.loteId ? <Link to={`/lotes/${e.loteId}`} title="Escolher o frigorífico do lote">A definir</Link> : 'Sem informação')} />)}</> : <>—</>);
/** o último preço da B3 e quanto daria o ajuste saindo por ele */
const colunasB3 = <T,>(de: (l: T) => ReturnType<typeof saindoHoje>, visivel: boolean): Coluna<T>[] => [
  { id: 'ajuste', titulo: 'Ajuste na B3 de hoje', numero: true, visivel, texto: (l) => { const x = de(l); return x?.ajuste != null ? num(x.ajuste, 0) : ''; },
    celula: (l) => { const x = de(l); return x ? <Duplo a={x.ajuste != null ? <span className={x.ajuste < 0 ? 'negativo' : ''}>{x.ajuste < 0 ? '-' : ''}R$ {num(Math.abs(x.ajuste), 0)}</span> : '—'} b={<span title={`Preço de ${dataBR(x.data)}`}>B3 {num(x.preco, 2)}</span>} /> : '—'; } },
];

export default function Mesa({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const mexe = podeMexer(u, 'travas');
  const [q, setQ] = useSearchParams();
  const ir = useNavigate();
  /** veio da página da operação para corrigir ou lançar */
  const vindo = useLocation().state as { corrigir?: string; lancar?: string } | null;
  const [aba, setAba] = useGuardado<Aba>('mesa', 'pedir');
  const pedida = q.get('trava');
  const [form, setForm] = useState<SolicitacaoMesa | null>(() => {
    const s = mexe && d.solicitacoes.find((x) => x.id === vindo?.corrigir && x.situacao === 'pendente');
    if (s) return s;
    const t = d.travas.find((x) => x.id === pedida);
    return t && mexe ? solicitacaoDaTrava(t, { id: novoId(), tipo: q.get('tipo') === 'liquidacao' ? 'liquidacao' : 'rolagem', lote: q.get('lote') ?? undefined, novoMes: mesDoEmbarque(d, t, q.get('lote') ?? undefined), hoje: d.hoje, todas: d.solicitacoes }) : null;
  });
  const [lancando, setLancando] = useState<string | undefined>(vindo?.lancar);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [executarEm, setExecutarEm] = useState(d.hoje);
  /** a nova operação das marcadas; vazio = a mesma de cada trava */
  const [destino, setDestino] = useState<Ferramenta>();
  /** nova operação escolhida na própria linha: vale mais que a das marcadas */
  const [novas, setNovas] = useState<Record<string, Ferramenta>>({});
  const escolhida = (s: Sugestao) => novas[s.chave] ?? destino;
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');

  const todasAPedir = useMemo(() => sugestoes(conferencias(d.posicoes, d.lotes, d.travas, d.hoje, d.avisosEmbarque, d.fechamentos), d.travas, d.solicitacoes, d.hoje, d.lotes, d.embarques).map((s) => ({ ...s, fazenda: fazendaDaTrava(d, s.trava), abate: mesesDoAbate(s, d.lotes, d.embarques), embarques: embarquesDaLinha(s, d.lotes, d.embarques) })), [d]);
  const doPedir = (a: Aba) => todasAPedir.filter((s) => dispoeParaRolar(s) === (a === 'pedir'));
  /** as duas primeiras abas são de travas; as outras, de solicitações já criadas */
  const aPedir = aba === 'pedir' || aba === 'outras';
  const pedir = useMemo(() => doPedir(aba), [todasAPedir, aba]); // eslint-disable-line react-hooks/exhaustive-deps
  const doStatus = (a: Aba) => d.solicitacoes.filter((s) => (a === 'fim' ? s.situacao === 'lancada' || s.situacao === 'cancelada' : s.situacao === a)).sort((a, b) => (aba === 'fim' ? b.numero - a.numero : a.numero - b.numero));
  const feitas = useMemo(() => doStatus(aba), [d.solicitacoes, aba]); // eslint-disable-line react-hooks/exhaustive-deps
  const fr = useFiltros('mesa.pedir', pedir, F_PEDIR), fo = useFiltros('mesa.outras', pedir, F_PEDIR);
  const fp = aba === 'outras' ? fo : fr;
  const ff = useFiltros('mesa.' + aba, feitas, F_FEITAS);

  async function tentar(f: () => Promise<unknown>, ok: string) {
    setErros([]); setAviso('');
    try { await f(); setAviso(ok); return true; } catch (e) { setErros(errosDe(e)); return false; }
  }
  const trocar = (a: Aba) => { setAba(a); setMarcadas(new Set()); setLancando(undefined); setErros([]); setAviso(''); };
  const fechar = () => { setForm(null); setErros([]); if (pedida || vindo) setQ({}, { replace: true }); };
  const marcar = (k: string) => setMarcadas((m) => { const n = new Set(m); if (!n.delete(k)) n.add(k); return n; });

  /** precisa abrir e preencher: não dá para pedir junto com as outras */
  const preso = (s: Sugestao) => !!s.impede || !!s.decidir || pedeSozinha(s, escolhida(s));
  const chaves = aPedir ? fp.filtradas.filter((s) => !preso(s)).map((s) => s.chave) : ff.filtradas.map((s) => s.id);
  const naLista = chaves.filter((k) => marcadas.has(k));
  const escolhidas = feitas.filter((s) => naLista.includes(s.id));
  const caixa = (k: string, rotulo: string, preso?: boolean) => <input type="checkbox" aria-label={`Marcar ${rotulo}`} checked={marcadas.has(k)} disabled={preso} onChange={() => marcar(k)} />;

  async function criarMarcadas() {
    const lista = pedir.filter((s) => naLista.includes(s.chave)).map((s) => ({ ...solicitacaoDaTrava(s.trava, { id: novoId(), tipo: s.tipo, lote: s.lote, novoMes: s.novoMes, novaFerramenta: escolhida(s), hoje: d.hoje, todas: d.solicitacoes }), executarEm }));
    if (await tentar(() => salvarSolicitacoes(banco, u, lista), '')) { trocar('pendente'); setAviso(`${lista.length} ${lista.length === 1 ? 'solicitação criada' : 'solicitações criadas'}. Confira e envie o relatório à mesa.`); }
  }
  async function pdf(lista: SolicitacaoMesa[]) {
    await tentar(async () => { const { pdfMesa } = await import('../../../src/integracoes/relatorio-mesa'); baixar(`Mesa_${d.hoje}.pdf`, new Blob([await pdfMesa(lista, { hoje: d.hoje, quem: u.nome })], { type: 'application/pdf' })); }, 'Relatório baixado.');
  }

  const situacao = (s: Sugestao) => s.impede ?? s.decidir ?? (pedeSozinha(s, escolhida(s)) ? falta(s) : 'Pode pedir');
  const textoNova = (s: Sugestao) => { const f = escolhida(s) ?? novaDe(s.trava.ferramenta); return s.tipo !== 'rolagem' ? '—' : f ? nomeFerramenta(f) : 'Escolher'; };
  const preencher = (s: Sugestao, nova = escolhida(s)) => {
    setErros([]); setAviso('');
    setForm({ ...solicitacaoDaTrava(s.trava, { id: novoId(), tipo: s.tipo, lote: s.lote, novoMes: s.novoMes, novaFerramenta: nova, hoje: d.hoje, todas: d.solicitacoes }), executarEm });
    window.scrollTo(0, 0);
  };
  /** NDF e termo ficam na linha; acumulador e fence precisam dos níveis, então abrem o pedido */
  const escolherNova = (s: Sugestao, f?: Ferramenta) => {
    if (f === 'acumulador' || f === 'knockin') return preencher(s, f);
    const { [s.chave]: _, ...resto } = novas;
    setNovas(f ? { ...resto, [s.chave]: f } : resto);
    if (f && s.novoMes) setMarcadas((m) => new Set(m).add(s.chave));
  };
  /** a página com a história da operação, desde a compra */
  const rotaDaLinha = (s: Linha) => `/mesa/${encodeURIComponent(s.trava.id)}?${new URLSearchParams({ tipo: s.tipo, ...(s.lote && { lote: s.lote }), ...(s.novoMes && { mes: s.novoMes }) })}`;
  const rotaDoPedido = (s: SolicitacaoMesa) => `/mesa/${encodeURIComponent(s.travaId)}?s=${encodeURIComponent(s.id)}`;
  const colPedir: Coluna<Linha>[] = [
    ...(mexe ? [{ id: 'marca', titulo: 'Pedir', texto: () => '', celula: (s: Sugestao) => caixa(s.chave, `${operacao(s)} ${nomeLote(s)}`, preso(s)) }] : []),
    { id: 'operacao', titulo: 'Operação', texto: operacao, visivel: aba === 'outras', celula: (s) => <strong>{operacao(s)}</strong> },
    { id: 'lote', titulo: 'Lote', texto: nomeLote, celula: (s) => <Duplo forte a={<Link to={rotaDaLinha(s)}>{nomeLote(s)}</Link>} b={fazendaCurta(s.fazenda)} /> },
    { id: 'trava', titulo: 'Trava de hoje', texto: (s) => `${nomeFerramenta(s.trava.ferramenta)} ${s.trava.contraparte}`, celula: (s) => <Duplo a={<Tipo f={s.trava.ferramenta} />} b={s.trava.contraparte || '—'} /> },
    { id: 'contratos', titulo: 'Contratos', numero: true, texto: (s) => num(s.contratos, 0) },
    { id: 'valor', titulo: 'Travado a', numero: true, texto: (s) => brl(s.trava.valorTravado) },
    { id: 'meses', titulo: 'Vence em', texto: (s) => mesBR(s.trava.mesVencimento) },
    { id: 'abate', titulo: 'Abate em', visivel: false, texto: (s) => s.abate.map(mesBR).join(', ') || '—' },
    { id: 'frigorifico', titulo: 'Embarque e frigorífico', texto: (s) => textoEmbarque(s.embarques), celula: (s) => <Embarca es={s.embarques} /> },
    { id: 'nova', titulo: 'Nova operação', texto: textoNova,
      celula: (s) => (s.tipo === 'rolagem' && !s.impede && mexe ? <select className="nova-na-linha" aria-label={`Nova operação de ${nomeLote(s)}`} value={escolhida(s) ?? novaDe(s.trava.ferramenta) ?? ''} onChange={(e) => escolherNova(s, (e.target.value || undefined) as Ferramenta | undefined)}>{!novaDe(s.trava.ferramenta) && <option value="">Escolher</option>}{FERRAMENTAS.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select> : s.impede ? '—' : textoNova(s)) },
    ...colunasB3<Linha>((s) => saindoHoje(s.trava, s.contratos, d.fechamentos), aba === 'pedir'),
    { id: 'arrobas', titulo: 'Arrobas', numero: true, visivel: false, texto: (s) => num(s.contratos * ARROBAS_POR_CONTRATO, 0) },
    { id: 'acumulador', titulo: 'Acumulador', visivel: aba === 'outras', texto: (s) => { const a = retrato(d, s.trava); return a ? `contratado ${num(a.contratado, 1)}, fixado ${num(a.fixado, 1)}, previsto ${a.previsto != null ? num(a.previsto, 1) : '—'}` : ''; },
      celula: (s) => { const a = retrato(d, s.trava); return a ? <Duplo a={`Fixado ${num(a.fixado, 1)}`} b={`Contratado ${num(a.contratado, 1)} · previsto ${a.previsto != null ? num(a.previsto, 1) : '—'}`} /> : '—'; } },
    { id: 'obs', titulo: aba === 'pedir' ? 'Pedido' : 'Situação', texto: (s) => situacao(s), celula: (s) => (s.impede ? <small className="motivo">{situacao(s)}</small> : <span className="acoes-linha">{s.decidir ? <small className="motivo">{s.decidir}</small> : situacao(s) !== 'Pode pedir' && situacao(s)}{mexe && <button type="button" className="link" onClick={() => preencher(s)}>Preencher</button>}</span>) },
  ];
  const cancelar = (s: SolicitacaoMesa) => { const motivo = prompt(`Cancelar a solicitação ${s.numero}? Escreva o motivo.${s.situacao === 'enviada' ? ' Avise a mesa também.' : ''}`); if (motivo != null) void tentar(() => cancelarSolicitacao(banco, u, s.id, motivo), 'Solicitação cancelada.'); };
  const embarqueDoPedido = (s: SolicitacaoMesa) => { const trava = d.travas.find((x) => x.id === s.travaId); return trava ? embarquesDaLinha({ trava, lote: s.lote }, d.lotes, d.embarques) : []; };
  const colFeitas: Coluna<SolicitacaoMesa>[] = [
    ...(aba !== 'fim' ? [{ id: 'marca', titulo: 'Marcar', texto: () => '', celula: (s: SolicitacaoMesa) => caixa(s.id, `solicitação ${s.numero}`) }] : []),
    { id: 'numero', titulo: 'Nº', numero: true, texto: (s) => String(s.numero) },
    { id: 'lote', titulo: 'Lote', texto: (s) => s.lote ?? s.lotes ?? 'Trava sem lote', celula: (s) => <Duplo forte a={<Link to={rotaDoPedido(s)}>{s.lote ?? s.lotes ?? 'Trava sem lote'}</Link>} b={s.fazenda && fazendaCurta(s.fazenda)} /> },
    { id: 'sai', titulo: 'Sai', texto: (s) => `${nomeFerramenta(s.ferramenta)} ${mesBR(s.mes)}, ${s.contraparte}, ${brl(s.valorTravado)}`, celula: (s) => <Duplo a={<><Tipo f={s.ferramenta} /> {mesBR(s.mes)}</>} b={`${s.contraparte || 'Sem banco'} · ${brl(s.valorTravado)}`} /> },
    { id: 'entra', titulo: 'Entra', texto: (s) => (s.tipo === 'rolagem' ? `${s.novaFerramenta ? nomeFerramenta(s.novaFerramenta) : 'A definir'} ${mesBR(s.novoMes)}, ${s.novoBanco || 'A definir'}, ${valorDaNova(s)}` : 'Só liquidar'), celula: (s) => (s.tipo === 'rolagem' ? <Duplo a={<><Tipo f={s.novaFerramenta} /> {mesBR(s.novoMes)}</>} b={[s.novoBanco, valorDaNova(s)].filter(Boolean).join(' · ')} /> : <Duplo a="Só liquidar" b="Sem operação nova" />) },
    { id: 'contratos', titulo: 'Contratos', numero: true, texto: (s) => num(s.contratos, 0), celula: (s) => <Duplo forte a={num(s.contratos, 0)} b={contratosExecutados(s) ? `${num(contratosExecutados(s), 0)} feitos` : `${num(s.contratos * ARROBAS_POR_CONTRATO, 0)} @`} /> },
    { id: 'embarque', titulo: 'Embarque e frigorífico', texto: (s) => textoEmbarque(embarqueDoPedido(s)), celula: (s) => <Embarca es={embarqueDoPedido(s)} /> },
    ...(aba !== 'fim' ? colunasB3<SolicitacaoMesa>((s) => { const t = d.travas.find((x) => x.id === s.travaId); return t && saindoHoje(t, saldoDaMesa(s), d.fechamentos); }, true) : []),
    { id: 'quando', titulo: 'Executar em', texto: (s) => `${dataBR(s.executarEm)}, ${textoOrdem(s)}`, celula: (s) => <Duplo a={s.situacao === 'enviada' && s.executarEm < d.hoje ? <span className="negativo">{dataBR(s.executarEm)}</span> : dataBR(s.executarEm)} b={textoOrdem(s)} /> },
    { id: 'obs', titulo: 'Observação', visivel: false, texto: (s) => s.observacao ?? '' },
    { id: 'acumulador', titulo: 'Acumulador', visivel: false, texto: (s) => (s.acumulador ? textoAcumulador(s.acumulador) : '') },
    { id: 'criada', titulo: 'Criada em', visivel: false, texto: (s) => (s.criadoEm ? dataBR(diaLocal(s.criadoEm)) : '') },
    { id: 'enviada', titulo: 'Enviada em', visivel: false, texto: (s) => (s.enviadaEm ? dataBR(diaLocal(s.enviadaEm)) : '') },
    ...(aba === 'fim' ? [{ id: 'situacao', titulo: 'Situação', texto: (s: SolicitacaoMesa) => NOME_SITUACAO[s.situacao], celula: (s: SolicitacaoMesa) => <Duplo a={NOME_SITUACAO[s.situacao]} b={s.motivo ?? s.execucoes.map((e) => `${dataBR(e.data)}: ${num(e.contratos, 0)} a ${brl(e.preco)}${e.novoValor ? `, novo a ${brl(e.novoValor)}` : ''}`).join(' · ')} /> }]
      : mexe ? [{ id: 'acoes', titulo: 'Ações', texto: () => '', celula: (s: SolicitacaoMesa) => <span className="acoes-em-pe">
        {s.situacao === 'enviada' ? <button type="button" className="link" onClick={() => { setLancando(s.id); setErros([]); setAviso(''); window.scrollTo(0, 0); }}>Lançar</button> : <button type="button" className="link" onClick={() => { setForm(s); setErros([]); setAviso(''); window.scrollTo(0, 0); }}>Corrigir</button>}
        <button type="button" className="link" onClick={() => cancelar(s)}>Cancelar</button></span> }] : []),
  ];
  const emLancamento = feitas.find((s) => s.id === lancando && s.situacao === 'enviada');

  return (
    <>
      <Titulo titulo="Solicitações à mesa" sub="Peça a liquidação ou a rolagem, envie o relatório e lance aqui o preço que a mesa executou."
        acoes={mexe && !form && <button type="button" className="btn" onClick={() => { setErros([]); setAviso(''); setForm({ ...VAZIA, id: novoId(), executarEm: d.hoje }); }}>Nova solicitação</button>} />
      {form && <Pedido key={form.id} d={d} inicial={form} erros={erros} aoCancelar={fechar} aoSalvar={async (s) => { if (await tentar(() => salvarSolicitacoes(banco, u, [s]), '')) { fechar(); trocar('pendente'); setAviso('Solicitação salva. Falta enviar à mesa.'); } }} />}
      <div className="segmentado">{ABAS.map(([k, r]) => <button type="button" key={k} className={aba === k ? 'ativo' : ''} aria-pressed={aba === k} onClick={() => trocar(k)}>{r}{k !== 'fim' && ` ${num(k === 'pedir' || k === 'outras' ? doPedir(k).length : doStatus(k).length, 0)}`}</button>)}</div>
      {!form && !emLancamento && <Erros e={erros} />}
      {aviso && <p className="ok" role="status">{aviso}</p>}
      {aba === 'outras' && <p className="sub">Travas que não dá para rolar agora: gado que já embarcou, acumulador ainda correndo ou termo.</p>}
      {aPedir ? fp.barra : ff.barra}
      {emLancamento && <Lancamento key={emLancamento.id + emLancamento.execucoes.length} s={emLancamento} hoje={d.hoje} erros={erros} aoCancelar={() => { setLancando(undefined); setErros([]); if (vindo) setQ({}, { replace: true }); }}
        aoGravar={async (x) => { if (await tentar(() => lancarExecucao(banco, u, emLancamento.id, x), 'Execução lançada na trava.')) setLancando(undefined); }} />}
      <section className="painel" data-campo="mesa">
        {aba !== 'fim' && (aba !== 'outras' || chaves.length > 0) && <div className="barra-mesa">
          {(!aPedir || mexe) && <button type="button" className="link" disabled={!chaves.length} onClick={() => setMarcadas(naLista.length === chaves.length ? new Set() : new Set(chaves))}>{chaves.length && naLista.length === chaves.length ? 'Desmarcar todas' : `Marcar todas (${chaves.length})`}</button>}
          {aPedir && mexe && <><Texto r="Executar em" tipo="date" v={executarEm} m={(v) => setExecutarEm(v ?? '')} />{aba === 'pedir' && <Escolha r="Nova operação das rolagens" v={destino ?? ''} vazio="A mesma de hoje" m={(v) => setDestino((v || undefined) as Ferramenta | undefined)} op={FERRAMENTAS.filter((f) => f.id === 'ndf' || f.id === 'termo')} />}<button type="button" className="btn" disabled={!naLista.length} onClick={() => void criarMarcadas()}>Criar {naLista.length || ''} {naLista.length === 1 ? 'solicitação' : 'solicitações'}</button></>}
          {!aPedir && <>
            <button type="button" className="btn" disabled={!escolhidas.length} onClick={() => void pdf(escolhidas)}>Baixar relatório (PDF)</button>
            <button type="button" className="btn-sec" disabled={!escolhidas.length} onClick={() => void tentar(() => navigator.clipboard.writeText(textoParaMesa(escolhidas, d.hoje)), 'Texto copiado. Cole no e-mail ou no WhatsApp da mesa.')}>Copiar texto</button>
            {aba === 'pendente' && mexe && <button type="button" className="btn-sec" disabled={!escolhidas.length} onClick={() => void tentar(() => marcarEnviadas(banco, u, escolhidas.map((s) => s.id)), 'Marcadas como enviadas. Agora estão em Com a mesa.').then((ok) => ok && setMarcadas(new Set()))}>Já enviei à mesa</button>}
          </>}
        </div>}
        {aPedir ? <TabelaPaginada key={aba} titulo={aba === 'pedir' ? 'Contratos disponíveis para rolar' : 'Liquidar ou aguardar'} linhas={fp.filtradas} colunas={colPedir} chave={(s) => s.chave} aoAbrir={(s) => ir(rotaDaLinha(s))} nomeExportacao={aba === 'pedir' ? 'mesa-a-rolar' : 'mesa-liquidar-ou-aguardar'} buscaPlaceholder="Lote ou banco" vazio={aba === 'pedir' ? 'Nenhum contrato disponível para rolar: as travas estão casadas ou já foram solicitadas.' : 'Nenhuma trava para liquidar ou aguardar.'} />
          : <TabelaPaginada key={aba} aba={aba} titulo="Solicitações" linhas={ff.filtradas} colunas={colFeitas} chave={(s) => s.id} aoAbrir={(s) => ir(rotaDoPedido(s))} nomeExportacao={`mesa-${aba}`} buscaPlaceholder="Nº, lote ou banco" vazio={aba === 'pendente' ? 'Nenhuma solicitação para enviar.' : aba === 'enviada' ? 'Nada com a mesa.' : 'Nenhuma solicitação concluída.'} />}
      </section>
    </>
  );
}

const falta = (s: Sugestao) => (s.novoMes ? 'Escolher a nova operação' : 'Falta o novo vencimento');
const VAZIA: SolicitacaoMesa = { id: '', numero: 0, tipo: 'rolagem', situacao: 'pendente', travaId: '', contratos: 0, mes: '', ferramenta: 'ndf', contraparte: '', valorTravado: 0, ordem: 'mercado', executarEm: '', execucoes: [] };

/** mês em que o lote embarca, para já sugerir o novo vencimento */
function mesDoEmbarque(d: DadosVenda, t: Trava, lote?: string): string | undefined {
  const nomes = lote ? [normalizarLote(lote)] : nomesDeLote(t.lote);
  return d.lotes.filter((l) => !l.embarcadoEm && nomes.includes(normalizarLote(l.nome))).map((l) => contaLote(l).dataEmbarque.slice(0, 7)).sort()[0];
}

/** As características do pedido. */
function Pedido({ d, inicial, erros, aoSalvar, aoCancelar }: { d: DadosVenda; inicial: SolicitacaoMesa; erros: string[]; aoSalvar: (s: SolicitacaoMesa) => Promise<void>; aoCancelar: () => void }) {
  const [s, setS] = useState(inicial);
  const m = (x: Partial<SolicitacaoMesa>) => setS({ ...s, ...x });
  const t = d.travas.find((x) => x.id === s.travaId);
  const refazer = (trava: Trava | undefined, tipo: Liquidacao['tipo'], lote?: string) => setS(trava
    ? { ...solicitacaoDaTrava(trava, { id: s.id, tipo, lote, novoMes: mesDoEmbarque(d, trava, lote), hoje: d.hoje, todas: d.solicitacoes.filter((x) => x.id !== s.id) }), numero: s.numero, executarEm: s.executarEm, observacao: s.observacao }
    : { ...s, travaId: '', tipo });
  const travas = d.travas.filter((x) => x.id === s.travaId || !impedeSolicitar(x, s.tipo, d.hoje)).sort((a, b) => a.mesVencimento.localeCompare(b.mesVencimento) || (a.lote ?? '').localeCompare(b.lote ?? '', 'pt-BR', { numeric: true }));
  const lotes = t ? nomesDeLote(t.lote) : [];
  const impede = t && impedeSolicitar(t, s.tipo, d.hoje);
  const livre = t ? contratosAPedir(t, s.lote, d.solicitacoes, s.id) : 0;
  const rola = s.tipo === 'rolagem';
  const acum = t && retrato(d, t);
  const trocarNova = (f: Ferramenta) => m({ novaFerramenta: f, nova: undefined, ordem: f === 'termo' || s.novaFerramenta === 'termo' ? 'mercado' : s.ordem, limite: f === 'termo' || s.novaFerramenta === 'termo' ? undefined : s.limite,
    novoBanco: f === 'termo' ? undefined : s.novaFerramenta === 'termo' ? t?.contraparte : s.novoBanco });
  return (
    <section className="painel" data-campo="pedido">
      <h2>{s.numero ? `Solicitação ${s.numero}` : 'Nova solicitação'}</h2>
      <div className="segmentado">{(['rolagem', 'liquidacao'] as const).map((k) => <button type="button" key={k} className={s.tipo === k ? 'ativo' : ''} aria-pressed={s.tipo === k} onClick={() => refazer(t, k, s.lote)}>{NOME_PEDIDO[k]}</button>)}</div>
      <div className="grade-campos">
        <Escolha r="Trava" v={s.travaId} vazio="Escolha a trava" m={(v) => refazer(d.travas.find((x) => x.id === v), s.tipo)} op={travas.map((x) => ({ id: x.id, nome: `${textoLotes(x) || x.pedido || 'Sem lote'} · ${x.contraparte} · ${nomeFerramenta(x.ferramenta)} ${mesBR(x.mesVencimento)} · ${quantos(contratosAbertos(x))}` }))} />
        {t && lotes.length > 1 && <Escolha r="Parte da trava" v={s.lote ?? ''} vazio="Trava inteira" m={(v) => refazer(t, s.tipo, v || undefined)} op={lotes.map((x) => ({ id: x, nome: `Só o lote ${x}` }))} />}
        {t && <Numero r="Contratos" inteiro v={s.contratos || undefined} m={(v) => m({ contratos: v ?? 0 })} dica={`Dá para pedir até ${num(livre, 0)}. ${num(s.contratos * ARROBAS_POR_CONTRATO, 0)} @.`} />}
        {t && <Texto r="Executar em" tipo="date" v={s.executarEm} m={(v) => m({ executarEm: v ?? '' })} />}
      </div>
      {t && <><h3>Operação de hoje</h3><p className="sub">{nomeFerramenta(t.ferramenta)}, {t.contraparte || 'sem banco'}, vence em {mesBR(t.mesVencimento)}, travado a {brl(t.valorTravado)}/@. {quantos(contratosAbertos(t))} em aberto.</p>
        {acum && <NumerosAcumulador a={acum} junto={lotes.length > 1 ? 'trava inteira' : undefined} />}</>}
      {impede && <p className="avaliacao ruim"><b>▲</b> {impede}</p>}
      {t && !impede && <>
        {rola && <><h3>Nova operação</h3><p className="sub">O que fazer depois de sair da operação de hoje.</p><div className="grade-campos">
          <Texto r="Novo vencimento" tipo="month" v={s.novoMes} m={(v) => m({ novoMes: v })} dica={s.novoMes ? `${codigoB3(s.novoMes)} na B3` : undefined} />
          <Escolha r="Nova operação" v={s.novaFerramenta} vazio="Escolha" m={(v) => trocarNova(v as Ferramenta)} op={FERRAMENTAS} />
          <EscolhaBanco r="Novo banco" v={s.novoBanco ?? ''} m={(v) => m({ novoBanco: v })} bancos={bancosUsados(d.travas)} termo={s.novaFerramenta === 'termo'} />
          <NiveisDaNova f={s.novaFerramenta} v={s.nova ?? {}} m={(nova) => m({ nova })} mes={s.novoMes} data={s.executarEm} contratos={s.contratos} />
        </div></>}
        <h3>Ordem</h3>
        <div className="grade-campos">
          <Escolha r="Tipo de ordem" v={s.ordem} m={(v) => m({ ordem: v as SolicitacaoMesa['ordem'], limite: undefined })} op={[{ id: 'mercado', nome: 'A mercado' }, { id: 'limite', nome: porDiferenca(s) ? 'Com diferença mínima' : 'Com preço máximo' }]} />
          {s.ordem === 'limite' && <Numero r={porDiferenca(s) ? 'Diferença mínima (R$/@)' : 'Preço máximo (R$/@)'} v={s.limite} m={(v) => m({ limite: v })} dica={porDiferenca(s) ? 'Preço do mês novo menos o do mês atual.' : 'Para encerrar, a mesa compra: até este preço.'} />}
          <Texto largo r="Observação para a mesa" v={s.observacao} m={(v) => m({ observacao: v })} />
        </div>
        <div className="avaliacao" data-campo="previa"><b>A mesa vai:</b> {oQueFazer(s).join(' e ')}, {quantos(s.contratos)}. {textoOrdem(s)}.</div>
      </>}
      <Erros e={erros} />
      <div className="acoes-rodape">
        <button type="button" className="btn" disabled={!t || !!impede} onClick={() => void aoSalvar(s)}>Salvar solicitação</button>
        <button type="button" className="btn-sec" onClick={aoCancelar}>Cancelar</button>
      </div>
    </section>
  );
}

/** O que a mesa devolveu: vira liquidação ou rolagem na trava. */
function Lancamento({ s, hoje, erros, aoGravar, aoCancelar }: { s: SolicitacaoMesa; hoje: string; erros: string[]; aoGravar: (x: { data: string; contratos: number; preco?: number; novoValor?: number; nova?: OperacaoNova }) => Promise<void>; aoCancelar: () => void }) {
  const [x, setX] = useState({ data: hoje, contratos: saldoDaMesa(s) as number | undefined, preco: undefined as number | undefined, novoValor: s.nova?.valor, nova: s.nova });
  const rola = s.tipo === 'rolagem';
  // na fence o ajuste depende da barreira: a conta certa aparece na trava
  const ajuste = x.contratos && x.preco && s.ferramenta !== 'knockin' ? (s.valorTravado - x.preco) * x.contratos * ARROBAS_POR_CONTRATO : null;
  return (
    <section className="painel" data-campo="lancamento">
      <h2>Lançar a execução da solicitação {s.numero}</h2>
      <p className="sub">{NOME_PEDIDO[s.tipo]} do lote {s.lote ?? s.lotes ?? '—'}, {s.contraparte}. {oQueFazer(s).join(' e ')}. Travado a {brl(s.valorTravado)}/@.</p>
      <div className="grade-campos">
        <Texto r="Data da execução" tipo="date" v={x.data} m={(v) => setX({ ...x, data: v ?? '' })} />
        <Numero r="Contratos executados" inteiro v={x.contratos} m={(v) => setX({ ...x, contratos: v })} dica={`Faltam ${num(saldoDaMesa(s), 0)}. Pode ser parcial.`} />
        <Numero r={rola ? 'Preço de saída (R$/@)' : 'Preço de liquidação (R$/@)'} v={x.preco} m={(v) => setX({ ...x, preco: v })} dica={`${codigoB3(s.mes)}, o que a mesa pagou.`} />
        {rola && <Numero r={NOME_VALOR[s.novaFerramenta ?? 'ndf']} v={x.novoValor} m={(v) => setX({ ...x, novoValor: v })} dica={`${codigoB3(s.novoMes!)}. Base e bonificações seguem as da trava atual.`} />}
        {rola && <NiveisDaNova soNiveis f={s.novaFerramenta} v={x.nova ?? {}} m={(nova) => setX({ ...x, nova })} mes={s.novoMes} data={x.data} contratos={x.contratos ?? 0} />}
      </div>
      {ajuste != null && <p className={'avaliacao ' + (ajuste < 0 ? 'atencao' : 'bom')}><b>{brl(Math.abs(ajuste))}</b> {ajuste < 0 ? 'a pagar no ajuste.' : 'a receber no ajuste.'}</p>}
      <Erros e={erros} />
      <div className="acoes-rodape">
        <button type="button" className="btn" onClick={() => void aoGravar({ ...x, contratos: x.contratos ?? 0 })}>Lançar no sistema</button>
        <button type="button" className="btn-sec" onClick={aoCancelar}>Cancelar</button>
      </div>
    </section>
  );
}
