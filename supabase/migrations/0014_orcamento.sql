-- Orçamento do rebanho: quem vê o Caixa vê, só o Gestor muda. O realizado por mês vem do
-- robô, com o mesmo acesso dos lotes. Rode depois do 0013. Só acrescenta; nada é apagado.

alter table registro drop constraint registro_colecao_check;
alter table registro add constraint registro_colecao_check check (colecao in (
  'oportunidades', 'mapas', 'animais', 'negociacoes', 'gtas', 'desembarques', 'cotacoes',
  'parceiros', 'condicoesPagamento', 'responsaveis', 'locaisRecepcao', 'auditoria',
  'posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque', 'fechamentosB3', 'solicitacoes',
  'orcamentos', 'rebanho'));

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
    when 'posicoes', 'travas', 'solicitacoes' then return nivel('travas') = 2;
    when 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque', 'rebanho' then return nivel('lotes') = 2;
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
    else return false;  -- fechamentosB3: só o robô; orcamentos: só o Gestor, já liberado acima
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
  if nivel('travas') = 0 then esconde := esconde || '{posicoes,travas,fechamentosB3,solicitacoes}'; end if;
  if nivel('lotes') = 0 then esconde := esconde || '{lotes,lotesMultbovinos,embarques,avisosEmbarque}'; end if;
  if nivel('caixa') = 0 then esconde := esconde || '{orcamentos,rebanho}'; end if;
  return query
    select r.colecao, r.id,
           case when r.colecao = 'parceiros' and not ve_banco then r.dados - '{cpfCnpj,banco,testemunha1,testemunha2}'::text[] else r.dados end,
           r.rev, r.excluido
    from registro r
    where r.rev > p_desde and r.colecao <> all (esconde)
    order by r.rev limit least(greatest(p_limite, 1), 1000);
end $$;
