-- Registro arquivado ou excluído pode voltar quando é importado de novo por um
-- aparelho que já recebeu a exclusão. Rode depois do 0006.

create or replace function enviar_registros(p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  it jsonb; atual registro; d jsonb; n int; r bigint; saida jsonb := '[]';
  excluir boolean; res jsonb;
begin
  if not usuario_ativo() then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 500 then raise exception 'Envio inválido.'; end if;
  -- um envio por vez: as versões ficam visíveis em ordem e ninguém pula registro
  perform pg_advisory_xact_lock(780045);
  for it in select value from jsonb_array_elements(p_itens) loop
    excluir := coalesce((it ->> 'excluido')::boolean, false);
    d := it -> 'dados';
    select * into atual from registro where colecao = it ->> 'colecao' and id = it ->> 'id';
    if found and atual.colecao = 'auditoria' then
      res := jsonb_build_object('situacao', 'ok', 'rev', atual.rev, 'dados', atual.dados);
    elsif found and atual.excluido and (excluir or atual.rev is distinct from (it ->> 'rev')::bigint) then
      -- excluído por outro aparelho: a exclusão vale. Só volta quando quem envia
      -- já sabia da exclusão (ex.: importou a planilha de novo depois de arquivar)
      res := jsonb_build_object('situacao', case when excluir then 'ok' else 'conflito' end, 'rev', atual.rev, 'dados', atual.dados);
    elsif found and atual.rev is distinct from (it ->> 'rev')::bigint then
      res := jsonb_build_object('situacao', 'conflito');
    elsif not found and excluir then
      res := jsonb_build_object('situacao', 'ok', 'rev', 0, 'dados', '{}'::jsonb);
    elsif not pode_gravar(it ->> 'colecao', atual.dados, case when excluir then atual.dados else d end, excluir) then
      res := jsonb_build_object('situacao', 'negado');
    else
      if excluir then d := atual.dados; end if;
      if it ->> 'colecao' = 'oportunidades' and (atual.id is null) then
        -- dois aparelhos sem internet podem ter usado o mesmo número: o segundo recebe o próximo livre
        n := (d ->> 'numero')::int;
        if n is null or exists (select 1 from registro where colecao = 'oportunidades' and (dados ->> 'numero')::int = n) then
          select greatest(max((dados ->> 'numero')::int), 1044) + 1 into n from registro where colecao = 'oportunidades';
          d := jsonb_set(d, '{numero}', to_jsonb(coalesce(n, 1045)));
        end if;
      elsif it ->> 'colecao' = 'oportunidades' then
        d := jsonb_set(d, '{numero}', atual.dados -> 'numero');  -- o número não muda depois de criado
      end if;
      r := nextval('registro_rev_seq');
      if atual.id is null then
        insert into registro (colecao, id, dados, rev) values (it ->> 'colecao', it ->> 'id', d, r);
      else
        insert into registro_historico (colecao, id, rev, dados, excluido)
          values (atual.colecao, atual.id, atual.rev, atual.dados, atual.excluido);
        update registro set dados = d, rev = r, excluido = excluir, alterado_em = now(), alterado_por = auth.uid()
          where colecao = atual.colecao and id = atual.id;
      end if;
      res := jsonb_build_object('situacao', 'ok', 'rev', r, 'dados', d);
    end if;
    saida := saida || jsonb_build_array(res);
  end loop;
  return saida;
end $$;
