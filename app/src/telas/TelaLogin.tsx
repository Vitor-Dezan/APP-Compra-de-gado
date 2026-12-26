import { useState, type FormEvent, type ReactNode } from 'react';
import { entrar, erroSenha, sair, trocarSenha, useUsuario } from '../dados/sessao';

function Quadro(p: { titulo: string; texto: string; botao: string; aoEnviar: () => Promise<void>; children: ReactNode; rodape?: ReactNode }) {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    try {
      await p.aoEnviar();
    } catch (x) {
      setErro((x as Error).message);
    }
    setOcupado(false);
  }
  return (
    <main className="tela-login">
      <form className="painel" onSubmit={enviar}>
        <strong>Pecuária Jotabasso</strong>
        <h2>{p.titulo}</h2>
        <p className="sub">{p.texto}</p>
        {p.children}
        {erro && <p className="erros" role="alert">{erro}</p>}
        <button className="btn grande" disabled={ocupado}>{ocupado ? 'Aguarde…' : p.botao}</button>
        {p.rodape}
      </form>
    </main>
  );
}

export function TelaLogin(p: { titulo?: string }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  return (
    <Quadro titulo={p.titulo ?? 'Compra de Gado'} texto="Entre com o acesso criado pelo administrador. Esqueceu a senha? Peça uma nova a ele." botao="Entrar" aoEnviar={() => entrar(email, senha)}>
      <label>E-mail<input type="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Senha<input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
    </Quadro>
  );
}

/** Troca da própria senha, a qualquer hora. */
export function TelaMinhaSenha() {
  const u = useUsuario();
  const [senha, setSenha] = useState('');
  const [repetida, setRepetida] = useState('');
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setAviso('');
    const x = erroSenha(senha, repetida);
    setErro(x ?? '');
    if (x) return;
    try {
      await trocarSenha(senha);
      setSenha('');
      setRepetida('');
      setAviso('Senha trocada. Use a nova na próxima vez que entrar.');
    } catch (y) { setErro((y as Error).message); }
  }
  return (
    <section className="painel">
      <h2>Minha senha</h2>
      <p className="sub">Pelo menos 10 caracteres, com letras e números. Precisa de internet.</p>
      <form className="grade-campos" onSubmit={(e) => void enviar(e)}>
        <input type="hidden" autoComplete="username" value={u.email} />
        <label>Senha nova<input type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        <label>Repita a senha<input type="password" autoComplete="new-password" required value={repetida} onChange={(e) => setRepetida(e.target.value)} /></label>
        <div className="largo botoes"><button className="btn">Trocar senha</button></div>
      </form>
      {erro && <p className="erros" role="alert">{erro}</p>}
      {aviso && <p className="ok" role="status">{aviso}</p>}
    </section>
  );
}

export function TelaTrocarSenha() {
  const u = useUsuario();
  const [senha, setSenha] = useState('');
  const [repetida, setRepetida] = useState('');
  return (
    <Quadro
      titulo="Crie a sua senha"
      texto={`${u.nome}, a senha que você recebeu é provisória. Escolha uma só sua, com pelo menos 10 caracteres, letras e números.`}
      botao="Salvar senha"
      aoEnviar={async () => {
        const e = erroSenha(senha, repetida);
        if (e) throw new Error(e);
        await trocarSenha(senha);
      }}
      rodape={<button type="button" className="link" onClick={() => void sair()}>Sair</button>}
    >
      <input type="hidden" autoComplete="username" value={u.email} />
      <label>Senha nova<input type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
      <label>Repita a senha<input type="password" autoComplete="new-password" required value={repetida} onChange={(e) => setRepetida(e.target.value)} /></label>
    </Quadro>
  );
}
