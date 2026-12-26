import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { banco } from './dados/banco-local';
import { baixarDadosDaEmpresa, premissasProntas } from './dados/empresa';
import { iniciarSincronizacao, sincronizarAgora, useSituacaoNuvem } from './dados/nuvem-sync';
import { semear } from './dados/semente';
import { conferirAcesso, MODO_TESTE, podeFazer, ROTULO_PERFIL, sair, trocarPerfil, useUsuario } from './dados/sessao';
import type { Perfil } from './dominio/compra/tipos';
import Calculadora from './telas/Calculadora';
import ListaNegociacoes from './telas/ListaNegociacoes';
import ListaOportunidades from './telas/ListaOportunidades';
import ListaGTAs, { ListaDesembarque } from './telas/ListaGTAs';
import TelaCadastros from './telas/TelaCadastros';
import TelaDesembarque from './telas/TelaDesembarque';
import TelaFechamento from './telas/TelaFechamento';
import TelaGTA from './telas/TelaGTA';
import { TelaLogin, TelaTrocarSenha } from './telas/TelaLogin';
import TelaNegociacao from './telas/TelaNegociacao';
import TelaOportunidade from './telas/TelaOportunidade';
import TelaPesagem from './telas/TelaPesagem';
import TelaUsuarios from './telas/TelaUsuarios';

/** Plataforma de venda: site separado, mesma base e mesmo login (em teste, no mesmo servidor). */
const URL_VENDA = (import.meta.env.VITE_URL_VENDA as string | undefined) || (MODO_TESTE ? '/venda/' : '');

const MODULOS = [
  { nome: 'Modelo de dados e motor de cálculo', fase: 1, rota: '/calculadora' },
  { nome: 'Oportunidade de compra', fase: 2, rota: '/oportunidades' },
  { nome: 'Mapa de pesagem (offline)', fase: 3, rota: '/oportunidades' },
  { nome: 'Negociação e cadastros do SAP', fase: 4, rota: '/negociacoes' },
  { nome: 'GTA de compra', fase: 5, rota: '/gtas' },
  { nome: 'Desembarque (offline)', fase: 6, rota: '/desembarque' },
  { nome: 'Pedido SAP, relatório e Multbovinos', fase: 7, rota: '/negociacoes' },
];

function Inicio() {
  return (
    <section className="painel">
      <h2>Módulos</h2>
      <ul className="modulos">
        {MODULOS.map((m) => (
          <li key={m.nome} className="pronto">
            <Link to={m.rota}>{m.nome}</Link>
            <em>Fase {m.fase} · pronto</em>
          </li>
        ))}
      </ul>
    </section>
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
  return <button type="button" className={'nuvem' + (s.negados || s.estado === 'erro' ? ' alerta' : '')} onClick={() => void sincronizarAgora()}>{texto}</button>;
}

function Cabecalho() {
  const u = useUsuario();
  const { pendentes } = useSituacaoNuvem();
  return (
    <header>
      <div className="topo">
        <div>
          <strong>Pecuária Jotabasso</strong>
          <span>Compra de Gado</span>
        </div>
        {MODO_TESTE ? <label className="perfil">
          Perfil (modo de teste)
          <select value={u.perfis[0]} onChange={(e) => trocarPerfil(e.target.value as Perfil)}>
            {Object.entries(ROTULO_PERFIL).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select>
        </label> : (
          <div className="perfil">
            {u.nome}
            <SituacaoNuvem />
            <button type="button" className="link" onClick={() => confirm((pendentes ? `Há ${pendentes} lançamentos que ainda não foram para a nuvem. ` : '') + 'Sair deste aparelho? Para entrar de novo precisa de internet.') && void sair()}>Sair</button>
          </div>
        )}
      </div>
      <nav>
        <NavLink to="/" end>Início</NavLink>
        <NavLink to="/oportunidades">Oportunidades</NavLink>
        <NavLink to="/negociacoes">Negociações</NavLink>
        <NavLink to="/gtas">GTAs</NavLink>
        <NavLink to="/desembarque">Desembarque</NavLink>
        <NavLink to="/calculadora">Calculadora</NavLink>
        <NavLink to="/cadastros">Cadastros</NavLink>
        {(MODO_TESTE || u.administrador) && <NavLink to="/usuarios">Usuários</NavLink>}
        {URL_VENDA && podeFazer(u, 'financeiro') && <a href={URL_VENDA}>Venda ↗</a>}
      </nav>
    </header>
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
            <Route path="/cadastros" element={<TelaCadastros />} />
            <Route path="/calculadora" element={<Calculadora />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
