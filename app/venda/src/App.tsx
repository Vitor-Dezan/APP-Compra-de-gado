import { useEffect, useState } from 'react';
import { useRastro } from './rastro';
import { Acesso } from './SoVer';
import { podeMexer, podeVer, veVenda } from '../../src/dominio/acessos';
import { HashRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { baixarDadosDaEmpresa, premissasProntas } from '../../src/dados/empresa';
import { iniciarSincronizacao, sincronizarAgora, useSituacaoNuvem } from '../../src/dados/nuvem-sync';
import { conferirAcesso, MODO_TESTE, sair, useUsuario } from '../../src/dados/sessao';
import { TelaLogin, TelaTrocarSenha } from '../../src/telas/TelaLogin';
import { URL_COMPRA, useVenda } from './dados';
import Painel from './telas/Painel';
import { ListaCompras, TelaCompra } from './telas/Compras';
import { ListaTravas, TelaTrava } from './telas/Travas';
import { ListaLotes, TelaLote } from './telas/Lotes';
import Mesa from './telas/Mesa';
import Operacao from './telas/Operacao';
import Caixa from './telas/Caixa';
import Orcamento from './telas/Orcamento';
import Importar from './telas/Importar';
import { AvisoRobo } from './telas/Robo';
import { vigiarRobo } from './robo';

function Nuvem() {
  const s = useSituacaoNuvem();
  if (MODO_TESTE) return <span className="situacao">Modo de teste</span>;
  const texto = s.negados ? `${s.negados} não enviados: seu perfil não permite` : s.estado === 'sem_internet' ? `Sem internet · ${s.pendentes} para enviar`
    : s.estado === 'erro' ? 'Falha ao enviar · tentar de novo' : s.pendentes ? `Enviando ${s.pendentes}…` : s.estado === 'parado' ? 'Conectando…' : 'Tudo salvo na nuvem';
  return <button type="button" className={'situacao' + (s.negados || s.estado === 'erro' ? ' ruim' : '')} onClick={() => void sincronizarAgora()}>{texto}</button>;
}

function Topo() {
  useRastro();
  return null;
}

function Conteudo() {
  const d = useVenda();
  if (!d) return <p className="carregando">Carregando…</p>;
  return (
    <>
    <AvisoRobo d={d} />
    <Routes>
      <Route path="/" element={<Painel d={d} />} />
      <Route path="/compras" element={<Acesso a="travas"><ListaCompras d={d} /></Acesso>} />
      <Route path="/compras/:id" element={<Acesso a="travas" ficha><TelaCompra d={d} /></Acesso>} />
      <Route path="/travas" element={<Acesso a="travas"><ListaTravas d={d} /></Acesso>} />
      <Route path="/travas/:id" element={<Acesso a="travas" ficha><TelaTrava d={d} /></Acesso>} />
      <Route path="/mesa" element={<Acesso a="travas"><Mesa d={d} /></Acesso>} />
      <Route path="/mesa/:id" element={<Acesso a="travas"><Operacao d={d} /></Acesso>} />
      <Route path="/lotes" element={<ListaLotes d={d} />} />
      <Route path="/lotes/:id" element={<Acesso a="lotes" ficha><TelaLote d={d} /></Acesso>} />
      <Route path="/caixa" element={<Acesso a="caixa"><Caixa d={d} /></Acesso>} />
      <Route path="/orcamento" element={<Acesso a="caixa"><Orcamento d={d} /></Acesso>} />
      <Route path="/importar" element={<Importar d={d} />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </>
  );
}

export default function App() {
  const u = useUsuario();
  const [recusado, setRecusado] = useState('');
  const [falha, setFalha] = useState('');
  const [, setVersao] = useState(0);
  const pode = veVenda(u);
  const liberado = !!u.id && !u.trocarSenha && pode;
  const buscar = () => { setFalha(''); baixarDadosDaEmpresa().then(() => setVersao((v) => v + 1), (e: Error) => setFalha(e.message)); };
  useEffect(() => {
    if (!liberado) return;
    buscar();
    // duas pessoas alimentando ao mesmo tempo: atualiza a cada 10 segundos
    return iniciarSincronizacao(10_000);
  }, [liberado]);
  useEffect(() => { if (liberado) return vigiarRobo(); }, [liberado]);
  useEffect(() => { conferirAcesso().then(() => setRecusado(''), (e: Error) => setRecusado(e.message)); }, []);

  if (!u.id) return <>{recusado && <p className="erros" role="alert">{recusado}</p>}<TelaLogin titulo="Venda de Gado" /></>;
  if (u.trocarSenha) return <TelaTrocarSenha />;
  if (!pode) return <section className="painel aviso-tela"><h2>Seu acesso não inclui a venda</h2><p>Peça ao Gestor para liberar os lotes ou as travas em Usuários, no app de compra.</p>{!MODO_TESTE && <button type="button" className="btn" onClick={() => void sair()}>Sair</button>}</section>;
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
          {podeVer(u, 'travas') && <><NavLink to="/compras">Compras a travar</NavLink><NavLink to="/travas">Travas</NavLink><NavLink to="/mesa">Solicitações</NavLink></>}
          <NavLink to="/lotes">Lotes e embarques</NavLink>
          {podeVer(u, 'caixa') && <><NavLink to="/caixa">Caixa</NavLink><NavLink to="/orcamento">Orçamento</NavLink></>}
          {podeMexer(u, 'lotes') && podeMexer(u, 'travas') && <NavLink to="/importar">Importar dados</NavLink>}
        </nav>
      </div>
      <main><Conteudo /></main>
    </HashRouter>
  );
}
