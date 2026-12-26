/**
 * Usuário da sessão. Com o Supabase ligado vem do login, e a ficha fica
 * guardada no aparelho para o app abrir no curral sem internet. Sem o Supabase
 * roda em modo de teste, com o perfil trocado no topo da tela.
 */
import { useSyncExternalStore } from 'react';
import { nuvem } from './nuvem';
import type { Perfil, Usuario } from '../dominio/compra/tipos';

/** true = sem Supabase: não há login */
export const MODO_TESTE = !nuvem;
const CHAVE = MODO_TESTE ? 'compra-gado.usuario' : 'compra-gado.login';

const LOCAL: Usuario = { id: 'local', nome: 'Usuário local', email: '', perfis: ['gestor'], ativo: true };
const NINGUEM: Usuario = { id: '', nome: '', email: '', perfis: [], ativo: false };
const PADRAO = MODO_TESTE ? LOCAL : NINGUEM;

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

function definir(u: Usuario) {
  atual = u;
  if (u === NINGUEM) localStorage.removeItem(CHAVE);
  else localStorage.setItem(CHAVE, JSON.stringify(u));
  ouvintes.forEach((f) => f());
}

export function usuarioAtual(): Usuario {
  return atual;
}

export function trocarPerfil(perfil: Perfil) {
  if (MODO_TESTE) definir({ ...atual, perfis: [perfil] });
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

/** Gestor e administrador criam pessoas, mudam cargo e senha. Quem confere é o servidor. */
export const podeGerirUsuarios = (u: Usuario) => !!u.administrador || u.perfis.includes('gestor');

/* ---------------------------------------------------------------- login */

interface FichaNuvem { id: string; nome: string; email: string; perfis: Perfil[]; ativo: boolean; administrador: boolean; trocar_senha: boolean }

export const daFicha = (f: FichaNuvem): Usuario => ({
  id: f.id, nome: f.nome, email: f.email, perfis: f.perfis, ativo: f.ativo, administrador: f.administrador, trocarSenha: f.trocar_senha,
});

const BLOQUEADO = 'Este acesso não está liberado. Fale com o administrador.';

/**
 * Confere a ficha na nuvem. Sem internet mantém a que está no aparelho;
 * bloqueado ou sem ficha, sai.
 */
export async function conferirAcesso(): Promise<void> {
  if (!nuvem) return;
  const { data: { session }, error: falhaSessao } = await nuvem.auth.getSession();
  if (!session) {
    // sem rede a renovação falha, mas a ficha guardada continua valendo
    if (atual.id && !falhaSessao && navigator.onLine) definir(NINGUEM);
    return;
  }
  const { data, error } = await nuvem.from('usuario').select('*').eq('id', session.user.id).maybeSingle();
  if (error) {
    if (!atual.id) throw new Error('Sem conexão. Tente de novo.');
    return;
  }
  if (!data?.ativo) {
    await nuvem.auth.signOut({ scope: 'local' });
    definir(NINGUEM);
    throw new Error(BLOQUEADO);
  }
  definir(daFicha(data as FichaNuvem));
}

export async function entrar(email: string, senha: string): Promise<void> {
  const { error } = await nuvem!.auth.signInWithPassword({ email: email.trim(), password: senha });
  if (error) {
    if (error.code === 'invalid_credentials') throw new Error('E-mail ou senha incorretos.');
    if (error.code === 'user_banned') throw new Error(BLOQUEADO);
    throw new Error('Não foi possível entrar. Confira a internet e tente de novo.');
  }
  await conferirAcesso();
}

/** Sai só deste aparelho. Os lançamentos gravados nele continuam guardados. */
export async function sair(): Promise<void> {
  await nuvem?.auth.signOut({ scope: 'local' });
  definir(NINGUEM);
}

export function erroSenha(senha: string, repetida: string): string | null {
  if (senha !== senha.trim()) return 'A senha não pode começar nem terminar com espaço.';
  if (senha.length < 10) return 'A senha precisa ter pelo menos 10 caracteres.';
  if (!/[a-z]/i.test(senha) || !/\d/.test(senha)) return 'Use letras e números.';
  return senha === repetida ? null : 'As duas senhas não são iguais.';
}

export async function trocarSenha(senha: string): Promise<void> {
  const { error } = await nuvem!.auth.updateUser({ password: senha });
  if (error) throw new Error(error.code === 'same_password' ? 'Escolha uma senha diferente da atual.' : 'Não foi possível trocar a senha. Tente de novo.');
  const { error: e2 } = await nuvem!.rpc('senha_trocada');
  if (e2) throw new Error('A senha foi trocada, mas faltou confirmar. Tente entrar de novo.');
  definir({ ...atual, trocarSenha: false });
}

export const ROTULO_PERFIL: Record<Perfil, string> = {
  originador: 'Originador',
  balanceiro: 'Balanceiro',
  recepcao: 'Recepção',
  gestor: 'Gestor',
  financeiro: 'Financeiro',
};
