-- Embarques registrados no Multbovinos (planejado x realizado) e avisos de dia de
-- embarque, para a plataforma de venda. Rode depois do 0008. Só acrescenta; nada é apagado.

alter table registro drop constraint registro_colecao_check;
alter table registro add constraint registro_colecao_check check (colecao in (
  'oportunidades', 'mapas', 'animais', 'negociacoes', 'gtas', 'desembarques', 'cotacoes',
  'parceiros', 'condicoesPagamento', 'responsaveis', 'locaisRecepcao', 'auditoria',
  'posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque'));

create or replace function pode_gravar(p_colecao text, p_antes jsonb, p_depois jsonb, p_excluir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  mudou text[] := campos_alterados(p_antes, p_depois);
  carimbo text[] := '{alteradoEm,alteradoPor}';
begin
  if not usuario_ativo() then return false; end if;
  if tem_perfil('gestor') then return p_colecao <> 'auditoria' or (p_antes is null and not p_excluir); end if;
  if p_excluir and p_colecao not in ('gtas', 'posicoes', 'travas', 'lotes', 'avisosEmbarque') then return false; end if;
  case p_colecao
    when 'auditoria' then return p_antes is null;
    when 'cotacoes' then return true;
    when 'parceiros', 'condicoesPagamento', 'responsaveis' then return tem_perfil('financeiro') or tem_perfil('originador');
    when 'locaisRecepcao' then return tem_perfil('recepcao') or tem_perfil('financeiro');
    when 'mapas', 'animais' then return tem_perfil('balanceiro');
    when 'gtas', 'posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque' then return tem_perfil('financeiro');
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

create or replace function baixar_registros(p_desde bigint, p_limite int default 500)
returns table (colecao text, id text, dados jsonb, rev bigint, excluido boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  ve_banco boolean := tem_perfil('originador') or tem_perfil('financeiro');
  ve_venda boolean := tem_perfil('financeiro');
begin
  if not usuario_ativo() then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  return query
    select r.colecao, r.id,
           case when r.colecao = 'parceiros' and not ve_banco then r.dados - '{cpfCnpj,banco,testemunha1,testemunha2}'::text[] else r.dados end,
           r.rev, r.excluido
    from registro r
    where r.rev > p_desde and r.colecao <> 'auditoria'
      -- travas, preços de venda e margem: só Gestor e Financeiro
      and (ve_venda or r.colecao not in ('posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque'))
    order by r.rev limit least(greatest(p_limite, 1), 1000);
end $$;
