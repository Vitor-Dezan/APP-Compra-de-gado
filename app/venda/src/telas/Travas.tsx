import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { desfazerLiquidacao, excluirVenda, liquidarTrava, rolarTrava, salvarVenda } from '../../../src/dados/venda';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { apartesDaCompra, contaLote, contaPosicao, contratosAbertos, FERRAMENTAS, nomeAparte, nomeFerramenta, nomesDeLote, normalizarLote, precoFinalTrava, resultadoTrava, situacaoTrava, type Ferramenta, type Liquidacao, type Trava } from '../../../src/dominio/venda/plataforma';
import { ARROBAS_POR_CONTRATO, conferirMes } from '../../../src/dominio/venda/trava';
import { fazendaDaTrava, mesBR, mesCurto, nomeFazenda, nomesParaLote, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Duplo, Erros, Escolha, Numero, Numeros, Texto, Tipo, Titulo } from '../ui';
import { Avaliacao } from './Compras';

const PONTOS: Record<Ferramenta, string> = {
  ndf: 'Se o mercado subir, há valor a pagar no vencimento. A venda física é feita à parte.',
  termo: 'Há compromisso de entregar os animais. Sem uma opção de compra (call), a alta não é aproveitada.',
  acumulador: 'Fechamento abaixo do gatilho: o dia não trava. Acima do nível: trava o dobro da quantidade.',
  knockin: 'Garante o piso e deixa ganhar na alta até a barreira. Se ela for tocada, o preço volta a ficar preso no piso.',
};
type Linha = { t: Trava; fazenda?: string };
const COLUNAS: Coluna<Linha>[] = [
  { id: 'trava', titulo: 'Trava', texto: ({ t }) => `${nomeFerramenta(t.ferramenta)} ${t.contraparte}`, celula: ({ t }) => <Duplo forte a={t.contraparte || '—'} b={<Tipo f={t.ferramenta} />} /> },
  { id: 'venc', titulo: 'Vencimento', texto: ({ t }) => t.mesVencimento, celula: ({ t }) => mesCurto(t.mesVencimento) },
  { id: 'lote', titulo: 'Lote', texto: ({ t }) => [t.lote, t.pedido].filter(Boolean).join(' · ') || '—', celula: ({ t }) => <Duplo a={t.lote ?? '—'} b={t.pedido} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ fazenda }) => nomeFazenda(fazenda), visivel: false },
  { id: 'data', titulo: 'Negociada em', texto: ({ t }) => t.data, celula: ({ t }) => dataBR(t.data) },
  { id: 'contratos', titulo: 'Contratos', numero: true, texto: ({ t }) => num(t.contratos, 0) },
  { id: 'abertos', titulo: 'Em aberto', numero: true, texto: ({ t }) => num(contratosAbertos(t), 0), celula: ({ t }) => <strong>{num(contratosAbertos(t), 0)}</strong> },
  { id: 'final', titulo: 'Valor final R$/@', numero: true, texto: ({ t }) => brl(precoFinalTrava(t)) },
  { id: 'situacao', titulo: 'Situação', texto: ({ t }) => situacaoTrava(t), celula: ({ t }) => <span className={'chip s-' + situacaoTrava(t).toLowerCase()}>{situacaoTrava(t)}</span> },
  { id: 'resultado', titulo: 'Resultado', numero: true, texto: ({ t }) => (t.liquidacoes.length ? brl(resultadoTrava(t)) : '—'), celula: ({ t }) => (t.liquidacoes.length ? <span className={resultadoTrava(t) < 0 ? 'negativo' : 'positivo'}>{brl(resultadoTrava(t))}</span> : <span className="apagado">—</span>) },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês de vencimento', ({ t }) => t.mesVencimento), fFazenda((l) => l.fazenda), fTipo(({ t }) => [t.ferramenta]),
  { id: 'contraparte', r: 'Contraparte', de: ({ t }) => [t.contraparte] },
];

export function ListaTravas({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [ver, setVer] = useState<'abertas' | 'encerradas' | 'todas'>('abertas');
  const linhas = useMemo(() => d.travas.filter((t) => ver === 'todas' || contratosAbertos(t) > 0 === (ver === 'abertas'))
    .sort((a, b) => (ver === 'abertas' ? a.mesVencimento.localeCompare(b.mesVencimento) : b.data.localeCompare(a.data))).map((t) => ({ t, fazenda: fazendaDaTrava(d, t) })), [d, ver]);
  const { filtradas, barra } = useFiltros('travas', linhas, FILTROS);
  const abertos = filtradas.reduce((s, { t }) => s + contratosAbertos(t), 0);
  return (
    <>
      <Titulo titulo="Travas" sub={`${num(abertos, 0)} contratos em aberto na lista, ${num(abertos * ARROBAS_POR_CONTRATO, 0)} @`} acoes={<Link className="btn" to="/travas/nova">Lançar trava</Link>} />
      <div className="segmentado">{([['abertas', 'Em aberto'], ['encerradas', 'Encerradas'], ['todas', 'Todas']] as const).map(([k, r]) => <button type="button" key={k} className={ver === k ? 'ativo' : ''} onClick={() => setVer(k)}>{r}</button>)}</div>
      {barra}
      <section className="painel">
        <TabelaPaginada key={ver} titulo="Travas" linhas={filtradas} colunas={COLUNAS} chave={({ t }) => t.id} aoAbrir={({ t }) => ir(`/travas/${t.id}`)} nomeExportacao="travas" buscaPlaceholder="Lote, pedido ou contraparte" vazio="Nenhuma trava com estes filtros." />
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
    Object.assign(t, { posicaoId: p.id, pedido: p.pedido, lote: p.lote, fazenda: p.fazenda, sexoRaca: `${p.sexo} ${p.raca}`, cabecas: p.cabecas, mesVencimento: c.mesTrava, contratos: Math.max(0, -c.pendentes), ferramenta: p.ferramenta ?? 'ndf', valorTravado: p.nivel ?? p.precoPrevisto ?? 0 });
  }
  const l = d.lotes.find((x) => x.id === loteId);
  if (l) {
    const c = contaLote(l, d.travas);
    Object.assign(t, { lote: l.nome, fazenda: l.fazenda, sexoRaca: `${l.sexo} ${l.raca}`, cabecas: c.cabecasVenda, mesVencimento: c.dataEmbarque.slice(0, 7), contratos: Math.max(0, Math.round(c.contratos * 0.8 - c.contratosTravados)) });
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
  const t = editada ?? inicial!;
  const m = (x: Partial<Trava>) => { if (!editada) setBase(inicial); setEditada({ ...t, ...x }); setAviso(''); };
  const posicao = d.posicoes.find((p) => p.id === t.posicaoId);
  const final = precoFinalTrava(t);
  const irmaos = posicao && !inicial ? apartesDaCompra(posicao, d.posicoes) : [];
  const planejado = posicao?.precoPrevisto;
  const lotes = d.lotes.filter((l) => !l.embarcadoEm && nomesDeLote(t.lote).includes(normalizarLote(l.nome)));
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
    if (!t.contraparte.trim()) e.push('Informe a contraparte (banco, corretora ou frigorífico).');
    if (!(t.contratos > 0)) e.push('Informe a quantidade de contratos.');
    if (t.contratos < t.liquidacoes.reduce((s, l) => s + l.contratos, 0)) e.push('A quantidade não pode ser menor que os contratos já liquidados.');
    if (!(t.valorTravado > 0)) e.push('Informe o valor travado.');
    setErros(e);
    if (e.length) return;
    if (posicao?.equilibrio != null && final < posicao.equilibrio && !confirm('Esta trava fica abaixo do ponto de equilíbrio da compra. Gravar mesmo assim?')) return;
    if (await tentar(() => salvarVenda(banco, u, 'travas', t, base), 'Trava salva.')) {
      if (inicial) setEditada(null);
      else ir(`/travas/${t.id}`, { replace: true });
    }
  }

  return (
    <>
      <Titulo voltar={['/travas', 'Travas']} titulo={inicial ? `${nomeFerramenta(t.ferramenta)} ${t.contraparte}` : 'Nova trava'}
        sub={inicial && <>{situacaoTrava(t)}{posicao && <> · <Link to={`/compras/${encodeURIComponent(posicao.id)}`}>compra {posicao.pedido ?? posicao.fornecedor}</Link>{posicao.apartes && `, ${nomeAparte(posicao)}`}</>}{anterior && <> · <Link to={`/travas/${anterior.id}`}>rolada de {mesBR(anterior.mesVencimento)}</Link></>}{seguintes.map((s) => <span key={s.id}> · <Link to={`/travas/${s.id}`}>rolada para {mesBR(s.mesVencimento)}</Link></span>)}</>} />
      <section className="painel">
        <Numeros itens={[
          ['Quantidade', `${num(t.contratos * ARROBAS_POR_CONTRATO, 0)} @`, `${num(t.contratos, 0)} contratos`],
          ['Em aberto', num(contratosAbertos(t), 0), 'contratos'],
          ['Valor final', `${brl(final)}/@`, 'com base, bônus e opção'],
          ['Valor fixado', brl(final * t.contratos * ARROBAS_POR_CONTRATO)],
          ['Resultado', t.liquidacoes.length ? brl(resultadoTrava(t)) : '—', t.ferramenta === 'termo' ? 'termo é entrega física' : 'só dos liquidados'],
        ]} />
        {lotes.map((l) => { const c = contaLote(l); const s = t.mesVencimento && conferirMes(t.mesVencimento, c.dataEmbarque); return s && s !== 'casada' ? <p key={l.id} className={'avaliacao ' + (s === 'rolar' ? 'ruim' : 'atencao')}><b>{s === 'rolar' ? '▲' : '●'} {l.nome}</b> embarca em {dataBR(c.dataEmbarque)}. {s === 'rolar' ? 'A trava vence antes: precisa rolar.' : 'A trava vence depois do embarque.'}</p> : null; })}
        {posicao && t.valorTravado > 0 && <Avaliacao p={posicao} preco={final} />}
      </section>
      <section className="painel">
        <h2>Negociação</h2>
        {irmaos.length > 1 && <><p className="sub">Escolha o aparte desta trava. Cada um tem o seu mês e a sua ferramenta.</p>
          <div className="segmentado" role="radiogroup" aria-label="Aparte">{irmaos.map((x) => { const c = contaPosicao(x, d.travas); return <button key={x.id} type="button" role="radio" aria-checked={x.id === t.posicaoId} className={x.id === t.posicaoId ? 'ativo' : ''} onClick={() => setEditada({ ...nova(d, x.id), id: t.id, data: t.data, contraparte: t.contraparte })}>Aparte {x.aparte} · {mesCurto(c.mesTrava)}{c.pendentes < 0 ? ` · faltam ${num(-c.pendentes, 0)}` : ' · completa'}</button>; })}</div></>}
        <p className="sub">{nomeFerramenta(t.ferramenta)}: {PONTOS[t.ferramenta]}</p>
        {planejado != null && <div className="planejado">
          <div><b>Planejado na calculadora: {brl(planejado)}/@</b><span>Preço de venda usado para calcular a compra. O gestor decide se continua com ele.</span></div>
          <div className="segmentado">
            <button type="button" className={t.valorTravado === planejado ? 'ativo' : ''} onClick={() => m({ valorTravado: planejado })}>Continuar com este valor</button>
            <button type="button" className={t.valorTravado !== planejado ? 'ativo' : ''} onClick={() => { if (t.valorTravado === planejado) m({ valorTravado: 0 }); setTimeout(() => document.querySelector<HTMLInputElement>('[aria-label="Valor travado (R$/@)"]')?.focus()); }}>Usar outro valor</button>
          </div>
        </div>}
        <div className="grade-campos">
          <Escolha r="Ferramenta" v={t.ferramenta} m={(v) => m({ ferramenta: v as Ferramenta })} op={FERRAMENTAS} />
          <Texto r="Contraparte" v={t.contraparte} m={(v) => m({ contraparte: v ?? '' })} lista={[...new Set(d.travas.map((x) => x.contraparte))].sort()} />
          <Texto r="Data da negociação" tipo="date" v={t.data} m={(v) => m({ data: v ?? '' })} />
          <Texto r="Mês de vencimento" tipo="month" v={t.mesVencimento} m={(v) => m({ mesVencimento: v ?? '' })} />
          <Numero r="Contratos (330 @ cada)" inteiro v={t.contratos} m={(v) => m({ contratos: v ?? 0 })} />
          <Numero r="Valor travado (R$/@)" v={t.valorTravado || undefined} m={(v) => m({ valorTravado: v ?? 0 })} />
          <Numero r="Base (%)" pct v={t.base} m={(v) => m({ base: v })} />
          <Numero r="Bonificação Angus (%)" pct v={t.angus} m={(v) => m({ angus: v })} />
          <Numero r="Outras bonificações (R$/@)" v={t.bonificacoes} m={(v) => m({ bonificacoes: v })} dica="EU, Hilton, couro e outras" />
          <Numero r="Custo da opção (R$/@)" v={t.custoOpcao} m={(v) => m({ custoOpcao: v })} />
          {(t.ferramenta === 'acumulador' || t.ferramenta === 'knockin' || t.descricao) && <Texto largo r="Nível, gatilho ou barreira" v={t.descricao} m={(v) => m({ descricao: v })} />}
          {t.ferramenta === 'knockin' && <label className="check"><input type="checkbox" checked={!!t.tocouBarreira} onChange={(e) => m({ tocouBarreira: e.target.checked })} />O mercado tocou a barreira</label>}
        </div>
        <h3>Vínculos</h3>
        <div className="grade-campos">
          <Escolha r="Compra" v={t.posicaoId} vazio="Sem compra ligada" m={(v) => { const p = d.posicoes.find((x) => x.id === v); m({ posicaoId: v || undefined, ...(p && { pedido: p.pedido, fazenda: p.fazenda, lote: t.lote ?? p.lote, valorTravado: t.valorTravado || p.nivel || p.precoPrevisto || 0 }) }); }}
            op={abertas.map((p) => ({ id: p.id, nome: [p.pedido ?? 'sem pedido', p.fornecedor, nomeAparte(p), p.apartes && mesCurto(contaPosicao(p, []).mesTrava), p.lote].filter(Boolean).join(' · ') }))} />
          <Texto r="Lote finalidade" v={t.lote} m={(v) => m({ lote: v })} lista={nomesParaLote(d)} />
          <Numero r="Cabeças contratadas" inteiro v={t.cabecas} m={(v) => m({ cabecas: v })} />
          <Texto r="Número do contrato" v={t.numeroContrato} m={(v) => m({ numeroContrato: v })} />
          <label className="check"><input type="checkbox" checked={!!t.assinado} onChange={(e) => m({ assinado: e.target.checked })} />Contrato assinado</label>
          {t.ferramenta === 'termo' && inicial && <><Numero r="@ entregues" v={t.arrobasEntregues} m={(v) => m({ arrobasEntregues: v })} dica={t.arrobasEntregues != null ? `Diferença: ${num(t.arrobasEntregues - t.contratos * ARROBAS_POR_CONTRATO, 0)} @` : undefined} /><Numero r="Cabeças entregues" inteiro v={t.cabecasEntregues} m={(v) => m({ cabecasEntregues: v })} /></>}
          <Texto largo r="Observação" v={t.observacao} m={(v) => m({ observacao: v })} />
        </div>
        <Erros e={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" disabled={!editada} onClick={() => void salvar()}>Salvar trava</button>
          {editada && inicial && <button type="button" className="btn-sec" onClick={() => { setEditada(null); setErros([]); }}>Desfazer</button>}
          {inicial && !editada && <button type="button" className="btn-sec perigo" disabled={!!seguintes.length} onClick={() => { if (confirm('Excluir esta trava?')) void tentar(() => excluirVenda(banco, u, 'travas', t.id), '').then((ok) => ok && ir('/travas')); }}>Excluir trava</button>}
        </div>
      </section>
      {inicial && !editada && <Encerrar d={d} t={t} tentar={tentar} />}
    </>
  );
}

function Encerrar({ d, t, tentar }: { d: DadosVenda; t: Trava; tentar: (f: () => Promise<unknown>, ok: string) => Promise<boolean> }) {
  const u = useUsuario();
  const ir = useNavigate();
  const abertos = contratosAbertos(t);
  const inicio = () => ({ data: d.hoje, contratos: abertos as number | undefined, preco: undefined as number | undefined, mes: '', valor: undefined as number | undefined, ferramenta: t.ferramenta, contraparte: t.contraparte });
  const [acao, setAcao] = useState<Liquidacao['tipo']>('liquidacao');
  const [l, setL] = useState(inicio);
  const previa = l.contratos && l.preco ? resultadoTrava({ ...t, liquidacoes: [{ id: '', data: l.data, contratos: l.contratos, preco: l.preco, tipo: acao }] }) : null;
  async function gravar() {
    if (acao === 'rolagem') {
      let novoIdTrava = '';
      const ok = await tentar(async () => { novoIdTrava = await rolarTrava(banco, u, t.id, { data: l.data, contratos: l.contratos ?? 0, precoSaida: l.preco, nova: { mesVencimento: l.mes, valorTravado: l.valor ?? 0, ferramenta: l.ferramenta, contraparte: l.contraparte } }); }, 'Trava rolada.');
      if (ok) ir(`/travas/${novoIdTrava}`);
    } else if (await tentar(() => liquidarTrava(banco, u, t.id, { data: l.data, contratos: l.contratos ?? 0, preco: l.preco, tipo: acao }), 'Encerramento gravado.')) setL({ ...inicio(), contratos: undefined });
  }
  return (
    <section className="painel">
      <h2>Liquidação e rolagem</h2>
      {!!t.liquidacoes.length && <ul className="lista-ligada">{t.liquidacoes.map((x) => <li key={x.id}><span>{dataBR(x.data)} · {x.tipo === 'rolagem' ? 'Rolagem' : x.tipo === 'caducou' ? 'Caducou' : 'Liquidação'} de {num(x.contratos, 0)} contratos{x.preco ? ` a ${brl(x.preco)}` : ''}</span><b className={resultadoTrava({ ...t, liquidacoes: [x] }) < 0 ? 'negativo' : ''}>{brl(resultadoTrava({ ...t, liquidacoes: [x] }))}</b><button type="button" className="link" onClick={() => { if (confirm('Desfazer este lançamento?')) void tentar(() => desfazerLiquidacao(banco, u, t.id, x.id), 'Lançamento desfeito.'); }}>Desfazer</button></li>)}</ul>}
      {abertos > 0 ? <>
        <div className="segmentado">{([['liquidacao', 'Liquidar'], ['rolagem', 'Rolar'], ['caducou', 'Caducou']] as const).map(([k, r]) => <button type="button" key={k} className={acao === k ? 'ativo' : ''} onClick={() => setAcao(k)}>{r}</button>)}</div>
        <div className="grade-campos">
          <Texto r="Data do encerramento" tipo="date" v={l.data} m={(v) => setL({ ...l, data: v ?? '' })} />
          <Numero r="Contratos encerrados" inteiro v={l.contratos} m={(v) => setL({ ...l, contratos: v })} dica={`${abertos} em aberto. Pode ser parcial.`} />
          {acao !== 'caducou' && <Numero r="Preço de liquidação (R$/@)" v={l.preco} m={(v) => setL({ ...l, preco: v })} />}
          {acao === 'rolagem' && <>
            <Texto r="Novo vencimento" tipo="month" v={l.mes} m={(v) => setL({ ...l, mes: v ?? '' })} />
            <Numero r="Novo valor travado (R$/@)" v={l.valor} m={(v) => setL({ ...l, valor: v })} />
            <Escolha r="Nova ferramenta" v={l.ferramenta} m={(v) => setL({ ...l, ferramenta: v as Ferramenta })} op={FERRAMENTAS} />
            <Texto r="Nova contraparte" v={l.contraparte} m={(v) => setL({ ...l, contraparte: v ?? '' })} />
          </>}
        </div>
        {previa != null && t.ferramenta !== 'termo' && <p className={'avaliacao ' + (previa < 0 ? 'atencao' : 'bom')}><b>{brl(previa)}</b> {previa < 0 ? 'a pagar. O mercado subiu; a venda física sai por preço maior. Leia os dois juntos.' : 'a receber.'}</p>}
        <button type="button" className="btn" onClick={() => void gravar()}>{acao === 'rolagem' ? 'Rolar trava' : 'Gravar encerramento'}</button>
      </> : <p className="sub">Todos os contratos já foram encerrados.</p>}
    </section>
  );
}
