import { useState } from 'react';
import { avisosDoRebanho, CATEGORIAS, FAZENDAS_ORCAMENTO, mesDoAno, orcadoPorMes, previstoPorMes, projetar, realizadoPorMes, totalDoAno, type Categoria, type FazendaOrcamento, type MovimentoMes, type Orcamento as Versao, type RebanhoMes } from '../../../src/dominio/orcamento/rebanho';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { dataBR, num } from '../../../src/ui/formato';
import { Escolha, Numeros, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, MESES, NOME, useOrcamento } from '../estado';

const LINHAS: { id: keyof MovimentoMes; nome: string }[] = [
  { id: 'compra', nome: 'Compra' }, { id: 'abate', nome: 'Abate' }, { id: 'morte', nome: 'Morte' }, { id: 'fim', nome: 'Estoque no fim do mês' }, { id: 'diarias', nome: 'Diárias' },
];
const cab = (n: number | undefined) => num(n, 0);
const sinal = (n: number | undefined) => (n == null ? '—' : n > 0 ? '+' + cab(n) : cab(n));
const mesNome = (m: string) => MESES[Number(m.slice(5, 7)) - 1];

/** Rebanho orçado, realizado no Multbovinos e previsão do ano. */
export default function Rebanho() {
  const { o, real, hoje, edita } = useOrcamento();
  const [fazenda, setFazenda] = useState('');
  const [categoria, setCategoria] = useState('');
  const recorte = { fazendas: fazenda ? [fazenda as FazendaOrcamento] : FAZENDAS_ORCAMENTO, categorias: categoria ? [categoria as Categoria] : CATEGORIAS.map((c) => c.id) };
  return (
    <>
      <Titulo titulo="Rebanho" sub="Compra, abate, morte e estoque: orçado, realizado e previsão" />
      <div className="barra-filtros">
        <Escolha r="Fazenda" v={fazenda} m={setFazenda} vazio="Todas" op={FAZENDAS} />
        <Escolha r="Categoria" v={categoria} m={setCategoria} vazio="Todas" op={CATEGORIAS} />
      </div>
      {edita && <Rascunho fazenda={(fazenda || 'Verde') as FazendaOrcamento} aoTrocar={setFazenda} />}
      <Ano o={o} real={real} hoje={hoje} recorte={recorte} />
      <Avisos o={o} real={real} hoje={hoje} />
      {!real.length && <p className="info">O realizado de {o.ano} ainda não chegou do Multbovinos.</p>}
    </>
  );
}

function Ano({ o, real, hoje, recorte }: { o: Versao; real: RebanhoMes[]; hoje: string; recorte: Parameters<typeof orcadoPorMes>[1] }) {
  const atual = hoje.slice(0, 7);
  const meses = Array.from({ length: 12 }, (_, i) => mesDoAno(o.ano, i));
  const orc = orcadoPorMes(o, recorte), rea = realizadoPorMes(real, o.ano, recorte), pre = previstoPorMes(o, real, hoje, recorte);
  const tOrc = totalDoAno(orc)!, tRea = totalDoAno(rea), tPre = totalDoAno(pre)!;
  const fechado = (i: number) => meses[i] < atual && !!rea[i];
  const ultimoFechado = meses.reduce((u, _, i) => (fechado(i) ? i : u), -1);
  /** a diferença só compara mês fechado: no mês em andamento o realizado ainda está incompleto */
  const dif = (i: number, k: keyof MovimentoMes) => (fechado(i) ? rea[i]![k] - orc[i][k] : undefined);
  const difAno = (k: keyof MovimentoMes) => (ultimoFechado < 0 ? undefined : k === 'fim' ? dif(ultimoFechado, k) : meses.reduce((s, _, i) => s + (dif(i, k) ?? 0), 0));
  const ate = real.reduce((m, r) => (r.ate > m ? r.ate : m), '');
  const compara = (k: 'inicial' | 'compra' | 'abate' | 'fim', r: string): [string, string, string] => [r, cab(tPre[k]), `orçado ${cab(tOrc[k])}`];
  return (
    <section className="painel">
      <h2>Rebanho mês a mês</h2>
      <p className="sub">{ate ? `Realizado do Multbovinos até ${dataBR(ate)}. ` : ''}A previsão usa o realizado nos meses fechados e o orçado nos próximos, a partir do rebanho que existe.</p>
      <Numeros itens={[compara('inicial', 'Estoque em 1º de janeiro'), compara('compra', 'Compra prevista no ano'), compara('abate', 'Abate previsto no ano'), compara('fim', 'Estoque previsto em dezembro')]} />
      <div className="tabela-rolagem"><table className="tabela-orcamento">
        <thead><tr><th>Cabeças</th>{meses.map((m) => <th key={m} className={'n' + (m === atual ? ' agora' : '')}>{mesNome(m)}</th>)}<th className="n">Ano</th></tr></thead>
        {LINHAS.map(({ id, nome }) => <tbody key={id}>
          <tr className="grupo"><th colSpan={14}>{nome}</th></tr>
          <tr><th>Orçado</th>{orc.map((m, i) => <td key={i} className="n">{cab(m[id])}</td>)}<td className="n">{cab(tOrc[id])}</td></tr>
          <tr><th>Realizado</th>{rea.map((m, i) => <td key={i} className="n">{m ? cab(m[id]) : '—'}</td>)}<td className="n">{cab(tRea?.[id])}</td></tr>
          <tr><th>Diferença</th>{meses.map((m, i) => <td key={m} className="n">{sinal(dif(i, id))}</td>)}<td className="n">{sinal(difAno(id))}</td></tr>
          <tr className="previsao"><th>Previsão</th>{pre.map((m, i) => <td key={i} className={'n' + (m[id] < 0 ? ' negativo' : '')}>{cab(m[id])}</td>)}<td className="n">{cab(tPre[id])}</td></tr>
        </tbody>)}
      </table></div>
      <p className="nota">Macho angus do Multbovinos conta em “Fêmea ou angus castrado”. A diária orçada usa 30 dias por mês, como na planilha; a realizada conta os dias de cada animal na fazenda. A diferença aparece quando o mês fecha.</p>
    </section>
  );
}

function Avisos({ o, real, hoje }: { o: Versao; real: RebanhoMes[]; hoje: string }) {
  const avisos = avisosDoRebanho(o, real, hoje);
  if (!avisos.length) return null;
  const cat = (c: Categoria) => CATEGORIAS.find((x) => x.id === c)!.nome.toLowerCase();
  return (
    <section className="painel">
      <h2>Orçado que não fecha com o rebanho</h2>
      <ul className="lista-ligada">{avisos.map((a) => <li key={a.fazenda + a.categoria}><b>{NOME[a.fazenda]}, {cat(a.categoria)}</b>
        <span>{a.tipo === 'falta' ? `o abate orçado passa do rebanho: faltam ${cab(a.cabecas)} cabeças em ${mesNome(a.mes!)}` : `há ${cab(a.cabecas)} cabeças na fazenda e nenhum abate orçado no ano`}</span></li>)}</ul>
    </section>
  );
}

function Rascunho({ fazenda, aoTrocar }: { fazenda: FazendaOrcamento; aoTrocar: (f: string) => void }) {
  const { o, mudar } = useOrcamento();
  const f = o.fazendas[fazenda];
  const fim = projetar(f);
  const mudarF = (x: Partial<typeof f>) => mudar({ fazendas: { ...o.fazendas, [fazenda]: { ...f, ...x } } });
  const mes = (c: Categoria, k: 'compra' | 'abate', i: number, n = 0) => mudarF({ [c]: { ...f[c], [k]: f[c][k].map((a, j) => (j === i ? n : a)) } });
  return (
    <section className="painel">
      <h2>Lançar compra e abate</h2>
      <p className="sub">Depois de virar oficial, a versão fica guardada e não muda mais. A próxima mudança é feita em uma nova revisão.</p>
      <div className="linha-pedido">
        <Escolha r="Fazenda em edição" v={fazenda} m={aoTrocar} op={FAZENDAS} />
        <label>Mortalidade por mês (%)<CampoNumero rotulo="Mortalidade por mês (%)" valor={f.mortalidade} escala={100} aoMudar={(n) => mudarF({ mortalidade: n ?? 0 })} /></label>
      </div>
      <div className="tabela-rolagem"><table className="tabela-orcamento editar">
        <thead><tr><th>Cabeças</th><th className="n">Em 1º jan</th>{fim.map((_, i) => <th key={i} className="n">{mesNome(mesDoAno(o.ano, i))}</th>)}</tr></thead>
        {CATEGORIAS.map((c) => <tbody key={c.id}>
          <tr className="grupo"><th colSpan={14}>{c.nome}</th></tr>
          {(['compra', 'abate'] as const).map((k) => <tr key={k}><th>{k === 'compra' ? 'Compra' : 'Abate'}</th>
            <td />
            {f[c.id][k].map((n, i) => <td key={i}><CampoNumero inteiro rotulo={`${c.nome}: ${k} em ${mesNome(mesDoAno(o.ano, i))}`} valor={n} aoMudar={(x) => mes(c.id, k, i, x)} /></td>)}</tr>)}
          <tr className="previsao"><th>Estoque</th><td><CampoNumero inteiro rotulo={`${c.nome}: estoque em 1º de janeiro`} valor={f[c.id].inicial} aoMudar={(n) => mudarF({ [c.id]: { ...f[c.id], inicial: n ?? 0 } })} /></td>{fim.map((m, i) => <td key={i} className={'n' + (m[c.id].fim < 0 ? ' negativo' : '')}>{cab(m[c.id].fim)}</td>)}</tr>
        </tbody>)}
      </table></div>
    </section>
  );
}
