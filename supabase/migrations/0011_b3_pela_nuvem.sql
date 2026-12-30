-- Fechamento da B3 pela nuvem: o relógio do banco chama a função "b3" toda noite, sem
-- depender de computador ligado. Rode depois do 0010 e publique a função antes.

-- a mesma gravação de antes, agora para o robô do computador e para a função da nuvem
create function gravar_fechamentos(p_fechamentos jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f jsonb; d jsonb; atual registro; v_desde text;
begin
  if jsonb_typeof(p_fechamentos) <> 'array' or jsonb_array_length(p_fechamentos) > 60 then raise exception 'Envio inválido.'; end if;
  perform pg_advisory_xact_lock(780045);
  for f in select value from jsonb_array_elements(p_fechamentos) loop
    if coalesce(f ->> 'data', '') !~ '^20\d\d-\d\d-\d\d$' or coalesce(jsonb_typeof(f -> 'contratos'), '') <> 'object' then raise exception 'Fechamento inválido.'; end if;
    d := jsonb_build_object('id', f ->> 'data', 'contratos', f -> 'contratos');
    select * into atual from registro where colecao = 'fechamentosB3' and id = f ->> 'data';
    if not found then
      insert into registro (colecao, id, dados) values ('fechamentosB3', f ->> 'data', d);
    elsif atual.dados <> d then
      insert into registro_historico (colecao, id, rev, dados, excluido) values (atual.colecao, atual.id, atual.rev, atual.dados, atual.excluido);
      update registro set dados = d, rev = nextval('registro_rev_seq'), excluido = false, alterado_em = now() where colecao = 'fechamentosB3' and id = atual.id;
    end if;
  end loop;
  select greatest(least(min(coalesce(r.dados ->> 'inicio', r.dados ->> 'data')), '2026-12-28'), (current_date - 365)::text) into v_desde
    from registro r where r.colecao = 'travas' and not r.excluido and r.dados ->> 'mesVencimento' >= to_char(current_date, 'YYYY-MM')
      and ((r.dados ->> 'ferramenta' = 'acumulador' and r.dados ? 'porDia') or (r.dados ->> 'ferramenta' = 'knockin' and r.dados ? 'barreira'));
  return jsonb_build_object('desde', v_desde, 'tem', coalesce((select jsonb_agg(r.id order by r.id) from registro r
    where r.colecao = 'fechamentosB3' and not r.excluido and r.id >= v_desde), '[]'));
end $$;

create or replace function robo_fechamento(p_chave text, p_fechamentos jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from robo where id = 'multbovinos' and chave_sha256 = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex')) then
    raise exception 'Chave do robô inválida.' using errcode = '42501';
  end if;
  return gravar_fechamentos(p_fechamentos);
end $$;

insert into robo (id) values ('b3');

-- a função pode ser chamada por qualquer um, então busca no máximo uma vez a cada 10 minutos
create function b3_pode_buscar() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update robo set visto_em = now(), situacao = 'buscando' where id = 'b3' and (visto_em is null or visto_em < now() - interval '10 minutes');
  return found;
end $$;

create function b3_terminou(p_erro text) returns void
language sql security definer set search_path = public as $$
  update robo set situacao = case when p_erro is null then 'pronto' else 'erro' end, mensagem = left(p_erro, 300), terminou_em = now() where id = 'b3';
$$;

revoke execute on function gravar_fechamentos(jsonb), b3_pode_buscar(), b3_terminou(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function gravar_fechamentos(jsonb), b3_pode_buscar(), b3_terminou(text) to service_role;
  end if;
  -- só no Supabase: de meia em meia hora das 19h às 23h30 de Brasília, e às 8h para o que saiu tarde
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('b3-noite', '*/30 22,23,0,1,2 * * *', $c$select net.http_post(url := 'https://bxpvocanzsddargsaocy.supabase.co/functions/v1/b3', timeout_milliseconds := 60000)$c$);
    perform cron.schedule('b3-manha', '0 11 * * *', $c$select net.http_post(url := 'https://bxpvocanzsddargsaocy.supabase.co/functions/v1/b3', timeout_milliseconds := 60000)$c$);
  end if;
end $$;
