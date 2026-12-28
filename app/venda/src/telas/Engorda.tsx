import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { salvarVenda } from '../../../src/dados/venda';
import { diaSemana } from '../../../src/dominio/venda/dia-embarque';
import { comNovaEntrada, engordaPorMes, entradasNaEngorda, type Entrada } from '../../../src/dominio/venda/entrada-engorda';
import { posicoesSemLote, type Lote } from '../../../src/dominio/venda/plataforma';
import { dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { mesCurto, nomeFazenda, type DadosVenda } from '../dados';
import { fDia, fFazenda, fMes, useFiltros, type Filtro } from '../filtros';
import { Duplo } from '../ui';

const FILTROS: Filtro<Entrada>[] = [
  fMes('Mês da entrada', (e) => e.data), fDia('Dia da entrada', (e) => e.data), fFazenda((e) => e.l.fazenda),
  { id: 'peso', r: 'Peso na entrada', de: (e) => [e.pesoEstimadoKg == null ? undefined : e.abaixo ? 'abaixo' : 'ok'], nome: (v) => (v === 'ok' ? 'No peso' : 'Abaixo do planejado'), sem: 'Sem pesagem' },
  { id: 'lote', r: 'Lote', de: (e) => [e.l.nome] },
];
const rota = (e: Entrada) => (e.posicao ? `/lotes/novo?posicao=${encodeURIComponent(e.posicao.id)}` : `/lotes/${e.l.id}`);
const cab = (es: Entrada[]) => es.reduce((s, e) => s + e.c.cabecasVenda, 0);

/** Data programada, gravada ao sair do campo: digitando o ano, a data ainda está pela metade. */
function DataEntrada({ e }: { e: Entrada }) {
  const u = useUsuario();
  const [v, setV] = useState(e.data);
  const [erro, setErro] = useState('');
  useEffect(() => { setV(e.data); setErro(''); }, [e.data]);
  if (e.posicao) return <Duplo a={dataBR(e.data)} b="compra sem lote" />;
  async function gravar() {
    if (v === e.data) { setErro(''); return; }
    try { const novo: Lote = comNovaEntrada(e.l, v); await salvarVenda(banco, u, 'lotes', novo, e.l); setErro(''); } catch (x) { setErro(errosDe(x).join(' ')); }
  }
  return <span onClick={(x) => x.stopPropagation()}>
    <input type="date" className="na-lista" aria-label={`Entrada do lote ${e.l.nome} na engorda`} value={v} onChange={(x) => setV(x.target.value)} onBlur={() => void gravar()} onKeyDown={(x) => { x.stopPropagation(); if (x.key === 'Enter') x.currentTarget.blur(); if (x.key === 'Escape') setV(e.data); }} />
    {erro ? <small className="negativo">{erro}</small> : e.situacao === 'confirmar' && <small className="dia-ruim">▲ falta confirmar</small>}
  </span>;
}

const COLUNAS: Coluna<Entrada>[] = [
  { id: 'nome', titulo: 'Lote', texto: (e) => e.l.nome, celula: (e) => <Duplo forte a={e.l.nome} b={`${e.l.sexo} ${e.l.raca}`} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: (e) => nomeFazenda(e.l.fazenda), visivel: false },
  { id: 'cab', titulo: 'Cabeças', numero: true, texto: (e) => num(e.c.cabecasVenda, 0) },
  { id: 'local', titulo: 'Onde está', texto: (e) => e.l.recria?.pasto ?? e.l.baia ?? '—' },
  { id: 'entrada', titulo: 'Entrada na engorda', texto: (e) => e.data, celula: (e) => <DataEntrada e={e} /> },
  { id: 'plano', titulo: 'Peso planejado kg', numero: true, texto: (e) => num(e.pesoPlanoKg, 0) },
  { id: 'estimado', titulo: 'Peso estimado kg', numero: true, texto: (e) => (e.pesoEstimadoKg == null ? '—' : num(e.pesoEstimadoKg, 0)), celula: (e) => (e.pesoEstimadoKg == null ? '—' : <span className="duplo" title={`Última pesagem: ${num(e.l.multbovinos?.ultimoPesoKg, 0)} kg em ${dataBR(e.l.multbovinos?.dataUltimoPeso)}, ganhando ${num(e.gmdUsado, 3)} kg por dia`}><span>{num(e.pesoEstimadoKg, 0)}</span>{e.abaixo && <small className="dia-ruim">▲ faltam {num(e.pesoPlanoKg - e.pesoEstimadoKg, 0)}</small>}</span>) },
  { id: 'chega', titulo: 'Chega ao peso em', texto: (e) => (e.chegaAoPesoEm ? dataBR(e.chegaAoPesoEm) : '—') },
  { id: 'embarque', titulo: 'Embarque', texto: (e) => dataBR(e.c.dataEmbarque) },
  { id: 'ultimo', titulo: 'Última pesagem', texto: (e) => (e.l.multbovinos?.ultimoPesoKg ? `${num(e.l.multbovinos.ultimoPesoKg, 0)} kg em ${dataBR(e.l.multbovinos.dataUltimoPeso)}` : '—'), visivel: false },
  { id: 'gmd', titulo: 'Ganho kg/dia', numero: true, texto: (e) => num(e.gmdUsado, 3), visivel: false },
];

/** Programação da entrada na engorda: a mesma lista em calendário ou em tabela. */
export function EntradaEngorda({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const [lista, setLista] = useState(false);
  const todas = useMemo(() => entradasNaEngorda(d.lotes, posicoesSemLote(d.posicoes, d.lotes), d.hoje), [d]);
  const { filtradas, barra, aceita } = useFiltros('engorda', todas, FILTROS);
  const daFazenda = (f: string) => aceita('fazenda', f);
  const mes = engordaPorMes(d.lotes.filter((l) => daFazenda(l.fazenda)), todas.filter((e) => daFazenda(e.l.fazenda)), d.hoje);
  const meses = [...new Set(filtradas.map((e) => e.data.slice(0, 7)))];
  const abaixo = filtradas.filter((e) => e.abaixo).length;
  const confirmar = filtradas.filter((e) => e.situacao === 'confirmar').length;
  return <>
    {barra}
    <section className="painel" data-campo="engorda-meses">
      <h2>Animais na engorda</h2>
      <p className="sub">{num(mes.hoje, 0)} cabeças hoje. O que está atrasado conta no mês atual.</p>
      <div className="rolagem-tabela"><table className="engorda-meses">
        <thead><tr><th scope="col">Mês</th>{mes.meses.map((m) => <th scope="col" key={m.mes}>{mesCurto(m.mes)}</th>)}</tr></thead>
        <tbody>
          {([['Entram', 'entram'], ['Embarcam', 'embarcam'], ['No fim do mês', 'noFim']] as const).map(([r, k]) => <tr key={k} className={k === 'noFim' ? 'total' : ''}><th scope="row">{r}</th>{mes.meses.map((m) => <td key={m.mes}>{m[k] ? num(m[k], 0) : k === 'noFim' ? '0' : '—'}</td>)}</tr>)}
        </tbody>
      </table></div>
    </section>
    <section className="painel" data-campo="engorda-entradas">
      <div className="topo-aparte">
        <div><h2>Entrada na engorda</h2>
          <p className="sub">{filtradas.length} {filtradas.length === 1 ? 'lote' : 'lotes'}, {num(cab(filtradas), 0)} cabeças.{abaixo > 0 && ` ${abaixo} ${abaixo === 1 ? 'chega' : 'chegam'} abaixo do peso planejado.`}{confirmar > 0 && ` ${confirmar} com a data vencida, falta confirmar.`}</p></div>
        <div className="segmentado"><button type="button" className={lista ? '' : 'ativo'} onClick={() => setLista(false)}>Calendário</button><button type="button" className={lista ? 'ativo' : ''} onClick={() => setLista(true)}>Lista e datas</button></div>
      </div>
      {lista ? <>
        <p className="sub">Para reprogramar, mude a data na linha. O peso planejado continua o mesmo e o embarque projetado muda junto.</p>
        <TabelaPaginada titulo="Entradas" linhas={filtradas} colunas={COLUNAS} chave={(e) => e.l.id} aoAbrir={(e) => ir(rota(e))} nomeExportacao="entrada-engorda" buscaPlaceholder="Lote ou local" vazio="Nenhuma entrada com estes filtros." />
      </> : <div className="programacao">{meses.map((m) => { const xs = filtradas.filter((e) => e.data.startsWith(m)); return (
        <section key={m}><h3>{mesCurto(m)} <small>{num(cab(xs), 0)} cab. · {xs.length} {xs.length === 1 ? 'lote' : 'lotes'}</small></h3>
          <ul>{xs.map((e) => <li key={e.l.id} className={e.situacao === 'confirmar' ? 'atrasado' : ''}><Link to={rota(e)}><time>{e.data.slice(8)}<small>{diaSemana(e.data)}</small></time><b>{e.l.nome}</b><span>{num(e.c.cabecasVenda, 0)} {e.l.sexo.toLowerCase()} {e.l.raca}{e.l.recria?.pasto ? ` · ${e.l.recria.pasto}` : ''}</span>
            <em>{num(e.pesoPlanoKg, 0)} kg planejado{e.abaixo && <span className="dia-ruim"> ▲ estimado {num(e.pesoEstimadoKg, 0)} kg</span>}{e.situacao === 'confirmar' && <span className="negativo"> · confirmar entrada</span>}{e.posicao && ' · compra sem lote'}</em></Link></li>)}</ul></section>); })}
        {!meses.length && <p className="sub">Nenhuma entrada com estes filtros.</p>}</div>}
    </section>
  </>;
}
