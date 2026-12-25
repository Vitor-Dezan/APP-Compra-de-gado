-- Login e administração dos usuários + proteção de todas as tabelas.
-- Rode depois do 0001. Antes de usar, desligue o cadastro livre no Supabase:
-- Authentication → Sign In / Providers → "Allow new users to sign up" = OFF.

alter table usuario
  add column email text not null default '',
  add column administrador boolean not null default false,  -- cria e bloqueia acessos
  add column trocar_senha boolean not null default true,    -- senha provisória
  add column criado_em timestamptz not null default now(),
  add column alterado_por uuid;                             -- quem criou/alterou (vai para o log)

create or replace function usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuario where id = auth.uid() and ativo);
$$;

create or replace function eh_administrador() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuario where id = auth.uid() and ativo and administrador);
$$;

-- o próprio usuário avisa que trocou a senha provisória
create or replace function senha_trocada() returns void
language sql security definer set search_path = public as $$
  update usuario set trocar_senha = false where id = auth.uid();
$$;
revoke execute on function senha_trocada() from public;
grant execute on function senha_trocada() to authenticated;

-- Primeiro administrador: crie o usuário em Authentication → Users e rode aqui no
-- SQL Editor:  select tornar_administrador('email@empresa.com.br', 'Nome');
create or replace function tornar_administrador(p_email text, p_nome text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then raise exception 'Crie primeiro o usuário % em Authentication → Users.', p_email; end if;
  insert into usuario (id, nome, email, perfis, administrador, trocar_senha)
  values (v_id, p_nome, lower(p_email), '{gestor}', true, false)
  on conflict (id) do update set administrador = true, ativo = true;
end $$;
revoke execute on function tornar_administrador(text, text) from public;
do $$ begin
  revoke execute on function tornar_administrador(text, text) from anon, authenticated;
end $$;

-- nunca fica sem administrador
create or replace function protege_ultimo_administrador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.administrador and old.ativo
     and (tg_op = 'DELETE' or not (new.administrador and new.ativo))
     and not exists (select 1 from usuario where id <> old.id and administrador and ativo) then
    raise exception 'Precisa existir pelo menos um administrador ativo.';
  end if;
  return coalesce(new, old);
end $$;
create trigger usuario_ultimo_admin before update or delete on usuario
  for each row execute function protege_ultimo_administrador();

alter function audita() set search_path = public;
create trigger aud_usuario after insert or update or delete on usuario for each row execute function audita();

-- proteção: toda tabela fechada; sem login ativo não se lê nada
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon', t);
    if t not in ('usuario', 'auditoria')
       and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'leitura') then
      execute format('create policy leitura on %I for select using (usuario_ativo())', t);
    end if;
  end loop;
end $$;

-- usuário: cada um vê o próprio; o administrador vê todos. Ninguém grava direto:
-- só a função "usuarios" (supabase/functions), que confere o administrador.
create policy leitura on usuario for select using (id = auth.uid() or eh_administrador());
create policy leitura on auditoria for select using (tem_perfil('gestor'));

-- escrita nas tabelas que ainda não tinham regra
create policy escrita on parceiro_bp for all using (tem_perfil('financeiro')) with check (tem_perfil('financeiro'));
create policy escrita on condicao_pagamento for all using (tem_perfil('financeiro')) with check (tem_perfil('financeiro'));
create policy escrita on parcela for all using (tem_perfil('originador')) with check (tem_perfil('originador'));
create policy escrita on ocorrencia_desembarque for all using (tem_perfil('recepcao')) with check (tem_perfil('recepcao'));

-- a view respeita as regras de quem consulta
alter view gta_desembarque_pendente set (security_invoker = true);
revoke all on gta_desembarque_pendente from anon;

-- O Supabase não expõe tabelas novas sozinho: libera só para quem tem login (as
-- regras acima decidem as linhas) e para a função do servidor. "anon" fica sem nada.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on usuario, auditoria from authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all sequences in schema public from anon;
