import { useCallback, useEffect, useState } from 'react';
import { MODO_TESTE, ROTULO_PERFIL, useUsuario } from '../dados/sessao';
import { alterarUsuario, criarUsuario, listarUsuarios, redefinirSenha } from '../dados/usuarios';
import type { Perfil, Usuario } from '../dominio/compra/tipos';
import { TabelaPaginada } from '../ui/TabelaPaginada';

const NOVO: Usuario = { id: '', nome: '', email: '', perfis: [], ativo: true, administrador: false };

/** Só o administrador cria, altera e bloqueia acessos. */
export default function TelaUsuarios() {
  const eu = useUsuario();
  const [lista, setLista] = useState<Usuario[]>([]);
  const [edicao, setEdicao] = useState<Usuario | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [provisoria, setProvisoria] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pode = !MODO_TESTE && !!eu.administrador;

  const carregar = useCallback(() => listarUsuarios().then(setLista, (e: Error) => setErro(e.message)), []);
  useEffect(() => { if (pode) void carregar(); }, [pode, carregar]);

  if (MODO_TESTE) return <section className="painel"><h2>Usuários</h2><p className="info">O app está em modo de teste, sem login. A criação de usuários funciona depois que o banco na nuvem for ligado.</p></section>;
  if (!pode) return <section className="painel"><h2>Usuários</h2><p>Só o administrador cria e altera usuários.</p></section>;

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
    const r = u.id ? await alterarUsuario(u.id, u) : await criarUsuario(u);
    if (r.senha) setProvisoria({ nome: u.nome, email: u.email, senha: r.senha });
    else setAviso('Usuário salvo.');
    setEdicao(null);
  });
  const novaSenha = (u: Usuario) => {
    if (!confirm(`Gerar uma senha provisória nova para ${u.nome}? A senha atual deixa de funcionar.`)) return;
    void tentar(async () => {
      const r = await redefinirSenha(u.id);
      setProvisoria({ nome: u.nome, email: u.email, senha: r.senha! });
      setEdicao(null);
    });
  };

  return (
    <section className="painel">
      <div className="titulo-acoes">
        <div>
          <h2>Usuários</h2>
          <p className="sub">Só o administrador cria acessos. A pessoa entra com a senha provisória e escolhe a dela no primeiro acesso.</p>
        </div>
        {!edicao && <button className="btn" onClick={() => { setProvisoria(null); setAviso(''); setEdicao(NOVO); }}>+ Novo usuário</button>}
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
        <form className="cartao" onSubmit={(e) => { e.preventDefault(); void salvar(edicao); }}>
          <div className="grade-campos">
            <label>Nome<input required value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} /></label>
            <label>E-mail<input type="email" required readOnly={!!edicao.id} value={edicao.email} onChange={(e) => setEdicao({ ...edicao, email: e.target.value })} /></label>
          </div>
          <div className="opcoes-perfil">
            {(Object.entries(ROTULO_PERFIL) as [Perfil, string][]).map(([k, r]) => (
              <label key={k}><input type="checkbox" checked={edicao.perfis.includes(k)} onChange={(e) => setEdicao({ ...edicao, perfis: e.target.checked ? [...edicao.perfis, k] : edicao.perfis.filter((x) => x !== k) })} />{r}</label>
            ))}
          </div>
          {edicao.id !== eu.id && (
            <div className="opcoes-perfil">
              <label><input type="checkbox" checked={!!edicao.administrador} onChange={(e) => setEdicao({ ...edicao, administrador: e.target.checked })} />Administrador (também cria usuários)</label>
              {edicao.id && <label><input type="checkbox" checked={edicao.ativo} onChange={(e) => setEdicao({ ...edicao, ativo: e.target.checked })} />Acesso liberado</label>}
            </div>
          )}
          <div className="botoes">
            <button className="btn" disabled={ocupado || !edicao.perfis.length}>{edicao.id ? 'Salvar' : 'Criar usuário'}</button>
            {edicao.id && edicao.id !== eu.id && <button type="button" className="btn-sec" disabled={ocupado} onClick={() => novaSenha(edicao)}>Nova senha provisória</button>}
            <button type="button" className="btn-sec" onClick={() => setEdicao(null)}>Cancelar</button>
          </div>
        </form>
      )}
      <TabelaPaginada
        linhas={lista}
        colunas={[
          { id: 'nome', titulo: 'Nome', texto: (u) => u.nome },
          { id: 'email', titulo: 'E-mail', texto: (u) => u.email },
          { id: 'perfis', titulo: 'Perfis', texto: (u) => u.perfis.map((x) => ROTULO_PERFIL[x]).join(', ') },
          { id: 'adm', titulo: 'Administrador', texto: (u) => (u.administrador ? 'Sim' : 'Não') },
          { id: 'sit', titulo: 'Acesso', texto: (u) => (!u.ativo ? 'Bloqueado' : u.trocarSenha ? 'Aguardando 1º acesso' : 'Liberado') },
        ]}
        chave={(u) => u.id}
        aoAbrir={(u) => { setProvisoria(null); setAviso(''); setErro(''); setEdicao(u); }}
        nomeExportacao="usuarios"
        buscaPlaceholder="Pesquisa rápida: nome, e-mail"
        vazio="Nenhum usuário."
      />
    </section>
  );
}
