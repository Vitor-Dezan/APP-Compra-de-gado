import { useEffect, useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { baixarDadosDaEmpresa, premissasProntas } from '../../src/dados/empresa';
import { iniciarSincronizacao, sincronizarAgora, useSituacaoNuvem } from '../../src/dados/nuvem-sync';
import { conferirAcesso, MODO_TESTE, sair, useUsuario } from '../../src/dados/sessao';
import { podeVer } from '../../src/dominio/acessos';
import { TelaLogin, TelaTrocarSenha } from '../../src/telas/TelaLogin';
import { Orcamento } from './estado';
import Resumo from './telas/Resumo';
import Rebanho from './telas/Rebanho';
import Precos from './telas/Precos';
import Insumos from './telas/Insumos';
import Dietas from './telas/Dietas';
import Desempenho from './telas/Desempenho';
import Areas from './telas/Areas';
import Aplicacoes from './telas/Aplicacoes';
import Protocolos from './telas/Protocolos';
import Compra from './telas/Compra';

const URL_VENDA = (import.meta.env.VITE_URL_VENDA as string | undefined) || (MODO_TESTE ? '/venda/' : '');
const ABAS: [string, string, () => React.ReactNode][] = [
  ['/', 'Resumo', () => <Resumo />], ['/rebanho', 'Rebanho', () => <Rebanho />], ['/precos', 'Preços', () => <Precos />], ['/insumos', 'Insumos', () => <Insumos />], ['/dietas', 'Dietas', () => <Dietas />],
  ['/desempenho', 'Desempenho', () => <Desempenho />], ['/areas', 'Áreas', () => <Areas />], ['/aplicacoes', 'Aplicações', () => <Aplicacoes />],
  ['/protocolos', 'Protocolos', () => <Protocolos />], ['/compra', 'Lista de compra', () => <Compra />],
];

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

export default function App() {
  const u = useUsuario();
  const [recusado, setRecusado] = useState('');
  const [falha, setFalha] = useState('');
  const [, setVersao] = useState(0);
  const pode = podeVer(u, 'caixa');
  const liberado = !!u.id && !u.trocarSenha && pode;
  const buscar = () => { setFalha(''); baixarDadosDaEmpresa().then(() => setVersao((v) => v + 1), (e: Error) => setFalha(e.message)); };
  useEffect(() => { if (!liberado) return; buscar(); return iniciarSincronizacao(10_000); }, [liberado]);
  useEffect(() => { conferirAcesso().then(() => setRecusado(''), (e: Error) => setRecusado(e.message)); }, []);

  if (!u.id) return <>{recusado && <p className="erros" role="alert">{recusado}</p>}<TelaLogin titulo="Orçamento" /></>;
  if (u.trocarSenha) return <TelaTrocarSenha />;
  if (!pode) return <section className="painel aviso-tela"><h2>Seu acesso não inclui o orçamento</h2><p>Peça ao Gestor para liberar Caixa e orçamento em Usuários, no app de compra.</p>{!MODO_TESTE && <button type="button" className="btn" onClick={() => void sair()}>Sair</button>}</section>;
  if (!premissasProntas()) return <section className="painel aviso-tela">{falha ? <><p className="erros" role="alert">{falha}</p><button type="button" className="btn" onClick={buscar}>Tentar de novo</button></> : <p>Buscando os dados da empresa…</p>}</section>;
  return (
    <HashRouter>
      <Topo />
      <div className="topo-fixo">
        <div className="shell">
          <img src="/icone-192.png" alt="Jotabasso" />
          <strong>Orçamento</strong>
          <div className="direita">
            <Nuvem />
            <a href={((import.meta.env.VITE_URL_COMPRA as string | undefined) ?? '') + '/'}>Compra<span className="nome-app"> de Gado</span> ↗</a>
            {URL_VENDA && <a href={URL_VENDA}>Venda<span className="nome-app"> de Gado</span> ↗</a>}
            {!MODO_TESTE && <button type="button" className="situacao" onClick={() => confirm('Sair deste computador?') && void sair()}>Sair</button>}
            <span className="usuario" title={u.nome} aria-label={u.nome}>{u.nome.slice(0, 1).toUpperCase()}</span>
          </div>
        </div>
        <nav className="abas-topo">{ABAS.map(([para, nome]) => <NavLink key={para} to={para} end>{nome}</NavLink>)}</nav>
      </div>
      <main><Orcamento><Routes>{ABAS.map(([para, , tela]) => <Route key={para} path={para} element={tela()} />)}<Route path="*" element={<Navigate to="/" />} /></Routes></Orcamento></main>
    </HashRouter>
  );
}
