import { useEffect, useState } from 'react';
import { atualizarApp, conferirVersao } from '../dados/versao';

const INTERVALO = 10 * 60 * 1000;

/** Avisa que saiu versão nova. Não recarrega sozinho para não perder o que a pessoa está digitando. */
export function AvisoVersao() {
  const [nova, setNova] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  useEffect(() => {
    const conferir = () => { if (document.visibilityState === 'visible') void conferirVersao().then((n) => n && setNova(true)); };
    conferir();
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('online', conferir);
    const t = setInterval(conferir, INTERVALO);
    return () => {
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('online', conferir);
      clearInterval(t);
    };
  }, []);
  if (!nova) return null;
  return (
    <div className="aviso-versao" role="status">
      <span><strong>Versão nova do app</strong><small>Salve o que estiver digitando antes de atualizar.</small></span>
      <button type="button" className="btn" disabled={atualizando} onClick={() => { setAtualizando(true); void atualizarApp(); }}>{atualizando ? 'Atualizando…' : 'Atualizar'}</button>
      <button type="button" className="btn-sec" onClick={() => setNova(false)}>Depois</button>
    </div>
  );
}
