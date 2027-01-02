import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { criarRevisao, excluirRascunho, salvarRascunho, tornarVigente } from '../../../src/dados/orcamento';
import { useUsuario } from '../../../src/dados/sessao';
import { ehGestor, podeMexer } from '../../../src/dominio/acessos';
import { avisosDoRebanho, CATEGORIAS, FAZENDAS_ORCAMENTO, lerPlanilhaVolume, mesDoAno, orcadoPorMes, previstoPorMes, projetar, realizadoPorMes, totalDoAno, type Categoria, type FazendaOrcamento, type MovimentoMes, type Orcamento as Versao, type RebanhoMes } from '../../../src/dominio/orcamento/rebanho';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { dataBR, num } from '../../../src/ui/formato';
import { mesCurto, type DadosVenda } from '../dados';
import { Erros, Escolha, Numeros, Texto, Titulo } from '../ui';

const NOME: Record<FazendaOrcamento, string> = { Verde: 'Verde', Serrinha: 'Serrinha', JB: 'Jotabasso' };
const SITUACAO = { rascunho: 'rascunho', vigente: 'oficial', substituido: 'substituída' } as const;
const LINHAS: { id: keyof MovimentoMes; nome: string }[] = [
  { id: 'compra', nome: 'Compra' }, { id: 'abate', nome: 'Abate' }, { id: 'morte', nome: 'Morte' }, { id: 'fim', nome: 'Estoque no fim do mês' }, { id: 'diarias', nome: 'Diárias' },
];
const cab = (n: number | undefined) => num(n, 0);
const sinal = (n: number | undefined) => (n == null ? '—' : n > 0 ? '+' + cab(n) : cab(n));
const mesNome = (m: string) => mesCurto(m).split(/[/ ]/)[0];

/** Orçamento do rebanho: orçado, realizado no Multbovinos e previsão do ano. */
export default function Orcamento({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const gestor = ehGestor(u);
  const dados = useLiveQuery(async () => ({ versoes: await banco.orcamentos.toArray(), real: await banco.rebanho.toArray() }), []);
  const [escolhida, setEscolhida] = useState('');
  const [fazenda, setFazenda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  if (!dados) return <p className="carregando">Carregando…</p>;

  const versoes = dados.versoes.sort((a, b) => b.ano - a.ano || b.criadoEm.localeCompare(a.criadoEm));
  const o = versoes.find((x) => x.id === escolhida) ?? versoes.find((x) => x.situacao === 'vigente') ?? versoes[0];
  const tentar = async (f: () => Promise<unknown>) => { setErros([]); try { await f(); } catch (x) { setErros(errosDe(x)); } };
  const nova = (fazendas?: Versao['fazendas']) => tentar(async () => {
    const ano = o?.ano ?? Number(d.hoje.slice(0, 4));
    setEscolhida(await criarRevisao(banco, u, { ano, nome: versoes.length ? `Revisão ${versoes.length}` : `Orçamento ${ano}`, fazendas }));
  });
  const planilha = <label className={'arquivo ' + (o ? 'btn-sec' : 'btn')}>Ler planilha<input type="file" accept=".xlsx" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void tentar(async () => nova(lerPlanilhaVolume(await lerExcel(f)))); }} /></label>;

  if (!o) return (
    <>
      <Titulo titulo="Orçamento" sub="Rebanho orçado e realizado" />
      <section className="painel">
        <h2>Ainda não há orçamento</h2>
        {gestor ? <><p className="sub">Escolha a planilha de volume de animais, salva como Pasta de Trabalho do Excel (.xlsx). A leitura cria um rascunho para você conferir antes de valer.</p>
          <div className="botoes">{planilha}<button type="button" className="btn-sec" onClick={() => void nova()}>Começar em branco</button></div></> : <p>O Gestor ainda não colocou o orçamento.</p>}
        <Erros e={erros} />
      </section>
    </>
  );

  const fazendas = fazenda ? [fazenda as FazendaOrcamento] : FAZENDAS_ORCAMENTO;
  const recorte = { fazendas, categorias: categoria ? [categoria as Categoria] : CATEGORIAS.map((c) => c.id) };
  const real = dados.real.filter((r) => r.mes.startsWith(String(o.ano)));
  return (
    <>
      <Titulo titulo={`Orçamento ${o.ano}`} sub={`${o.nome}, ${SITUACAO[o.situacao]}${o.situacao === 'vigente' ? ` desde ${dataBR(o.vigenteDesde)}` : ''}`}
        acoes={gestor && <>{planilha}<button type="button" className="btn" onClick={() => void nova(o.fazendas)}>Nova revisão</button></>} />
      <Erros e={erros} />
      <div className="barra-filtros">
        <Escolha r="Versão" v={o.id} m={setEscolhida} op={versoes.map((x) => ({ id: x.id, nome: `${x.nome} (${SITUACAO[x.situacao]})` }))} />
        <Escolha r="Fazenda" v={fazenda} m={setFazenda} vazio="Todas" op={FAZENDAS_ORCAMENTO.map((f) => ({ id: f, nome: NOME[f] }))} />
        <Escolha r="Categoria" v={categoria} m={setCategoria} vazio="Todas" op={CATEGORIAS} />
      </div>
      {gestor && o.situacao === 'rascunho' && <Rascunho key={o.id} o={o} fazenda={(fazenda || 'Verde') as FazendaOrcamento} aoTrocar={setFazenda} />}
      <Ano o={o} real={real} hoje={d.hoje} recorte={recorte} />
      <Avisos o={o} real={real} hoje={d.hoje} />
      {!real.length && <p className="info">O realizado de {o.ano} ainda não chegou do Multbovinos.{podeMexer(u, 'lotes') && podeMexer(u, 'travas') && <> <Link to="/importar">Importar dados</Link></>}</p>}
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
        <span>{a.tipo === 'falta' ? `o abate orçado passa do rebanho: faltam ${cab(a.cabecas)} cabeças em ${mesCurto(a.mes!)}` : `há ${cab(a.cabecas)} cabeças na fazenda e nenhum abate orçado no ano`}</span></li>)}</ul>
    </section>
  );
}

function Rascunho({ o, fazenda, aoTrocar }: { o: Versao; fazenda: FazendaOrcamento; aoTrocar: (f: string) => void }) {
  const u = useUsuario();
  const [v, setV] = useState(o);
  const [erros, setErros] = useState<string[]>([]);
  const [salvo, setSalvo] = useState(false);
  const f = v.fazendas[fazenda];
  const fim = projetar(f);
  const mudar = (x: Partial<typeof f>) => { setSalvo(false); setV({ ...v, fazendas: { ...v.fazendas, [fazenda]: { ...f, ...x } } }); };
  const mes = (c: Categoria, k: 'compra' | 'abate', i: number, n = 0) => mudar({ [c]: { ...f[c], [k]: f[c][k].map((a, j) => (j === i ? n : a)) } });
  const fazer = async (g: () => Promise<unknown>) => { setErros([]); setSalvo(false); try { await g(); setSalvo(true); } catch (x) { setErros(errosDe(x)); } };
  return (
    <section className="painel">
      <h2>Editar o rascunho</h2>
      <p className="sub">Depois de virar oficial, a versão fica guardada e não muda mais. A próxima mudança é feita em uma nova revisão.</p>
      <div className="linha-pedido">
        <Texto r="Nome da versão" v={v.nome} m={(x) => { setSalvo(false); setV({ ...v, nome: x ?? '' }); }} />
        <Escolha r="Fazenda em edição" v={fazenda} m={aoTrocar} op={FAZENDAS_ORCAMENTO.map((x) => ({ id: x, nome: NOME[x] }))} />
        <label>Mortalidade por mês (%)<CampoNumero rotulo="Mortalidade por mês (%)" valor={f.mortalidade} escala={100} aoMudar={(n) => mudar({ mortalidade: n ?? 0 })} /></label>
      </div>
      <div className="tabela-rolagem"><table className="tabela-orcamento editar">
        <thead><tr><th>Cabeças</th><th className="n">Em 1º jan</th>{fim.map((_, i) => <th key={i} className="n">{mesNome(mesDoAno(o.ano, i))}</th>)}</tr></thead>
        {CATEGORIAS.map((c) => <tbody key={c.id}>
          <tr className="grupo"><th colSpan={14}>{c.nome}</th></tr>
          {(['compra', 'abate'] as const).map((k) => <tr key={k}><th>{k === 'compra' ? 'Compra' : 'Abate'}</th>
            <td />
            {f[c.id][k].map((n, i) => <td key={i}><CampoNumero inteiro rotulo={`${c.nome}: ${k} em ${mesNome(mesDoAno(o.ano, i))}`} valor={n} aoMudar={(x) => mes(c.id, k, i, x)} /></td>)}</tr>)}
          <tr className="previsao"><th>Estoque</th><td><CampoNumero inteiro rotulo={`${c.nome}: estoque em 1º de janeiro`} valor={f[c.id].inicial} aoMudar={(n) => mudar({ [c.id]: { ...f[c.id], inicial: n ?? 0 } })} /></td>{fim.map((m, i) => <td key={i} className={'n' + (m[c.id].fim < 0 ? ' negativo' : '')}>{cab(m[c.id].fim)}</td>)}</tr>
        </tbody>)}
      </table></div>
      <Erros e={erros} />
      {salvo && <p className="ok" role="status">Rascunho salvo.</p>}
      <div className="botoes">
        <button type="button" className="btn-sec" onClick={() => void fazer(() => salvarRascunho(banco, u, v))}>Salvar rascunho</button>
        <button type="button" className="btn" onClick={() => confirm(`Tornar "${v.nome}" o orçamento oficial de ${o.ano}? Ele não poderá mais ser mudado.`) && void fazer(() => tornarVigente(banco, u, v))}>Tornar oficial</button>
        <button type="button" className="link" onClick={() => confirm('Excluir este rascunho?') && void fazer(() => excluirRascunho(banco, u, o.id))}>Excluir rascunho</button>
      </div>
    </section>
  );
}
