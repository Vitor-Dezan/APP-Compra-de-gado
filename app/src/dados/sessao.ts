/**
 * Usuário da sessão. Enquanto o Supabase não está ligado, o app roda com um
 * usuário local e o perfil pode ser trocado no topo da tela (para testar as
 * permissões). Com o Supabase, isto passa a vir do login.
 */
import { useSyncExternalStore } from 'react';
import type { Perfil, Usuario } from '../dominio/compra/tipos';

const CHAVE = 'compra-gado.usuario';

const PADRAO: Usuario = {
  id: 'local',
  nome: 'Usuário local',
  email: '',
  perfis: ['gestor'],
  ativo: true,
};

function ler(): Usuario {
  try {
    const s = localStorage.getItem(CHAVE);
    return s ? (JSON.parse(s) as Usuario) : PADRAO;
  } catch {
    return PADRAO;
  }
}

let atual: Usuario = typeof localStorage === 'undefined' ? PADRAO : ler();
const ouvintes = new Set<() => void>();

export function usuarioAtual(): Usuario {
  return atual;
}

export function trocarPerfil(perfil: Perfil) {
  atual = { ...atual, perfis: [perfil] };
  localStorage.setItem(CHAVE, JSON.stringify(atual));
  ouvintes.forEach((f) => f());
}

export function useUsuario(): Usuario {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => atual,
  );
}

/** Gestor vê e faz tudo. */
export function podeFazer(u: Usuario, perfil: Perfil): boolean {
  return u.perfis.includes('gestor') || u.perfis.includes(perfil);
}

export const ROTULO_PERFIL: Record<Perfil, string> = {
  originador: 'Originador',
  balanceiro: 'Balanceiro',
  recepcao: 'Recepção',
  gestor: 'Gestor',
  financeiro: 'Financeiro',
};
