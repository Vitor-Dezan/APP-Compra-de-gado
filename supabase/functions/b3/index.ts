// Função do Supabase (Deno), chamada pelo relógio do banco (migração 0011).
// Publicar sem exigir login: supabase functions deploy b3 --no-verify-jwt
// Não recebe nada de quem chama e só busca o arquivo público da B3; b3_pode_buscar segura as repetições.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { atualizar, type Fechamento } from './regras.ts';

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const chamar = async <T>(f: string, p: Record<string, unknown> = {}) => {
    const { data, error } = await db.rpc(f, p);
    if (error) throw new Error(error.message);
    return data as T;
  };
  try {
    if (!(await chamar<boolean>('b3_pode_buscar'))) return Response.json({ aguarde: true }, { status: 429 });
    const dias = await atualizar({
      gravar: (f: Fechamento[]) => chamar('gravar_fechamentos', { p_fechamentos: f }),
      baixar: async (nome) => {
        const r = await fetch(`https://www.b3.com.br/pesquisapregao/download?filelist=${nome}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30_000) });
        if (!r.ok) throw new Error(`B3 respondeu ${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      },
    });
    await chamar('b3_terminou', { p_erro: null });
    return Response.json({ dias });
  } catch (e) {
    console.error('b3', e);
    await chamar('b3_terminou', { p_erro: String((e as Error).message) }).catch(() => undefined);
    return Response.json({ erro: 'Falha ao buscar a B3.' }, { status: 500 });
  }
});
