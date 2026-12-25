/**
 * Conexão com o Supabase. Sem as duas variáveis (ver .env.example) o app roda
 * em modo de teste, sem login. A chave "anon" é pública por projeto: quem
 * protege os dados são as regras do banco (supabase/migrations/0002).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const nuvem: SupabaseClient | null = url && chave ? createClient(url, chave) : null;
