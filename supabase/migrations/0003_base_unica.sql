-- Base única: todos os aparelhos enviam e recebem os mesmos registros.
-- Rode depois do 0002. O app grava primeiro no aparelho (curral sem internet) e
-- troca registros inteiros com esta tabela, só pelas duas funções abaixo.

create sequence registro_rev_seq;

create table registro (
  colecao text not null check (colecao in (
    'oportunidades', 'mapas', 'animais', 'negociacoes', 'gtas', 'desembarques', 'cotacoes',
    'parceiros', 'condicoesPagamento', 'responsaveis', 'auditoria')),
  id text not null check (length(id) between 1 and 100),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) < 1000000),
  rev bigint not null default nextval('registro_rev_seq'),
  excluido boolean not null default false,
  alterado_em timestamptz not null default now(),
  alterado_por uuid default auth.uid(),
  primary key (colecao, id)
);
create unique index registro_rev on registro (rev);
create unique index registro_numero_oportunidade on registro (((dados ->> 'numero')::int)) where colecao = 'oportunidades';

-- versão anterior de tudo o que muda (quem, quando, como estava)
create table registro_historico (
  seq bigserial primary key,
  colecao text not null, id text not null, rev bigint not null,
  dados jsonb not null, excluido boolean not null,
  trocado_em timestamptz not null default now(), trocado_por uuid default auth.uid()
);
create index registro_historico_id on registro_historico (colecao, id);

-- ninguém lê nem grava direto: só pelas funções
alter table registro enable row level security;
alter table registro_historico enable row level security;
revoke all on registro, registro_historico from anon, authenticated;
revoke all on sequence registro_rev_seq, registro_historico_seq_seq from anon, authenticated;
create policy leitura on registro_historico for select using (tem_perfil('gestor'));
grant select on registro_historico to authenticated;

-- campos de primeiro nível que mudaram
create or replace function campos_alterados(a jsonb, b jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(k), '{}') from (
    select jsonb_object_keys(coalesce(a, '{}') || coalesce(b, '{}')) k) x
  where (a -> k) is distinct from (b -> k);
$$;

-- quem pode gravar o quê (as mesmas regras das telas)
create or replace function pode_gravar(p_colecao text, p_antes jsonb, p_depois jsonb, p_excluir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  mudou text[] := campos_alterados(p_antes, p_depois);
  carimbo text[] := '{alteradoEm,alteradoPor}';
begin
  if not usuario_ativo() then return false; end if;
  if tem_perfil('gestor') then return p_colecao <> 'auditoria' or (p_antes is null and not p_excluir); end if;
  if p_excluir and p_colecao <> 'gtas' then return false; end if;
  case p_colecao
    when 'auditoria' then return p_antes is null;
    when 'cotacoes' then return true;
    when 'parceiros', 'condicoesPagamento', 'responsaveis' then return tem_perfil('financeiro') or tem_perfil('originador');
    when 'mapas', 'animais' then return tem_perfil('balanceiro');
    when 'gtas' then return tem_perfil('financeiro');
    when 'desembarques' then return tem_perfil('recepcao') and p_antes is null;  -- corrigir é só do Gestor
    when 'negociacoes' then
      return tem_perfil('originador') or (tem_perfil('financeiro') and p_antes is not null
        and mudou <@ (carimbo || '{dataPagamento,observacoesFinanceiro,dataPagamentoComissao,parcelas}'));
    when 'oportunidades' then
      if 'aprovacaoGestor' = any(mudou) then return false; end if;
      if p_antes ->> 'status' = 'compra_finalizada' then return false; end if;  -- reabrir é só do Gestor
      if tem_perfil('originador') or (tem_perfil('financeiro') and p_antes is not null) then return true; end if;
      if p_antes is null then return false; end if;
      -- a pesagem ajusta as linhas; o desembarque só muda a situação
      return (tem_perfil('balanceiro') and mudou <@ (carimbo || '{itens,status,previstoPorCategoria}'))
          or (tem_perfil('recepcao') and mudou <@ (carimbo || '{status}'));
    else return false;
  end case;
end $$;

/*
 * Envia registros: [{colecao, id, dados, excluido, rev}] (rev = versão que o
 * aparelho conhecia; null = novo). Resposta por item, na mesma ordem:
 *   ok        gravou (dados volta porque o nº da oportunidade pode ter mudado)
 *   conflito  outro aparelho gravou antes: o app baixa, junta e manda de novo
 *   negado    o perfil não permite
 */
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
    elsif found and atual.excluido then
      -- excluído por outro aparelho: a exclusão vale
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

-- Recebe o que mudou depois da versão informada. Dados bancários, CPF e
-- testemunhas só vão para quem trabalha com a negociação ou o pagamento.
create or replace function baixar_registros(p_desde bigint, p_limite int default 500)
returns table (colecao text, id text, dados jsonb, rev bigint, excluido boolean)
language plpgsql stable security definer set search_path = public as $$
declare ve_banco boolean := tem_perfil('originador') or tem_perfil('financeiro');
begin
  if not usuario_ativo() then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  return query
    select r.colecao, r.id,
           case when r.colecao = 'parceiros' and not ve_banco then r.dados - '{cpfCnpj,banco,testemunha1,testemunha2}'::text[] else r.dados end,
           r.rev, r.excluido
    from registro r
    where r.rev > p_desde and r.colecao <> 'auditoria'
    order by r.rev limit least(greatest(p_limite, 1), 1000);
end $$;

revoke execute on function campos_alterados(jsonb, jsonb), pode_gravar(text, jsonb, jsonb, boolean),
  enviar_registros(jsonb), baixar_registros(bigint, int) from public, anon;
revoke execute on function pode_gravar(text, jsonb, jsonb, boolean) from authenticated;
grant execute on function enviar_registros(jsonb), baixar_registros(bigint, int) to authenticated;

-- cadastros que já estavam no banco
insert into registro (colecao, id, dados)
  select 'parceiros', numero_bp, jsonb_strip_nulls(jsonb_build_object('numeroBP', numero_bp, 'nome', nome,
    'cpfCnpj', cpf_cnpj, 'tipos', to_jsonb(tipos), 'uf', uf, 'origem', origem, 'atualizadoEm', atualizado_em)) from parceiro_bp;
insert into registro (colecao, id, dados)
  select 'condicoesPagamento', codigo, jsonb_build_object('codigo', codigo, 'descricao', descricao, 'parcelasDias', to_jsonb(parcelas_dias), 'origem', origem) from condicao_pagamento;
insert into registro (colecao, id, dados)
  select 'responsaveis', id::text, jsonb_build_object('id', id, 'nome', nome) from responsavel_tecnico;

-- anexos: arquivo fechado, só para quem tem login ativo
insert into storage.buckets (id, name, public, file_size_limit) values ('anexos', 'anexos', false, 20971520) on conflict (id) do nothing;
create policy anexos_ler on storage.objects for select to authenticated using (bucket_id = 'anexos' and public.usuario_ativo());
create policy anexos_enviar on storage.objects for insert to authenticated with check (bucket_id = 'anexos' and public.usuario_ativo());
