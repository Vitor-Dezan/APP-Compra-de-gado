/** Administração dos usuários (gestor e administrador; quem confere é o servidor). */
import { FunctionsHttpError } from '@supabase/supabase-js';
import { nuvem } from './nuvem';
import { daFicha } from './sessao';
import type { Usuario } from '../dominio/compra/tipos';

export async function listarUsuarios(): Promise<Usuario[]> {
  const { data, error } = await nuvem!.from('usuario').select('*').order('nome');
  if (error) throw new Error('Não foi possível carregar os usuários. Confira a internet.');
  return data.map(daFicha);
}

async function pedir(corpo: object): Promise<{ id: string; senha?: string }> {
  const { data, error } = await nuvem!.functions.invoke('usuarios', { body: corpo });
  if (error) {
    const r = error instanceof FunctionsHttpError ? await (error.context as Response).json().catch(() => null) : null;
    throw new Error(r?.erro ?? 'Não foi possível salvar. Confira a internet.');
  }
  return data;
}

type Dados = Pick<Usuario, 'nome' | 'email' | 'perfis' | 'acessos' | 'ativo' | 'administrador'>;
/** senha escolhida; sem ela o servidor sorteia uma provisória e devolve */
export interface SenhaEscolhida { senha?: string; exigirTroca?: boolean }
export const criarUsuario = (u: Dados, s: SenhaEscolhida = {}) => pedir({ acao: 'criar', ...u, ...s });
export const alterarUsuario = (id: string, u: Dados) => pedir({ acao: 'alterar', id, ...u });
export const redefinirSenha = (id: string, s: SenhaEscolhida = {}) => pedir({ acao: 'redefinir_senha', id, ...s });
