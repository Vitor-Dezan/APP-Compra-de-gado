-- Acesso por aba (não vê, só vê, vê e mexe), os cargos de fazenda e os fechamentos
-- da B3 que o robô traz. Rode depois do 0009. Só acrescenta; nada é apagado.

alter type perfil add value if not exists 'gestor_fazenda';
alter type perfil add value if not exists 'administrativo_fazenda';

-- o que muda do padrão do cargo, por pessoa: {"gta": 1, "lotes": 2}
alter table usuario add column acessos jsonb not null default '{}' check (jsonb_typeof(acessos) = 'object');

alter table registro drop constraint registro_colecao_check;
alter table registro add constraint registro_colecao_check check (colecao in (
  'oportunidades', 'mapas', 'animais', 'negociacoes', 'gtas', 'desembarques', 'cotacoes',
  'parceiros', 'condicoesPagamento', 'responsaveis', 'locaisRecepcao', 'auditoria',
  'posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque', 'fechamentosB3'));

-- mesma tabela de app/src/dominio/acessos.ts (um teste confere). Ordem: calculadora,
-- oportunidade, pesagem, negociacao, financeiro, gta, pedido, desembarque, baias, cadastros, lotes, travas, caixa
create function nivel_do_cargo(p_cargo text, p_processo text) returns int
language sql immutable set search_path = public as $$
  select coalesce(substr(case p_cargo
      when 'originador' then '2212211112000'
      when 'balanceiro' then '2121011111000'
      when 'recepcao' then '2111011221000'
      when 'financeiro' then '2111222122221'
      when 'gestor_fazenda' then '1121021221000'
      when 'administrativo_fazenda' then '1111021221000'
      when 'gestor' then '2222222222221' end,
    array_position(array['calculadora', 'oportunidade', 'pesagem', 'negociacao', 'financeiro', 'gta', 'pedido',
      'desembarque', 'baias', 'cadastros', 'lotes', 'travas', 'caixa'], p_processo), 1)::int, 0);
$$;

-- 0 = não vê, 1 = só vê, 2 = vê e mexe, para quem está logado
create function nivel(p_processo text) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  u usuario;
  n int;
begin
  select * into u from usuario where id = auth.uid() and ativo;
  if not found then return 0; end if;
  if 'gestor' = any(u.perfis::text[]) then return 2; end if;
  n := coalesce((u.acessos ->> p_processo)::int, (select max(nivel_do_cargo(c, p_processo)) from unnest(u.perfis::text[]) c), 0);
  if n > 0 then return n; end if;
  -- uma tela que usa os dados da outra leva junto o "só vê" dela
  return case
    when p_processo = 'financeiro' and nivel('cadastros') = 2 then 1
    when p_processo = 'travas' and nivel('caixa') > 0 then 1
    when p_processo = 'lotes' and nivel('travas') > 0 then 1
    else 0 end;
end $$;
revoke execute on function nivel_do_cargo(text, text), nivel(text) from public, anon, authenticated;

create or replace function pode_gravar(p_colecao text, p_antes jsonb, p_depois jsonb, p_excluir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  mudou text[] := campos_alterados(p_antes, p_depois);
  pode text[] := '{alteradoEm,alteradoPor}';
begin
  if not usuario_ativo() then return false; end if;
  if tem_perfil('gestor') then return p_colecao <> 'auditoria' or (p_antes is null and not p_excluir); end if;
  if p_excluir and p_colecao not in ('gtas', 'posicoes', 'travas', 'lotes', 'avisosEmbarque') then return false; end if;
  case p_colecao
    when 'auditoria' then return p_antes is null;
    -- criar a oportunidade liga nela o cálculo
    when 'cotacoes' then return nivel('calculadora') = 2 or (nivel('oportunidade') = 2 and p_antes is not null and mudou <@ (pode || '{oportunidadeId,fornecedorBP}'));
    when 'parceiros', 'condicoesPagamento', 'responsaveis' then return nivel('cadastros') = 2;
    when 'locaisRecepcao' then return nivel('baias') = 2;
    when 'mapas', 'animais' then return nivel('pesagem') = 2;
    when 'gtas' then return nivel('gta') = 2;
    when 'posicoes', 'travas' then return nivel('travas') = 2;
    when 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque' then return nivel('lotes') = 2;
    when 'desembarques' then return nivel('desembarque') = 2 and p_antes is null;  -- corrigir é só do Gestor
    when 'negociacoes' then
      return nivel('negociacao') = 2 or (nivel('financeiro') = 2 and p_antes is not null
        and mudou <@ (pode || '{dataPagamento,observacoesFinanceiro,dataPagamentoComissao,parcelas}'));
    when 'oportunidades' then
      if 'aprovacaoGestor' = any(mudou) then return false; end if;
      if p_antes ->> 'status' = 'compra_finalizada' then return false; end if;  -- reabrir é só do Gestor
      if nivel('oportunidade') = 2 then return true; end if;
      if p_antes is null then return false; end if;
      -- as outras etapas só mudam na oportunidade o que é delas
      if nivel('pesagem') = 2 then pode := pode || '{itens,status,previstoPorCategoria}'; end if;
      if nivel('pedido') = 2 then pode := pode || '{numeroPedidoSAP,status,finalizadaEm,finalizadaPor}'; end if;
      if nivel('negociacao') = 2 or nivel('gta') = 2 or nivel('desembarque') = 2 then pode := pode || '{status}'; end if;
      return array_length(pode, 1) > 2 and mudou <@ pode;
    else return false;  -- fechamentosB3: só o robô
  end case;
end $$;

create or replace function baixar_registros(p_desde bigint, p_limite int default 500)
returns table (colecao text, id text, dados jsonb, rev bigint, excluido boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  esconde text[] := '{auditoria}';
  ve_banco boolean := nivel('financeiro') > 0;
begin
  if not usuario_ativo() then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  if nivel('calculadora') = 0 then esconde := esconde || '{cotacoes}'; end if;
  if nivel('travas') = 0 then esconde := esconde || '{posicoes,travas,fechamentosB3}'; end if;
  if nivel('lotes') = 0 then esconde := esconde || '{lotes,lotesMultbovinos,embarques,avisosEmbarque}'; end if;
  return query
    select r.colecao, r.id,
           case when r.colecao = 'parceiros' and not ve_banco then r.dados - '{cpfCnpj,banco,testemunha1,testemunha2}'::text[] else r.dados end,
           r.rev, r.excluido
    from registro r
    where r.rev > p_desde and r.colecao <> all (esconde)
    order by r.rev limit least(greatest(p_limite, 1), 1000);
end $$;

create or replace function pedir_relatorio() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if nivel('lotes') < 2 then raise exception 'Seu perfil não pode atualizar os lotes.' using errcode = '42501'; end if;
  update robo set situacao = 'pedido', mensagem = null, pedido_em = now(), pedido_por = auth.uid(), terminou_em = null
    where id = 'multbovinos' and (situacao in ('parado', 'pronto', 'erro')
      or (situacao in ('buscando', 'enviando') and visto_em < now() - interval '90 seconds'));
  return situacao_robo();
end $$;

/*
 * Fechamentos da B3, enviados pelo robô com a chave dele: [{"data": "2026-12-30",
 * "contratos": {"BGIF27": {"ultimo", "ajuste", "minimo", "maximo"}}}]. Devolve {desde, tem}:
 * o começo do acumulador ou da fence mais antigos ainda em andamento (até um ano atrás) e
 * os dias já guardados, para o robô saber o que falta. Só mexe nesta coleção.
 */
create function robo_fechamento(p_chave text, p_fechamentos jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f jsonb; d jsonb; atual registro; v_desde text;
begin
  if not exists (select 1 from robo where id = 'multbovinos' and chave_sha256 = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex')) then
    raise exception 'Chave do robô inválida.' using errcode = '42501';
  end if;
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
revoke execute on function robo_fechamento(text, jsonb) from public, anon, authenticated;
grant execute on function robo_fechamento(text, jsonb) to anon;
