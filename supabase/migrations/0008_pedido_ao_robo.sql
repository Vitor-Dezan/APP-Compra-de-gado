-- O botão "Atualizar pelo Multbovinos" deixa um pedido aqui; o robô, no computador
-- da fazenda, olha se há pedido, busca o relatório e conta como foi. Rode depois do 0007.

create table robo (
  id text primary key,
  chave_sha256 text,                 -- só a impressão digital da chave do robô, nunca a chave
  situacao text not null default 'parado' check (situacao in ('parado', 'pedido', 'buscando', 'enviando', 'pronto', 'erro')),
  mensagem text,
  pedido_em timestamptz,
  pedido_por uuid references usuario(id),
  terminou_em timestamptz,
  visto_em timestamptz               -- última vez que o computador do robô deu sinal
);
insert into robo (id) values ('multbovinos');
alter table robo enable row level security;
revoke all on robo from public, anon, authenticated;

create function situacao_robo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not usuario_ativo() then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  return (select jsonb_build_object('situacao', r.situacao, 'mensagem', r.mensagem, 'pedidoEm', r.pedido_em, 'terminouEm', r.terminou_em,
    'quem', u.nome, 'ligado', coalesce(r.visto_em > now() - interval '90 seconds', false))
    from robo r left join usuario u on u.id = r.pedido_por where r.id = 'multbovinos');
end $$;

create function pedir_relatorio() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not tem_perfil('financeiro') then raise exception 'Seu perfil não pode atualizar os lotes.' using errcode = '42501'; end if;
  -- dois cliques, ou duas pessoas, viram um pedido só; se o computador caiu no meio, vale pedir de novo
  update robo set situacao = 'pedido', mensagem = null, pedido_em = now(), pedido_por = auth.uid(), terminou_em = null
    where id = 'multbovinos' and (situacao in ('parado', 'pronto', 'erro')
      or (situacao in ('buscando', 'enviando') and visto_em < now() - interval '90 seconds'));
  return situacao_robo();
end $$;

-- chamada pelo computador do robô, com a chave dele: só enxerga e muda este pedido
create function robo_avisar(p_chave text, p_situacao text default null, p_mensagem text default null) returns text
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  update robo set visto_em = now(),
      situacao = coalesce(p_situacao, situacao),
      mensagem = case when p_situacao is null then mensagem else left(p_mensagem, 300) end,
      terminou_em = case when p_situacao in ('pronto', 'erro') then now() else terminou_em end
    where id = 'multbovinos' and chave_sha256 = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex')
    returning situacao into s;
  if s is null then raise exception 'Chave do robô inválida.' using errcode = '42501'; end if;
  return s;
end $$;

revoke execute on function situacao_robo(), pedir_relatorio(), robo_avisar(text, text, text) from public, anon, authenticated;
grant execute on function situacao_robo(), pedir_relatorio() to authenticated;
grant execute on function robo_avisar(text, text, text) to anon;
