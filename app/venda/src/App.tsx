import { useEffect, useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { baixarDadosDaEmpresa, premissasProntas } from '../../src/dados/empresa';
import { iniciarSincronizacao, sincronizarAgora, useSituacaoNuvem } from '../../src/dados/nuvem-sync';
import { conferirAcesso, MODO_TESTE, podeFazer, sair, useUsuario } from '../../src/dados/sessao';
import { TelaLogin, TelaTrocarSenha } from '../../src/telas/TelaLogin';
import { URL_COMPRA, useVenda } from './dados';
import Painel from './telas/Painel';
import { ListaCompras, TelaCompra } from './telas/Compras';
import { ListaTravas, TelaTrava } from './telas/Travas';
import { ListaLotes, TelaLote } from './telas/Lotes';
import Caixa from './telas/Caixa';
import Importar from './telas/Importar';
import { AvisoRobo } from './telas/Robo';
import { vigiarArquivo } from './robo';

function Nuvem() {
  const s = useSituacaoNuvem();
  if (MODO_TESTE) return <span className="situacao">Modo de teste</span>;
  const texto = s.negados ? `${s.negados} não enviados: seu perfil não permite` : s.estado === 'sem_internet' ? `Sem internet · ${s.pendentes} para enviar`
    : s.estado === 'erro' ? 'Falha ao enviar · tentar de novo' : s.pendentes ? `Enviando ${s.pendentes}…` : s.estado === 'parado' ? 'Conectando…' : 'Tudo salvo na nuvem';
  return <button type="button" className={'situacao' + (s.negados || s.estado === 'erro' ? ' ruim' : '')} onClick={() => void sincronizarAgora()}>{texto}</button>;
}

function Topo() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Conteudo() {
  const d = useVenda();
  if (!d) return <p className="carregando">Carregando…</p>;
  return (
    <Routes>
      <Route path="/" element={<Painel d={d} />} />
      <Route path="/compras" element={<ListaCompras d={d} />} />
      <Route path="/compras/:id" element={<TelaCompra d={d} />} />
      <Route path="/travas" element={<ListaTravas d={d} />} />
      <Route path="/travas/:id" element={<TelaTrava d={d} />} />
      <Route path="/lotes" element={<ListaLotes d={d} />} />
      <Route path="/lotes/:id" element={<TelaLote d={d} />} />
      <Route path="/caixa" element={<Caixa d={d} />} />
      <Route path="/importar" element={<Importar d={d} />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default function App() {
  const u = useUsuario();
  const [recusado, setRecusado] = useState('');
  const [falha, setFalha] = useState('');
  const [, setVersao] = useState(0);
  const pode = podeFazer(u, 'financeiro');
  const liberado = !!u.id && !u.trocarSenha && pode;
  const buscar = () => { setFalha(''); baixarDadosDaEmpresa().then(() => { setVersao((v) => v + 1); setProntas(true); }, (e: Error) => setFalha(e.message)); };
  useEffect(() => {
    if (!liberado) return;
    buscar();
    // duas pessoas alimentando ao mesmo tempo: atualiza a cada 10 segundos
    return iniciarSincronizacao(10_000);
  }, [liberado]);
  const [prontas, setProntas] = useState(false);
  // o relatório do robô só entra depois que os dados da empresa chegaram
  useEffect(() => { if (liberado && prontas) return vigiarArquivo(u); }, [liberado, prontas, u.id]);
  useEffect(() => { conferirAcesso().then(() => setRecusado(''), (e: Error) => setRecusado(e.message)); }, []);

  if (!u.id) return <>{recusado && <p className="erros" role="alert">{recusado}</p>}<TelaLogin titulo="Venda de Gado" /></>;
  if (u.trocarSenha) return <TelaTrocarSenha />;
  if (!pode) return <section className="painel aviso-tela"><h2>Acesso só para Gestor e Financeiro</h2><p>Seu perfil não abre a plataforma de venda. Peça ao administrador para incluir o perfil Financeiro.</p>{!MODO_TESTE && <button type="button" className="btn" onClick={() => void sair()}>Sair</button>}</section>;
  if (!premissasProntas()) return <section className="painel aviso-tela">{falha ? <><p className="erros" role="alert">{falha}</p><button type="button" className="btn" onClick={buscar}>Tentar de novo</button></> : <p>Buscando os dados da empresa…</p>}</section>;
  return (
    <HashRouter>
      <Topo />
      <div className="topo-fixo">
        <div className="shell">
          <img src="/icone-192.png" alt="Jotabasso" />
          <strong>Venda de Gado</strong>
          <div className="direita">
            <Nuvem />
            <a href={URL_COMPRA + '/'} title="Abrir o app de compra">Compra<span className="nome-app"> de Gado</span> ↗</a>
            {!MODO_TESTE && <button type="button" className="situacao" onClick={() => confirm('Sair deste computador?') && void sair()}>Sair</button>}
            <span className="usuario" title={u.nome} aria-label={u.nome}>{u.nome.slice(0, 1).toUpperCase()}</span>
          </div>
        </div>
        <nav className="abas-topo">
          <NavLink to="/" end>Página inicial</NavLink>
          <NavLink to="/compras">Compras a travar</NavLink>
          <NavLink to="/travas">Travas</NavLink>
          <NavLink to="/lotes">Lotes e embarques</NavLink>
          <NavLink to="/caixa">Caixa</NavLink>
          <NavLink to="/importar">Importar dados</NavLink>
        </nav>
      </div>
      <main><AvisoRobo /><Conteudo /></main>
    </HashRouter>
  );
}
