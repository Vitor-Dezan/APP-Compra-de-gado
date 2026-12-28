import { createContext, useContext } from 'react';
import type { Congelados } from '../dominio/congelar';

/** Campos congelados da tela: cada campo olha aqui se ainda pode mudar. */
export const CamposCongelados = createContext<Congelados>({});
export const useCongelado = (campo?: string) => {
  const c = useContext(CamposCongelados);
  return campo ? c[campo] : undefined;
};

/** Por que os campos estão fechados e, para o Gestor, o botão que abre a correção. */
export function AvisoCongelado(p: { campos: Congelados; gestor: boolean; corrigindo?: boolean; aoCorrigir?: () => void; dica?: string }) {
  const motivos = [...new Set(Object.values(p.campos).map((x) => x.motivo))];
  if (!motivos.length) return null;
  if (p.corrigindo) return <p className="info congelado" role="status">Correção do Gestor: os campos estão abertos até salvar.</p>;
  return (
    <div className="info congelado" data-campo="congelado">
      <span><b>Campos congelados</b> porque {motivos.join(' e ')}. {p.dica ?? 'O que está em branco ainda pode ser preenchido. Só o Gestor corrige.'}</span>
      {p.gestor && p.aoCorrigir && <button type="button" className="btn-sec" onClick={p.aoCorrigir}>Corrigir</button>}
    </div>
  );
}
