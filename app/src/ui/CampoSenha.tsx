import { useState } from 'react';

/** Senha com botão para ver o que foi digitado e aviso de espaço sobrando (comum ao colar no celular). */
export function CampoSenha(p: { rotulo: string; valor: string; aoMudar: (v: string) => void; nova?: boolean }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="campo-senha">
      <label>{p.rotulo}
        <input type={ver ? 'text' : 'password'} autoComplete={p.nova ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={p.valor} onChange={(e) => p.aoMudar(e.target.value)} />
      </label>
      <button type="button" aria-pressed={ver} aria-label={ver ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setVer((v) => !v)}>{ver ? 'Esconder' : 'Mostrar'}</button>
      {p.valor !== p.valor.trim() && <small className="negativo" role="status">Há um espaço no começo ou no fim da senha.</small>}
    </div>
  );
}
