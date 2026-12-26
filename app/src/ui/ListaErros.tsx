import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ErroValidacao } from '../dominio/compra/validacoes';

/** Rola até o campo (`data-campo`), destaca e põe o cursor nele. Espera a tela terminar de abrir. */
export function focarCampo(campo: string, tentativas = 30) {
  const el = document.querySelector<HTMLElement>(`[data-campo="${CSS.escape(campo)}"]`);
  if (!el) {
    if (tentativas > 0) setTimeout(() => focarCampo(campo, tentativas - 1), 100);
    return;
  }
  el.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.6 ? 'start' : 'center' });
  const c = el.matches('input,select,textarea,button') ? el : el.querySelector<HTMLElement>('input:enabled,select:enabled,textarea:enabled,button:enabled');
  c?.focus({ preventScroll: true });
  el.classList.add('campo-em-foco');
  setTimeout(() => el.classList.remove('campo-em-foco'), 4000);
}

/** Estado passado na navegação: qual aba abrir e qual campo mostrar. */
export interface Destino { aviso?: string; aba?: string; campo?: string }

/** Ao abrir a tela vinda de um "Ir para", mostra o campo pedido. */
export function useCampoRecebido() {
  const l = useLocation();
  const campo = (l.state as Destino | null)?.campo;
  useEffect(() => { if (campo) setTimeout(() => focarCampo(campo), 150); }, [campo, l.key]);
}

/**
 * Erros e pendências com o botão que leva até onde se resolve: um campo desta
 * tela, uma aba (`aoAba`) ou outra tela. `antesDeSair` pode salvar o que está
 * em edição; se devolver false, fica onde está.
 */
export function ListaErros(p: {
  erros: ErroValidacao[];
  titulo?: string;
  tom?: 'erros' | 'pendencias';
  aoAba?: (aba: string) => void;
  antesDeSair?: () => Promise<boolean>;
}) {
  const nav = useNavigate();
  if (!p.erros.length) return null;
  async function ir(e: ErroValidacao) {
    if (e.rota) {
      if (p.antesDeSair && !(await p.antesDeSair())) return;
      nav(e.rota, { state: { aba: e.aba, campo: e.campo } satisfies Destino });
      return;
    }
    if (e.aba) p.aoAba?.(e.aba);
    if (e.campo) focarCampo(e.campo);
  }
  const vistos = new Set<string>();
  return (
    <div className={p.tom ?? 'erros'} role={p.tom === 'pendencias' ? undefined : 'alert'}>
      {p.titulo && <strong>{p.titulo}</strong>}
      <ul>
        {p.erros.filter((e) => !vistos.has(e.mensagem) && vistos.add(e.mensagem)).map((e) => (
          <li key={e.mensagem}>
            <span>{e.mensagem}</span>
            {(e.rota || e.campo || e.aba) && <button type="button" className="link" onClick={() => void ir(e)}>Ir para {e.rota?.endsWith('/negociacao') ? 'a negociação' : e.rota ? 'a oportunidade' : 'o campo'}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
