-- Histórico da B3 desde a contratação: a conta do acumulador e da barreira começa na data da
-- negociação, então a busca volta até a trava mais antiga, mesmo antes de alguém preencher o
-- gatilho, e por um mês depois do vencimento. Rode depois do 0012.
create or replace function gravar_fechamentos(p_fechamentos jsonb default '[]') returns jsonb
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
    from registro r where r.colecao = 'travas' and not r.excluido and r.dados ->> 'mesVencimento' >= to_char(current_date - interval '1 month', 'YYYY-MM')
      and r.dados ->> 'ferramenta' in ('acumulador', 'knockin');
  return jsonb_build_object('desde', v_desde, 'tem', coalesce((select jsonb_agg(r.id order by r.id) from registro r
    where r.colecao = 'fechamentosB3' and not r.excluido and r.id >= v_desde), '[]'));
end $$;
