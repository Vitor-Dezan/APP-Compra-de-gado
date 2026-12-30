import type { ReactNode } from 'react';
import { podeMexer, podeVer, type Processo } from '../../src/dominio/acessos';
import { useUsuario } from '../../src/dados/sessao';

/** Tela conforme o acesso da pessoa: some, só mostra ou deixa mexer. */
export function Acesso(p: { a: Processo; ficha?: boolean; children: ReactNode }) {
  const u = useUsuario();
  if (!podeVer(u, p.a)) return <section className="painel aviso-tela"><h2>Sem acesso a esta aba</h2><p>Peça ao Gestor para liberar em Usuários, no app de compra.</p></section>;
  if (!p.ficha || podeMexer(u, p.a)) return p.children;
  return <><p className="info">Seu acesso aqui é só para ver.</p><fieldset disabled className="so-ver">{p.children}</fieldset></>;
}
