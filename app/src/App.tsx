import { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { banco } from './dados/banco-local';
import { semear } from './dados/semente';
import { ROTULO_PERFIL, trocarPerfil, useUsuario } from './dados/sessao';
import type { Perfil } from './dominio/compra/tipos';
import Calculadora from './telas/Calculadora';
import ListaNegociacoes from './telas/ListaNegociacoes';
import ListaOportunidades from './telas/ListaOportunidades';
import ListaGTAs, { ListaDesembarque } from './telas/ListaGTAs';
import TelaCadastros from './telas/TelaCadastros';
import TelaDesembarque from './telas/TelaDesembarque';
import TelaFechamento from './telas/TelaFechamento';
import TelaGTA from './telas/TelaGTA';
import TelaNegociacao from './telas/TelaNegociacao';
import TelaOportunidade from './telas/TelaOportunidade';
import TelaPesagem from './telas/TelaPesagem';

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

function Cabecalho() {
  const u = useUsuario();
  return (
    <header>
      <div className="topo">
        <div>
          <strong>Pecuária Jotabasso</strong>
          <span>Compra de Gado</span>
        </div>
        <label className="perfil">
          Perfil
          <select value={u.perfis[0]} onChange={(e) => trocarPerfil(e.target.value as Perfil)}>
            {Object.entries(ROTULO_PERFIL).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select>
        </label>
      </div>
      <nav>
        <NavLink to="/" end>Início</NavLink>
        <NavLink to="/oportunidades">Oportunidades</NavLink>
        <NavLink to="/negociacoes">Negociações</NavLink>
        <NavLink to="/gtas">GTAs</NavLink>
        <NavLink to="/desembarque">Desembarque</NavLink>
        <NavLink to="/calculadora">Calculadora</NavLink>
        <NavLink to="/cadastros">Cadastros</NavLink>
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
  useEffect(() => {
    void semear(banco);
  }, []);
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
            <Route path="/cadastros" element={<TelaCadastros />} />
            <Route path="/calculadora" element={<Calculadora />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
