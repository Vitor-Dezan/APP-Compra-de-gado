import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { excluirVenda, salvarVenda } from '../../../src/dados/venda';
import { congeladosTrava } from '../../../src/dominio/venda/congelar';
import { AvisoCongelado, CamposCongelados } from '../../../src/ui/Congelado';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useGuardado } from '../../../src/ui/guardado';
import { apartesDaCompra, contaLote, contaPosicao, contratosAbertos, contratosFixados, FERRAMENTAS, nomeAparte, nomeFerramenta, nomesDeLote, normalizarLote, precoFinalTrava, resultadoTrava, situacaoTrava, partesDaTrava, textoLotes, venceu, type Ferramenta, type Trava } from '../../../src/dominio/venda/plataforma';
import { comLotes, dividirPorIgual, excessoDoLote, linhasDaTrava, totalADividir, type LinhaLote } from '../../../src/dominio/venda/rateio';
import { ARROBAS_POR_CONTRATO, conferirMes, vencimentoTrava } from '../../../src/dominio/venda/trava';
import { bancosUsados, fazendaDaTrava, mesBR, mesCurto, nomeFazenda, nomesParaLote, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Duplo, Erros, Escolha, EscolhaBanco, Numero, Numeros, Texto, Tipo, Titulo } from '../ui';
import { Avaliacao } from './Compras';
import { Encerrados, Encerramento } from './Encerramento';
import { AcompanhaDerivativo, FechamentoDoDia } from './Derivativo';
import { codigoB3, porcaoDoDia, pregoesDaTrava, validarDerivativo } from '../../../src/dominio/venda/derivativo';

const PONTOS: Record<Ferramenta, string> = {
  ndf: 'Se o mercado subir, há valor a pagar no vencimento. A venda física é feita à parte.',
  termo: 'Há compromisso de entregar os animais. Sem uma opção de compra (call), a alta não é aproveitada.',
  acumulador: 'Fechou acima do preço de fixação: fixa o dobro no dia. Entre o gatilho e ele: fixa uma porção. No gatilho ou abaixo: não fixa, e continua no próximo pregão. Não tem preço mínimo garantido.',
  knockin: 'A put garante o preço mínimo. Enquanto a barreira não for tocada, a alta é livre; se tocar, o máximo passa a ser a call, até o fim.',
};
type Linha = { t: Trava; fazenda?: string; hoje: string };
const COLUNAS: Coluna<Linha>[] = [
  { id: 'trava', titulo: 'Trava', texto: ({ t }) => `${nomeFerramenta(t.ferramenta)} ${t.contraparte}`, celula: ({ t }) => <Duplo forte a={t.contraparte || '—'} b={<Tipo f={t.ferramenta} />} /> },
  { id: 'venc', titulo: 'Vencimento', texto: ({ t }) => t.mesVencimento, celula: ({ t }) => dataBR(vencimentoTrava(t.mesVencimento)) },
  { id: 'lote', titulo: 'Lote', texto: ({ t }) => [textoLotes(t), t.pedido].filter(Boolean).join(' · ') || '—', celula: ({ t }) => <Duplo a={textoLotes(t) ?? '—'} b={t.pedido} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ fazenda }) => nomeFazenda(fazenda), visivel: false },
  { id: 'data', titulo: 'Negociada em', texto: ({ t }) => t.data, celula: ({ t }) => dataBR(t.data) },
  { id: 'contratos', titulo: 'Contratos', numero: true, texto: ({ t }) => num(contratosFixados(t), 0), celula: ({ t }) => (t.acumulado == null ? num(t.contratos, 0) : <Duplo a={num(t.acumulado, 1)} b={`de ${num(t.contratos, 1)}`} />) },
  { id: 'abertos', titulo: 'Em aberto', numero: true, texto: ({ t }) => num(contratosAbertos(t), 0), celula: ({ t }) => <strong>{num(contratosAbertos(t), 0)}</strong> },
  { id: 'final', titulo: 'Valor final R$/@', numero: true, texto: ({ t }) => brl(precoFinalTrava(t)) },
  { id: 'situacao', titulo: 'Situação', texto: ({ t, hoje }) => situacaoTrava(t, hoje), celula: ({ t, hoje }) => <span className={'chip s-' + situacaoTrava(t, hoje).toLowerCase()}>{situacaoTrava(t, hoje)}</span> },
  { id: 'resultado', titulo: 'Resultado', numero: true, texto: ({ t }) => (t.liquidacoes.length ? brl(resultadoTrava(t)) : '—'), celula: ({ t }) => (t.liquidacoes.length ? <span className={resultadoTrava(t) < 0 ? 'negativo' : 'positivo'}>{brl(resultadoTrava(t))}</span> : <span className="apagado">—</span>) },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês de vencimento', ({ t }) => t.mesVencimento), fFazenda((l) => l.fazenda), fTipo(({ t }) => [t.ferramenta]),
  { id: 'contraparte', r: 'Banco', de: ({ t }) => [t.contraparte] },
];

export function ListaTravas({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useGuardado<'abertas' | 'encerradas' | 'todas'>('travas', 'abertas');
  const linhas = useMemo(() => d.travas.filter((t) => ver === 'todas' || (contratosAbertos(t) > 0 || !!t.acumulando) === (ver === 'abertas'))
    .sort((a, b) => (ver === 'abertas' ? a.mesVencimento.localeCompare(b.mesVencimento) : b.data.localeCompare(a.data))).map((t) => ({ t, fazenda: fazendaDaTrava(d, t), hoje: d.hoje })), [d, ver]);
  const { filtradas, barra } = useFiltros('travas', linhas, FILTROS);
  const abertos = filtradas.reduce((s, { t }) => s + (venceu(t, d.hoje) ? 0 : contratosAbertos(t)), 0);
  return (
    <>
      <Titulo titulo="Travas" sub={`${num(abertos, 0)} contratos em aberto na lista, ${num(abertos * ARROBAS_POR_CONTRATO, 0)} @`} acoes={<Link className="btn" to="/travas/nova">Lançar trava</Link>} />
      <div className="segmentado">{([['abertas', 'Em aberto'], ['encerradas', 'Encerradas'], ['todas', 'Todas']] as const).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
      {barra}
      <FechamentoDoDia d={d} />
      <section className="painel">
        <TabelaPaginada key={ver} aba={ver} titulo="Travas" linhas={filtradas} colunas={COLUNAS} chave={({ t }) => t.id} aoAbrir={({ t }) => ir(`/travas/${t.id}`)} nomeExportacao="travas" buscaPlaceholder="Lote, pedido ou banco" vazio="Nenhuma trava com estes filtros." />
      </section>
    </>
  );
}

export function TelaTrava({ d }: { d: DadosVenda }) {
  const { id = '' } = useParams();
  const [q] = useSearchParams();
  const existente = d.travas.find((t) => t.id === id);
  if (id !== 'nova' && !existente) return <section className="painel"><p>Trava não encontrada.</p><Link className="voltar" to="/travas">Travas</Link></section>;
  return <Formulario key={id} d={d} inicial={existente} posicaoId={q.get('posicao') ?? undefined} loteId={q.get('lote') ?? undefined} />;
}

function nova(d: DadosVenda, posicaoId?: string, loteId?: string): Trava {
  const t: Trava = { id: novoId(), data: d.hoje, mesVencimento: '', ferramenta: 'ndf', contraparte: '', contratos: 0, valorTravado: 0, liquidacoes: [] };
  const p = d.posicoes.find((x) => x.id === posicaoId);
  if (p) {
    const c = contaPosicao(p, d.travas);
    Object.assign(t, { posicaoId: p.id, pedido: p.pedido, lote: p.lote, fazenda: p.fazenda, sexoRaca: `${p.sexo} ${p.raca}`, mesVencimento: c.mesTrava, contratos: Math.max(0, -c.pendentes), ferramenta: p.ferramenta ?? 'ndf', valorTravado: p.nivel ?? p.precoPrevisto ?? 0 });
  }
  const l = d.lotes.find((x) => x.id === loteId);
  if (l) {
    const c = contaLote(l, d.travas);
    Object.assign(t, { lote: l.nome, fazenda: l.fazenda, sexoRaca: `${l.sexo} ${l.raca}`, mesVencimento: c.dataEmbarque.slice(0, 7), contratos: Math.max(0, Math.round(c.contratos * 0.8 - c.contratosTravados)) });
  }
  return t;
}

function Formulario({ d, inicial, posicaoId, loteId }: { d: DadosVenda; inicial?: Trava; posicaoId?: string; loteId?: string }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [editada, setEditada] = useState<Trava | null>(() => (inicial ? null : nova(d, posicaoId, loteId)));
  const [base, setBase] = useState(inicial);
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [corrigindo, setCorrigindo] = useState(false);
  const t = editada ?? inicial!;
  const presos = congeladosTrava(inicial);
  const campos = corrigindo ? {} : presos;
  // lotes em digitação; vazio = os que estão na trava
  const [linhas, setLinhas] = useState<LinhaLote[] | null>(null);
  const lotesDaTela = linhas ?? linhasDaTrava(t);
  const nomesDaTela = lotesDaTela.flatMap((l) => nomesDeLote(l.lote));
  const m = (x: Partial<Trava>) => {
    if (!editada) setBase(inicial);
    setEditada({ ...t, ...x }); setAviso('');
  };
  const acumulador = t.ferramenta === 'acumulador', fence = t.ferramenta === 'knockin';
  const pregoes = acumulador ? pregoesDaTrava(t).length : 0, porcao = acumulador ? porcaoDoDia(t) * ARROBAS_POR_CONTRATO : 0;
  const posicao = d.posicoes.find((p) => p.id === t.posicaoId);
  const final = precoFinalTrava(t);
  const irmaos = posicao && !inicial ? apartesDaCompra(posicao, d.posicoes) : [];
  const planejado = posicao?.precoPrevisto;
  const lotes = d.lotes.filter((l) => !l.embarcadoEm && nomesDaTela.includes(normalizarLote(l.nome)));
  const abertas = d.posicoes.filter((p) => p.id === t.posicaoId || contaPosicao(p, d.travas).dataVenda >= d.hoje);
  const anterior = d.travas.find((x) => x.id === t.rolagemDe);
  const seguintes = d.travas.filter((x) => x.rolagemDe === t.id);

  async function tentar(f: () => Promise<unknown>, ok: string) {
    setErros([]); setAviso('');
    try { await f(); setAviso(ok); return true; } catch (x) { setErros(errosDe(x)); return false; }
  }
  async function salvar() {
    const e: string[] = [];
    if (!t.data) e.push('Informe a data da negociação.');
    if (!t.mesVencimento) e.push('Informe o mês de vencimento.');
    if (!t.contraparte.trim() && t.ferramenta !== 'termo') e.push('Escolha o banco.');
    if (!(t.contratos > 0)) e.push('Informe a quantidade de contratos.');
    if (t.contratos < t.liquidacoes.reduce((s, l) => s + l.contratos, 0)) e.push('A quantidade não pode ser menor que os contratos já liquidados.');
    if (!(t.valorTravado > 0)) e.push(acumulador ? 'Informe o preço de fixação.' : fence ? 'Informe a put.' : 'Informe o valor travado.');
    // as antigas, sem estes campos, continuam podendo ser salvas
    if (!inicial || t.gatilho || t.porDia || t.call || t.barreira) e.push(...validarDerivativo(t));
    // trava antiga, dividida por igual, só pede a divisão se alguém mexer nos lotes
    // no acumulador a divisão é proporção do fixado e continua valendo
    const r = linhas || !inicial || (partesDaTrava(t) && t.acumulado == null) ? comLotes(t, lotesDaTela) : { trava: t, erros: [] };
    e.push(...r.erros);
    setErros(e);
    if (e.length) return;
    if (posicao?.equilibrio != null && final < posicao.equilibrio && !confirm('Esta trava fica abaixo do ponto de equilíbrio da compra. Gravar mesmo assim?')) return;
    if (await tentar(() => salvarVenda(banco, u, 'travas', r.trava, base, corrigindo), 'Trava salva.')) {
      setLinhas(null);
      setCorrigindo(false);
      if (inicial) setEditada(null);
      else ir(`/travas/${t.id}`, { replace: true });
    }
  }

  return (
    <CamposCongelados.Provider value={campos}>
      <Titulo voltar={['/travas', 'Travas']} titulo={inicial ? `${nomeFerramenta(t.ferramenta)} ${t.contraparte}` : 'Nova trava'}
        sub={inicial && <>{situacaoTrava(t, d.hoje)}{posicao && <> · <Link to={`/compras/${encodeURIComponent(posicao.id)}`}>compra {posicao.pedido ?? posicao.fornecedor}</Link>{posicao.apartes && `, ${nomeAparte(posicao)}`}</>}{anterior && <> · <Link to={`/travas/${anterior.id}`}>rolada de {mesBR(anterior.mesVencimento)}</Link></>}{seguintes.map((s) => <span key={s.id}> · <Link to={`/travas/${s.id}`}>rolada para {mesBR(s.mesVencimento)}</Link></span>)}</>} />
      <section className="painel">
        <Numeros itens={[
          t.acumulado != null ? ['Fixado até hoje', `${num(t.acumulado * ARROBAS_POR_CONTRATO, 0)} @`, `${num(t.acumulado, 1)} de ${num(t.contratos, 1)} contratos`]
            : [acumulador ? 'Contratado' : 'Quantidade', `${num(t.contratos * ARROBAS_POR_CONTRATO, 0)} @`, `${num(t.contratos, 0)} contratos`],
          ['Em aberto', num(contratosAbertos(t), 0), 'contratos'],
          [fence ? 'Preço mínimo' : 'Valor final', `${brl(final)}/@`, 'com base, bônus e opção'],
          [fence ? 'Mínimo garantido' : 'Valor fixado', brl(final * contratosFixados(t) * ARROBAS_POR_CONTRATO)],
          ['Resultado', t.liquidacoes.length ? brl(resultadoTrava(t)) : '—', t.ferramenta === 'termo' ? 'termo é entrega física' : 'só dos liquidados'],
        ]} />
        {contratosAbertos(t) > 0 && lotes.map((l) => { const c = contaLote(l); const s = t.mesVencimento && conferirMes(t.mesVencimento, c.dataEmbarque); return s && s !== 'casada' ? <p key={l.id} className={'avaliacao ' + (s === 'rolar' ? 'ruim' : 'atencao')}><b>{s === 'rolar' ? '▲' : '●'} {l.nome}</b> embarca em {dataBR(c.dataEmbarque)}. {s === 'rolar' ? 'A trava vence antes: precisa rolar.' : 'A trava vence depois do embarque.'}</p> : null; })}
        {posicao && t.valorTravado > 0 && <Avaliacao p={posicao} preco={final} />}
      </section>
      {inicial && !editada && <AcompanhaDerivativo d={d} t={t} />}
      <section className="painel">
        <h2>Negociação</h2>
        <AvisoCongelado campos={presos} gestor={u.perfis.includes('gestor')} corrigindo={corrigindo} aoCorrigir={() => { setCorrigindo(true); setAviso(''); }} dica="O contrato assinado, a observação e o que está em branco ainda podem ser preenchidos. Para mudar de mês, use a rolagem. Só o Gestor corrige." />
        {irmaos.length > 1 && <><p className="sub">Escolha o aparte desta trava. Cada um tem o seu mês e a sua ferramenta.</p>
          <div className="segmentado" role="radiogroup" aria-label="Aparte">{irmaos.map((x) => { const c = contaPosicao(x, d.travas); return <button key={x.id} type="button" role="radio" aria-checked={x.id === t.posicaoId} className={x.id === t.posicaoId ? 'ativo' : ''} onClick={() => { setLinhas(null); setEditada({ ...nova(d, x.id), id: t.id, data: t.data, contraparte: t.contraparte }); }}>Aparte {x.aparte} · {mesCurto(c.mesTrava)}{c.pendentes < 0 ? ` · faltam ${num(-c.pendentes, 0)}` : ' · completa'}</button>; })}</div></>}
        <p className="sub">{nomeFerramenta(t.ferramenta)}: {PONTOS[t.ferramenta]}</p>
        {planejado != null && !campos.valorTravado && <div className="planejado">
          <div><b>Planejado na calculadora: {brl(planejado)}/@</b><span>Preço de venda usado para calcular a compra. O gestor decide se continua com ele.</span></div>
          <div className="segmentado">
            <button type="button" className={t.valorTravado === planejado ? 'ativo' : ''} onClick={() => m({ valorTravado: planejado })}>Continuar com este valor</button>
            <button type="button" className={t.valorTravado !== planejado ? 'ativo' : ''} onClick={() => { if (t.valorTravado === planejado) m({ valorTravado: 0 }); setTimeout(() => document.querySelector<HTMLInputElement>('[aria-label="Valor travado (R$/@)"], [aria-label^="Preço de fixação"], [aria-label^="Put comprada"]')?.focus()); }}>Usar outro valor</button>
          </div>
        </div>}
        <div className="grade-campos">
          <Escolha c="ferramenta" r="Ferramenta" v={t.ferramenta} m={(v) => m({ ferramenta: v as Ferramenta })} op={FERRAMENTAS} />
          <EscolhaBanco c="contraparte" r="Banco" v={t.contraparte} m={(v) => m({ contraparte: v })} bancos={bancosUsados(d.travas)} termo={t.ferramenta === 'termo'} />
          <Texto c="data" r="Data da negociação" tipo="date" v={t.data} m={(v) => m({ data: v ?? '' })} />
          <Texto c="mesVencimento" r={acumulador || fence ? 'Contrato de referência (mês)' : 'Mês de vencimento'} tipo="month" v={t.mesVencimento} m={(v) => m({ mesVencimento: v ?? '' })} dica={t.mesVencimento ? `${acumulador || fence ? `${codigoB3(t.mesVencimento)} na B3. ` : ''}Termina em ${dataBR(vencimentoTrava(t.mesVencimento))}, último dia do mês.` : undefined} />
          {acumulador && <>
            <Texto c="inicio" r="Primeiro pregão" tipo="date" v={t.inicio} perto={t.data} m={(v) => m({ inicio: v })} dica={t.inicio ? undefined : 'Vazio, vale a data da negociação.'} />
            <Texto c="expiracao" r="Último pregão (expiração)" tipo="date" v={t.expiracao} perto={t.mesVencimento ? vencimentoTrava(t.mesVencimento) : undefined} m={(v) => m({ expiracao: v })} dica={`${t.expiracao ? '' : 'Vazio, vale o último dia do mês. '}${pregoes ? `${num(pregoes, 0)} pregões, sem fins de semana e feriados.` : ''}` || undefined} />
            <Numero c="gatilho" r="Gatilho (R$/@)" v={t.gatilho} m={(v) => m({ gatilho: v })} dica="Fechou nele ou abaixo: o dia não fixa." />
            <Numero c="porDia" r="Porção por pregão (@)" v={porcao || undefined} m={(v) => m({ porDia: v ? v / ARROBAS_POR_CONTRATO : undefined })}
              dica={!porcao ? 'Calculada com os contratos e as datas.' : `${t.porDia ? 'Digitada. Apague para voltar à conta.' : `${num(t.contratos * ARROBAS_POR_CONTRATO, 0)} @ ÷ ${num(pregoes, 0)} pregões.`} Na dobra, ${num(2 * porcao, 2)} @.`} />
          </>}
          {fence && <>
            <Numero c="call" r="Call vendida (R$/@)" v={t.call} m={(v) => m({ call: v })} dica="Preço máximo, só se a barreira for tocada." />
            <Numero c="barreira" r="Barreira KI (R$/@)" v={t.barreira} m={(v) => m({ barreira: v })} dica="Acima da call." />
            <Texto c="expiracao" r="Expiração" tipo="date" v={t.expiracao} perto={t.mesVencimento ? vencimentoTrava(t.mesVencimento) : undefined} m={(v) => m({ expiracao: v })} dica={t.expiracao ? undefined : 'Vazia, vale o último dia do mês.'} />
          </>}
          {(acumulador || fence) && <Escolha c="fechamento" r="Preço do dia na B3" v={t.fechamento ?? 'ajuste'} m={(v) => m({ fechamento: v as Trava['fechamento'] })} op={[{ id: 'ajuste', nome: 'Preço de ajuste' }, { id: 'ultimo', nome: 'Último negócio' }]} />}
          <Numero c="contratos" r="Contratos (330 @ cada)" inteiro={!acumulador} dica={acumulador ? `Quantidade contratada, sem a dobra.${porcao ? ` Com dobra em todos os pregões, ${num(2 * porcao * pregoes / ARROBAS_POR_CONTRATO, 1)}.` : ''}` : undefined} v={t.contratos} m={(v) => { if (linhas?.length === 1) setLinhas([{ lote: linhas[0].lote }]); m({ contratos: v ?? 0 }); }} />
          <Numero c="valorTravado" r={acumulador ? 'Preço de fixação (R$/@)' : fence ? 'Put comprada (R$/@)' : 'Valor travado (R$/@)'} v={t.valorTravado || undefined} m={(v) => m({ valorTravado: v ?? 0 })} />
          <Numero c="base" r="Base (%)" pct v={t.base} m={(v) => m({ base: v })} />
          <Numero c="angus" r="Bonificação Angus (%)" pct v={t.angus} m={(v) => m({ angus: v })} />
          <Numero c="bonificacoes" r="Outras bonificações (R$/@)" v={t.bonificacoes} m={(v) => m({ bonificacoes: v })} dica="EU, Hilton, couro e outras" />
          <Numero c="custoOpcao" r={acumulador || fence ? 'Custo da estrutura (R$/@)' : 'Custo da opção (R$/@)'} v={t.custoOpcao} m={(v) => m({ custoOpcao: v })} />
          {t.descricao && <Texto c="descricao" largo r="Nível, gatilho ou barreira" v={t.descricao} m={(v) => m({ descricao: v })} />}
          {fence && !t.tocouEm && <label className="check"><input type="checkbox" checked={!!t.tocouBarreira} onChange={(e) => m({ tocouBarreira: e.target.checked || undefined })} />O banco avisou que a barreira foi tocada</label>}
        </div>
        <LotesDaTrava preso={!!campos.lote} d={d} t={{ ...t, lote: nomesDaTela.join(' / ') }} linhas={lotesDaTela} porIgual={!linhas && !!inicial && !partesDaTrava(t)} aoMudar={(x) => { m({}); setLinhas(x); }} />
        <h3>Vínculos</h3>
        <div className="grade-campos">
          <Escolha c="posicaoId" r="Compra" v={t.posicaoId} vazio="Sem compra ligada" m={(v) => { const p = d.posicoes.find((x) => x.id === v); const semLote = !nomesDaTela.length; if (semLote) setLinhas(null); m({ posicaoId: v || undefined, ...(p && { pedido: p.pedido, fazenda: p.fazenda, ...(semLote && { lote: p.lote }), valorTravado: t.valorTravado || p.nivel || p.precoPrevisto || 0 }) }); }}
            op={abertas.map((p) => ({ id: p.id, nome: [p.pedido ?? 'sem pedido', p.fornecedor, nomeAparte(p), p.apartes && mesCurto(contaPosicao(p, []).mesTrava), p.lote].filter(Boolean).join(' · ') }))} />
          <Texto c="numeroContrato" r="Número do contrato" v={t.numeroContrato} m={(v) => m({ numeroContrato: v })} />
          <label className="check"><input type="checkbox" checked={!!t.assinado} onChange={(e) => m({ assinado: e.target.checked })} />Contrato assinado</label>
          {t.ferramenta === 'termo' && inicial && <><Numero r="@ entregues" v={t.arrobasEntregues} m={(v) => m({ arrobasEntregues: v })} dica={t.arrobasEntregues != null ? `Diferença: ${num(t.arrobasEntregues - t.contratos * ARROBAS_POR_CONTRATO, 0)} @` : undefined} /><Numero r="Cabeças entregues" inteiro v={t.cabecasEntregues} m={(v) => m({ cabecasEntregues: v })} /></>}
          <Texto largo r="Observação" v={t.observacao} m={(v) => m({ observacao: v })} />
        </div>
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editada} onClick={() => void salvar()}>Salvar trava</button>
          {editada && inicial && <button type="button" className="btn-sec" onClick={() => { setEditada(null); setLinhas(null); setErros([]); setCorrigindo(false); }}>Desfazer</button>}
          {inicial && !editada && <button type="button" className="btn-sec perigo" disabled={!!seguintes.length || t.liquidacoes.length > 0} title={t.liquidacoes.length ? 'Desfaça antes a liquidação ou a rolagem' : undefined} onClick={() => { if (confirm('Excluir esta trava?')) void tentar(() => excluirVenda(banco, u, 'travas', t.id), '').then((ok) => ok && ir('/travas')); }}>Excluir trava</button>}
        </div>
      </section>
      {inicial && !editada && <OndeEncerrar d={d} t={t} />}
    </CamposCongelados.Provider>
  );
}

/** Um lote finalidade por linha, com os contratos que vão para ele. */
function LotesDaTrava(p: { preso: boolean; d: DadosVenda; t: Trava; linhas: LinhaLote[]; porIgual: boolean; aoMudar: (l: LinhaLote[]) => void }) {
  const { d, t, linhas } = p;
  const total = totalADividir(t), corre = t.acumulado != null, casas = corre ? 1 : 0;
  const varios = linhas.length > 1;
  const falta = Math.round((total - linhas.reduce((s, l) => s + (l.contratos ?? 0), 0)) * 100) / 100;
  const muda = (k: number, x: Partial<LinhaLote>) => p.aoMudar(linhas.map((l, j) => (j === k ? { ...l, ...x } : l)));
  const outras = d.travas.filter((x) => x.id !== t.id);
  const pede = (nome: string) => {
    const l = d.lotes.find((x) => !x.embarcadoEm && normalizarLote(x.nome) === normalizarLote(nome));
    if (!l) return undefined;
    const c = contaLote(l, outras);
    return `O lote tem ${num(c.contratos, 1)} contratos a vender${c.contratosTravados ? `, ${num(c.contratosTravados, 1)} já em outras travas` : ''}.`;
  };
  const excesso = varios ? undefined : excessoDoLote(t, d.lotes.filter((x) => !x.embarcadoEm), outras);
  const restam = linhas.some((l) => l.contratos) && falta > 0 ? falta : undefined;
  return <div data-campo="lotes">
    <h3>Lotes finalidade</h3>
    {corre && <p className="sub">Divida os {num(total, 1)} contratos fixados até hoje, com dobra e porção simples{Math.abs(total - t.contratos) >= 0.05 && `, e não os ${num(t.contratos, 1)} contratados`}.{t.acumulando && ' O que fixar daqui para frente segue a mesma proporção.'}</p>}
    {excesso && !p.preso && <p className="avaliacao atencao">▲ <b>{linhas[0].lote} {excesso.precisa > 0 ? `precisa de ${num(excesso.precisa, 1)} contratos` : 'já está coberto por outras travas'}.</b> {excesso.sobra === 1 ? 'Sobra' : 'Sobram'} {num(excesso.sobra, 1)} para outro lote.</p>}
    <ol className="lotes-trava">{linhas.map((l, k) => <li key={k}>
      <Texto c="lote" r="Lote finalidade" v={l.lote} m={(v) => muda(k, { lote: v ?? '' })} lista={nomesParaLote(d)} dica={pede(l.lote)} />
      <Numero c="lote" r="Contratos" inteiro={!corre} casas={corre ? 1 : undefined} v={varios ? l.contratos : l.contratos ?? (l.lote ? total || undefined : undefined)} m={(v) => muda(k, { contratos: v })} />
      {!p.preso && (varios || l.lote) && <button type="button" className="link" aria-label={`Tirar o lote ${l.lote || k + 1}`} onClick={() => p.aoMudar(varios ? linhas.filter((_, j) => j !== k) : [{ lote: '' }])}>Tirar</button>}
    </li>)}</ol>
    {!p.preso && <div className="linha-pedido">
      <button type="button" className="btn-sec" onClick={() => p.aoMudar(excesso && excesso.precisa > 0 ? [{ ...linhas[0], contratos: excesso.precisa }, { lote: '', contratos: excesso.sobra }] : [...linhas, { lote: '', contratos: restam }])}>{excesso && excesso.precisa > 0 ? 'Passar a sobra para outro lote' : 'Incluir lote'}</button>
      {varios && total > 0 && <button type="button" className="btn-sec" onClick={() => p.aoMudar(dividirPorIgual(linhas, total, casas))}>Dividir por igual</button>}
    </div>}
    {varios && (p.porIgual ? <p className="sub">Hoje os {num(total, casas)} contratos estão divididos por igual entre os {linhas.length} lotes. Informe quantos vão para cada um.</p>
      : <p className={'avaliacao ' + (falta ? 'atencao' : 'bom')} role="status"><b>{num(total - falta, casas)} de {num(total, casas)} contratos distribuídos.</b> {falta > 0 ? `Faltam ${num(falta, casas)}.` : falta < 0 ? `Passou ${num(-falta, casas)}.` : ''}</p>)}
  </div>;
}

/** A liquidação e a rolagem são feitas no lote. Trava sem lote cadastrado ainda pode ser encerrada aqui. */
function OndeEncerrar({ d, t }: { d: DadosVenda; t: Trava }) {
  const ir = useNavigate();
  const lotes = d.lotes.filter((l) => nomesDeLote(t.lote).includes(normalizarLote(l.nome)));
  const abertos = contratosAbertos(t);
  return (
    <section className="painel">
      <h2>Liquidação e rolagem</h2>
      {lotes.length > 0 ? <>
        <Encerrados t={t} />
        <p className="sub">{abertos > 0 ? `${num(abertos, 0)} ${abertos === 1 ? 'contrato' : 'contratos'} em aberto. Para liquidar ou rolar, abra o lote.` : 'Todos os contratos já foram encerrados.'}</p>
        <div className="botoes">{lotes.map((l) => <Link key={l.id} className="btn-sec" to={`/lotes/${l.id}?trava=${encodeURIComponent(t.id)}`}>Abrir lote {l.nome}</Link>)}</div>
      </> : <>
        <p className="sub">Esta trava ainda não está em um lote do Multbovinos. Com o lote, a liquidação e a rolagem ficam em Lotes e embarques.</p>
        {t.posicaoId && <div className="botoes"><Link className="btn-sec" to={`/compras/${encodeURIComponent(t.posicaoId)}`}>Ligar a compra ao lote</Link></div>}
        <details open={t.liquidacoes.length > 0 || t.mesVencimento < d.hoje.slice(0, 7)}><summary>Encerrar sem lote</summary><Encerramento t={t} hoje={d.hoje} aoRolar={(id) => ir(`/travas/${id}`)} /></details>
      </>}
    </section>
  );
}
