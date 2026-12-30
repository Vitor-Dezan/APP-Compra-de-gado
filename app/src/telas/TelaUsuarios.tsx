import { useCallback, useEffect, useState } from 'react';
import { erroSenha, MODO_TESTE, podeGerirUsuarios, ROTULO_PERFIL, useUsuario } from '../dados/sessao';
import { alterarUsuario, criarUsuario, listarUsuarios, redefinirSenha } from '../dados/usuarios';
import { Link } from 'react-router-dom';
import type { Perfil, Usuario } from '../dominio/compra/tipos';
import { TabelaPaginada } from '../ui/TabelaPaginada';
import AcessosPorAba from './AcessosPorAba';

const NOVO: Usuario = { id: '', nome: '', email: '', perfis: [], ativo: true, administrador: false };

/** Gestor e administrador criam pessoas, mudam cargo, bloqueiam e definem senha. */
export default function TelaUsuarios() {
  const eu = useUsuario();
  const [lista, setLista] = useState<Usuario[]>([]);
  const [edicao, setEdicao] = useState<Usuario | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [provisoria, setProvisoria] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [senha, setSenha] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [exigirTroca, setExigirTroca] = useState(true);
  const abrir = (u: Usuario | null) => { setSenha(''); setMostrar(false); setExigirTroca(true); setProvisoria(null); setAviso(''); setErro(''); setEdicao(u); };
  const pode = !MODO_TESTE && podeGerirUsuarios(eu);

  const carregar = useCallback(() => listarUsuarios().then(setLista, (e: Error) => setErro(e.message)), []);
  useEffect(() => { if (pode) void carregar(); }, [pode, carregar]);

  if (MODO_TESTE) return <section className="painel"><h2>Usuários</h2><p className="info">O app está em modo de teste, sem login. A criação de usuários funciona depois que o banco na nuvem for ligado.</p></section>;
  if (!pode) return <section className="painel"><h2>Usuários</h2><p>Só o gestor e o administrador criam e alteram usuários.</p></section>;

  async function tentar(acao: () => Promise<void>) {
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      await acao();
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado(false);
  }
  const salvar = (u: Usuario) => tentar(async () => {
    if (senha) conferirSenha();
    const r = u.id ? await alterarUsuario(u.id, u) : await criarUsuario(u, { senha: senha || undefined, exigirTroca });
    // senha digitada junto com os dados: grava as duas coisas
    if (u.id && senha) await redefinirSenha(u.id, { senha, exigirTroca });
    if (r.senha) setProvisoria({ nome: u.nome, email: u.email, senha: r.senha });
    else setAviso(u.id && senha ? `Dados e senha de ${u.nome} salvos.` : u.id ? `Dados de ${u.nome} salvos. A senha continua a mesma.` : `${u.nome} já pode entrar com o e-mail e a senha que você criou.`);
    setEdicao(null);
    setSenha('');
  });
  function conferirSenha() {
    const e = erroSenha(senha, senha);
    if (e) throw new Error(e);
  }
  /** com a senha digitada, vale ela; em branco, o servidor sorteia uma */
  const novaSenha = (u: Usuario) => {
    if (!confirm(`Trocar a senha de ${u.nome}? A senha atual deixa de funcionar.`)) return;
    void tentar(async () => {
      if (senha) conferirSenha();
      const r = await redefinirSenha(u.id, { senha: senha || undefined, exigirTroca });
      if (r.senha) setProvisoria({ nome: u.nome, email: u.email, senha: r.senha });
      else setAviso(`Senha de ${u.nome} trocada. Passe a senha nova para a pessoa em particular.`);
      setEdicao(null);
      setSenha('');
    });
  };
  const intocavel = (u: Usuario) => !!u.administrador && !eu.administrador;
  const camposSenha = (
    <>
      <div className="linha-pedido">
        <label className="cresce">{edicao?.id ? 'Senha nova' : 'Senha'}
          <input type={mostrar ? 'text' : 'password'} autoComplete="new-password" value={senha} placeholder="Em branco, o app cria uma" onChange={(e) => setSenha(e.target.value)} />
        </label>
        <button type="button" className="btn-sec" aria-pressed={mostrar} onClick={() => setMostrar((m) => !m)}>{mostrar ? 'Esconder' : 'Mostrar'}</button>
      </div>
      <p className="sub">Pelo menos 10 caracteres, com letras e números.</p>
      {senha && <label className="check"><input type="checkbox" checked={exigirTroca} onChange={(e) => setExigirTroca(e.target.checked)} />Pedir para a pessoa criar a senha dela quando entrar</label>}
    </>
  );

  return (
    <section className="painel">
      <div className="titulo-acoes">
        <div>
          <h2>Usuários</h2>
          <p className="sub">Toque em uma pessoa para mudar o cargo, a senha ou bloquear o acesso.</p>
        </div>
        {!edicao && <button className="btn" onClick={() => abrir(NOVO)}>+ Novo usuário</button>}
      </div>
      {erro && <p className="erros" role="alert">{erro}</p>}
      {aviso && <p className="ok" role="status">{aviso}</p>}
      {provisoria && (
        <div className="senha-provisoria" role="status">
          <p>Senha provisória de <strong>{provisoria.nome}</strong> ({provisoria.email}). Ela só aparece agora: passe para a pessoa em particular.</p>
          <code>{provisoria.senha}</code>
          <button className="btn-sec" onClick={() => void navigator.clipboard.writeText(provisoria.senha)}>Copiar</button>
          <button className="btn-sec" onClick={() => setProvisoria(null)}>Fechar</button>
        </div>
      )}
      {edicao && (
        <form className="cartao ficha-usuario" onSubmit={(e) => { e.preventDefault(); void salvar(edicao); }}>
          <h3>{edicao.id ? edicao.nome : 'Novo usuário'}</h3>
          <div className="grade-campos">
            <label>Nome<input required value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} /></label>
            <label>E-mail<input type="email" required readOnly={!!edicao.id} value={edicao.email} onChange={(e) => setEdicao({ ...edicao, email: e.target.value })} /></label>
          </div>
          <h4>Cargo</h4>
          <div className="opcoes-perfil">
            {(['gestor', 'gestor_fazenda', 'administrativo_fazenda', 'originador', 'balanceiro', 'recepcao', 'financeiro'] as Perfil[]).map((k) => [k, ROTULO_PERFIL[k]] as const).map(([k, r]) => (
              <label key={k}><input type="checkbox" checked={edicao.perfis.includes(k)} onChange={(e) => setEdicao({ ...edicao, perfis: e.target.checked ? [...edicao.perfis, k] : edicao.perfis.filter((x) => x !== k) })} />{r}</label>
            ))}
          </div>
          {!!edicao.perfis.length && <AcessosPorAba u={edicao} aoMudar={(acessos) => setEdicao({ ...edicao, acessos })} />}
          {edicao.id !== eu.id && (eu.administrador || edicao.id) && (
            <div className="opcoes-perfil">
              {eu.administrador && <label><input type="checkbox" checked={!!edicao.administrador} onChange={(e) => setEdicao({ ...edicao, administrador: e.target.checked })} />Administrador (também altera outros administradores)</label>}
              {edicao.id && <label><input type="checkbox" checked={edicao.ativo} onChange={(e) => setEdicao({ ...edicao, ativo: e.target.checked })} />Acesso liberado</label>}
            </div>
          )}
          {!edicao.id && <><h4>Senha</h4>{camposSenha}</>}
          <div className="botoes">
            <button className="btn" disabled={ocupado || !edicao.perfis.length}>{edicao.id ? 'Salvar dados e cargo' : 'Criar usuário'}</button>
            <button type="button" className="btn-sec" onClick={() => abrir(null)}>{edicao.id ? 'Fechar' : 'Cancelar'}</button>
          </div>
          {edicao.id && <>
            <h4>Senha</h4>
            {edicao.id === eu.id ? <p><Link to="/minha-senha">Trocar a minha senha</Link></p>
              : <>{camposSenha}<div className="botoes"><button type="button" className="btn-sec" disabled={ocupado} onClick={() => novaSenha(edicao)}>{senha ? 'Trocar a senha' : 'Gerar senha provisória'}</button></div></>}
          </>}
        </form>
      )}
      <TabelaPaginada
        linhas={lista}
        colunas={[
          { id: 'nome', titulo: 'Nome', texto: (u) => u.nome },
          { id: 'email', titulo: 'E-mail', texto: (u) => u.email },
          { id: 'perfis', titulo: 'Cargo', texto: (u) => u.perfis.map((x) => ROTULO_PERFIL[x]).join(', ') },
          { id: 'acessos', titulo: 'Acessos', texto: (u) => { const n = u.perfis.includes('gestor') ? 0 : Object.keys(u.acessos ?? {}).length; return n ? `Ajustado em ${n} ${n === 1 ? 'aba' : 'abas'}` : 'Padrão do cargo'; } },
          { id: 'adm', titulo: 'Administrador', texto: (u) => (u.administrador ? 'Sim' : 'Não') },
          { id: 'sit', titulo: 'Acesso', texto: (u) => (!u.ativo ? 'Bloqueado' : u.trocarSenha ? 'Aguardando 1º acesso' : 'Liberado') },
        ]}
        chave={(u) => u.id}
        aoAbrir={(u) => { if (intocavel(u)) { abrir(null); setErro('Só um administrador altera outro administrador.'); } else { abrir(u); window.scrollTo(0, 0); } }}
        nomeExportacao="usuarios"
        buscaPlaceholder="Pesquisa rápida: nome, e-mail"
        vazio="Nenhum usuário."
      />
    </section>
  );
}
