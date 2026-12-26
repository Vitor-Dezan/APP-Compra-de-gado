import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { banco } from './dados/banco-local';
import { baixarDadosDaEmpresa, premissasProntas } from './dados/empresa';
import { iniciarSincronizacao, sincronizarAgora, useSituacaoNuvem } from './dados/nuvem-sync';
import { semear } from './dados/semente';
import { conferirAcesso, MODO_TESTE, podeFazer, podeGerirUsuarios, ROTULO_PERFIL, sair, trocarPerfil, useUsuario } from './dados/sessao';
import type { Perfil } from './dominio/compra/tipos';
import Calculadora from './telas/Calculadora';
import ListaNegociacoes from './telas/ListaNegociacoes';
import ListaOportunidades from './telas/ListaOportunidades';
import ListaGTAs, { ListaDesembarque } from './telas/ListaGTAs';
import TelaCadastros from './telas/TelaCadastros';
import TelaDesembarque from './telas/TelaDesembarque';
import TelaFechamento from './telas/TelaFechamento';
import TelaGTA from './telas/TelaGTA';
import { TelaLogin, TelaMinhaSenha, TelaTrocarSenha } from './telas/TelaLogin';
import TelaNegociacao from './telas/TelaNegociacao';
import TelaOportunidade from './telas/TelaOportunidade';
import TelaPesagem from './telas/TelaPesagem';
import TelaUsuarios from './telas/TelaUsuarios';
import { Bloco } from './ui/Bloco';
import { dataBR, num } from './ui/formato';

/** Plataforma de venda: site separado, mesma base e mesmo login (em teste, no mesmo servidor). */
const URL_VENDA = (import.meta.env.VITE_URL_VENDA as string | undefined) || (MODO_TESTE ? '/venda/' : '');

function Inicio() {
  const u = useUsuario();
  const n = useLiveQuery(async () => {
    const ops = await banco.oportunidades.toArray();
    const recebidas = new Set((await banco.desembarques.toArray()).map((d) => d.gtaId));
    const gtas = await banco.gtas.toArray();
    const comNegociacao = new Set((await banco.negociacoes.toArray()).map((x) => x.oportunidadeId));
    return {
      abertas: ops.filter((o) => o.compraNegociada == null).length,
      pesar: ops.filter((o) => o.status === 'oportunidade_aberta' || o.status === 'em_pesagem').length,
      negociacoes: ops.filter((o) => comNegociacao.has(o.id) && o.status !== 'compra_finalizada').length,
      gtas: gtas.length,
      receber: gtas.filter((g) => !recebidas.has(g.id)).length,
    };
  }, []);
  const v = (x?: number) => (x === undefined ? '' : num(x, 0));
  return (
    <>
      <div className="titulo-tela"><div><h1>Página inicial</h1><p>Posição de {dataBR(new Date().toISOString())}</p></div></div>
      <div>
        <h2 className="grupo">Compra de gado</h2>
        <div className="blocos">
          <Bloco para="/oportunidades" icone="balanca" titulo="Mapa de pesagem" sub="A pesar ou pesando" valor={v(n?.pesar)} pe="Funciona sem internet" />
          <Bloco para="/oportunidades" icone="cart" titulo="Oportunidades" sub="Ainda sem decisão" valor={v(n?.abertas)} />
          <Bloco para="/negociacoes" icone="acordo" titulo="Negociações" sub="Ainda não finalizadas" valor={v(n?.negociacoes)} />
          <Bloco para="/gtas" icone="documento" titulo="GTAs" sub="Lançadas" valor={v(n?.gtas)} />
        </div>
      </div>
      <div>
        <h2 className="grupo">Chegada na fazenda</h2>
        <div className="blocos">
          <Bloco para="/desembarque" icone="shipping-status" titulo="Desembarque" sub="GTAs a receber" valor={v(n?.receber)} pe="Chegou tudo certo? Teve sinistro?" />
        </div>
      </div>
      <div>
        <h2 className="grupo">Preço e cadastros</h2>
        <div className="blocos">
          <Bloco para="/calculadora" icone="calculadora" titulo="Calculadora" sub="Valor máximo por @" />
          <Bloco para="/cadastros" icone="cadastros" titulo="Cadastros" sub="Parceiros, pagamentos e baias" />
          {(MODO_TESTE || podeGerirUsuarios(u)) && <Bloco para="/usuarios" icone="usuarios" titulo="Usuários" sub="Acessos, cargos e senhas" />}
          {!MODO_TESTE && <Bloco para="/minha-senha" icone="locked" titulo="Minha senha" sub="Trocar a minha senha" />}
        </div>
      </div>
      <div>
        <h2 className="grupo">Sistemas</h2>
        <div className="blocos">
          {URL_VENDA && podeFazer(u, 'financeiro') && <Bloco site={URL_VENDA} icone="money-bills" titulo="Venda de Gado" sub="Travas, lotes e caixa" />}
          <Bloco site="https://jotabasso.multbovinos.com/" icone="multbovinos" titulo="Multbovinos" sub="Lotes e animais" />
          <Bloco site="https://fiori.hec.jotabasso.com.br/sap/bc/ui2/flp#Shell-home" icone="fiori" titulo="SAP Fiori" sub="Portal da Jotabasso" />
        </div>
      </div>
    </>
  );
}

/** Situação dos dados na nuvem. Tocar envia e recebe na hora. */
function SituacaoNuvem() {
  const s = useSituacaoNuvem();
  const falta = s.pendentes ? ` · ${s.pendentes} para enviar` : '';
  const texto = s.negados ? `${s.negados} não enviados: seu perfil não permite`
    : s.estado === 'sem_internet' ? 'Sem internet' + falta
    : s.estado === 'erro' ? 'Falha ao enviar' + falta + ' · tentar de novo'
    : s.estado === 'enviando' && s.pendentes ? 'Enviando…'
    : s.pendentes ? `${s.pendentes} para enviar` : s.estado === 'parado' ? 'Conectando…' : 'Tudo salvo na nuvem';
  return <button type="button" className={'situacao' + (s.negados || s.estado === 'erro' ? ' ruim' : '')} onClick={() => void sincronizarAgora()}>{texto}</button>;
}

function Cabecalho() {
  const u = useUsuario();
  const { pendentes } = useSituacaoNuvem();
  return (
    <div className="topo-fixo">
      <div className="shell">
        <img src="/icone-192.png" alt="Jotabasso" />
        <strong>Compra de Gado</strong>
        <div className="direita">
          {MODO_TESTE ? (
            <select className="perfil" aria-label="Perfil (modo de teste)" value={u.perfis[0]} onChange={(e) => trocarPerfil(e.target.value as Perfil)}>
              {Object.entries(ROTULO_PERFIL).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
            </select>
          ) : <SituacaoNuvem />}
          {URL_VENDA && podeFazer(u, 'financeiro') && <a href={URL_VENDA}>Venda<span className="nome-app"> de Gado</span> ↗</a>}
          {!MODO_TESTE && <button type="button" className="situacao" onClick={() => confirm((pendentes ? `Há ${pendentes} lançamentos que ainda não foram para a nuvem. ` : '') + 'Sair deste aparelho? Para entrar de novo precisa de internet.') && void sair()}>Sair</button>}
          <span className="usuario" title={u.nome} aria-label={u.nome}>{u.nome.slice(0, 1).toUpperCase()}</span>
        </div>
      </div>
      <nav className="abas-topo">
        <NavLink to="/" end>Página inicial</NavLink>
        <NavLink to="/calculadora">Calculadora</NavLink>
        <NavLink to="/oportunidades">Oportunidades</NavLink>
        <NavLink to="/negociacoes">Negociações</NavLink>
        <NavLink to="/gtas">GTAs</NavLink>
        <NavLink to="/desembarque">Desembarque</NavLink>
        <NavLink to="/cadastros">Cadastros</NavLink>
        {(MODO_TESTE || podeGerirUsuarios(u)) && <NavLink to="/usuarios">Usuários</NavLink>}
      </nav>
    </div>
  );
}

/** cada tela abre no topo, com o aviso à vista */
function VoltarAoTopo() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  const u = useUsuario();
  const [recusado, setRecusado] = useState('');
  const [, setVersao] = useState(0);
  const [falhaDados, setFalhaDados] = useState('');
  const buscarDados = () => {
    setFalhaDados('');
    baixarDadosDaEmpresa().then(() => setVersao((v) => v + 1), (e: Error) => setFalhaDados(e.message));
  };
  // depois de entrar, busca premissas e cadastros
  const liberado = !!u.id && !u.trocarSenha;
  useEffect(() => {
    if (!liberado) return;
    buscarDados();
    return iniciarSincronizacao();
  }, [liberado]);
  useEffect(() => {
    void semear(banco);
    // confere o acesso ao abrir e quando a internet volta
    const conferir = () => { conferirAcesso().then(() => setRecusado(''), (e: Error) => setRecusado(e.message)); };
    conferir();
    window.addEventListener('online', conferir);
    return () => window.removeEventListener('online', conferir);
  }, []);
  if (!u.id) return <>{recusado && <p className="erros" role="alert">{recusado}</p>}<TelaLogin /></>;
  if (u.trocarSenha) return <TelaTrocarSenha />;
  if (!premissasProntas()) {
    return (
      <section className="painel" style={{ margin: 16 }}>
        {falhaDados ? <><p className="erros" role="alert">{falhaDados}</p><button type="button" className="btn" onClick={buscarDados}>Tentar de novo</button></> : <p>Buscando os dados da empresa…</p>}
      </section>
    );
  }
  return (
    <BrowserRouter>
      <VoltarAoTopo />
      <div className="app">
        <Cabecalho />
        <main>
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/oportunidades" element={<ListaOportunidades />} />
            <Route path="/oportunidades/:id" element={<TelaOportunidade />} />
            <Route path="/oportunidades/:id/pesagem" element={<TelaPesagem />} />
            <Route path="/oportunidades/:id/negociacao" element={<TelaNegociacao />} />
            <Route path="/oportunidades/:id/gta/:gtaId" element={<TelaGTA />} />
            <Route path="/oportunidades/:id/fechamento" element={<TelaFechamento />} />
            <Route path="/gtas" element={<ListaGTAs />} />
            <Route path="/desembarque" element={<ListaDesembarque />} />
            <Route path="/desembarque/:gtaId" element={<TelaDesembarque />} />
            <Route path="/negociacoes" element={<ListaNegociacoes />} />
            <Route path="/usuarios" element={<TelaUsuarios />} />
            <Route path="/minha-senha" element={<TelaMinhaSenha />} />
            <Route path="/cadastros" element={<TelaCadastros />} />
            <Route path="/calculadora" element={<Calculadora />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
