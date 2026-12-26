// Função do Supabase (Deno). Publicar: supabase functions deploy usuarios
// A chave de serviço fica só aqui, no servidor; nunca vai para o app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { atender, ErroPedido, type Servico } from './regras.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const { data: login } = await db.auth.getUser(token);
    if (!login.user) throw new ErroPedido('Entre de novo no aplicativo.', 401);
    const { data: quem } = await db.from('usuario').select('id, administrador, ativo, perfis').eq('id', login.user.id).maybeSingle();

    const ok = <T extends { error: { message: string } | null }>(r: T): T => {
      if (r.error) throw new ErroPedido(/already been registered/i.test(r.error.message) ? 'Já existe um usuário com este e-mail.' : r.error.message);
      return r;
    };
    const servico: Servico = {
      ehAdministrador: async (id) => ok(await db.from('usuario').select('administrador').eq('id', id).maybeSingle()).data?.administrador ?? null,
      criarLogin: async (email, password) => ok(await db.auth.admin.createUser({ email, password, email_confirm: true })).data.user!.id,
      apagarLogin: async (id) => void ok(await db.auth.admin.deleteUser(id)),
      mudarSenha: async (id, password) => void ok(await db.auth.admin.updateUserById(id, { password })),
      bloquear: async (id, b) => void ok(await db.auth.admin.updateUserById(id, { ban_duration: b ? '876000h' : 'none' })),
      inserirFicha: async (id, f) => void ok(await db.from('usuario').insert({ id, ...f })),
      alterarFicha: async (id, f) => void ok(await db.from('usuario').update(f).eq('id', id)),
    };
    return resposta(await atender(await req.json(), quem, servico));
  } catch (e) {
    return e instanceof ErroPedido ? resposta({ erro: e.message }, e.status) : resposta({ erro: 'Falha no servidor.' }, 500);
  }
});
