-- App Compra de Gado — Pecuária Jotabasso
-- Modelo inicial (Supabase / Postgres). Rode no SQL Editor do projeto Supabase.
-- Data, hora e usuário são gravados pelo banco (default now() / auth.uid()).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- usuários e perfis
create type perfil as enum ('originador', 'balanceiro', 'recepcao', 'gestor', 'financeiro');

create table usuario (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  perfis perfil[] not null default '{}',
  ativo boolean not null default true
);

create or replace function tem_perfil(p perfil) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuario u
    where u.id = auth.uid() and u.ativo and (p = any(u.perfis) or 'gestor' = any(u.perfis))
  );
$$;

-- ---------------------------------------------------------------- cadastros (importados do SAP)
create table parceiro_bp (
  numero_bp text primary key,
  nome text not null,
  cpf_cnpj text,
  tipos text[] not null default '{}',          -- fornecedor | corretor | transportador
  endereco text, municipio text, uf text,
  banco text, agencia text, conta text, titular text, cpf_cnpj_titular text,
  testemunha1_nome text, testemunha1_cpf text,
  testemunha2_nome text, testemunha2_cpf text,
  origem text not null default 'sap' check (origem in ('sap', 'pendente_sap')),
  atualizado_em timestamptz not null default now()
);

create table condicao_pagamento (
  codigo text primary key,
  descricao text not null,                     -- "30 DIAS"
  parcelas_dias int[] not null default '{30}',
  origem text not null default 'sap' check (origem in ('sap', 'pendente_sap'))
);

create table forma_pagamento (codigo text primary key, descricao text not null);

create table fazenda (
  id text primary key check (id in ('Verde', 'Serrinha', 'JB')),
  codigo_sap text, descricao text not null, uf text
);

create table categoria_gta (
  codigo text primary key, descricao text not null,
  sexo char(1) not null check (sexo in ('M', 'F')),
  idade_min_meses int not null, idade_max_meses int
);

create table raca (
  codigo text primary key, descricao text not null,
  raca_calculadora text not null check (raca_calculadora in ('Nelore', 'Cruzado', 'Angus'))
);

create table responsavel_tecnico (id uuid primary key default gen_random_uuid(), nome text not null);

-- premissas da calculadora, com histórico de versões (só o Gestor grava)
create table premissas_versao (
  id bigserial primary key,
  base jsonb not null,
  observacao text,
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id)
);

-- ---------------------------------------------------------------- oportunidade
create type status_compra as enum (
  'oportunidade_aberta', 'em_pesagem', 'pesagem_concluida', 'linhas_ajustadas',
  'compra_negociada', 'negociacao_aprovada', 'gta_vinculada', 'pedido_sap_informado',
  'desembarque_concluido', 'compra_finalizada', 'nao_negociada'
);

create sequence oportunidade_numero_seq start 1045;

create table oportunidade (
  id uuid primary key default gen_random_uuid(),
  numero int not null unique default nextval('oportunidade_numero_seq'),
  controle text not null default '',
  fornecedor_bp text not null references parceiro_bp(numero_bp),
  fazenda_id text not null references fazenda(id),
  corretor_bp text references parceiro_bp(numero_bp),
  transportador_bp text references parceiro_bp(numero_bp),
  responsavel_tecnico_id uuid references responsavel_tecnico(id),
  condicao_pagamento text references condicao_pagamento(codigo),
  forma_pagamento text references forma_pagamento(codigo),
  tipo_compra text not null default 'normal' check (tipo_compra in ('normal', 'boitel')),
  compra_negociada boolean,
  motivo_reprovacao text,
  comissao_total numeric(14,2),
  comissao_por_arroba numeric(10,4),
  frete_total numeric(14,2),
  outros_custos numeric(14,2),
  distancia_km numeric(10,1),
  preco_b3 numeric(10,2),
  status status_compra not null default 'oportunidade_aberta',
  numero_pedido_sap text check (numero_pedido_sap ~ '^45[0-9]{8}$'),
  premissas_versao_id bigint references premissas_versao(id),
  aprovado_gestor_em timestamptz, aprovado_gestor_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id),
  alterado_em timestamptz, alterado_por uuid references usuario(id)
);

create table item_oportunidade (
  id uuid primary key default gen_random_uuid(),
  oportunidade_id uuid not null references oportunidade(id) on delete cascade,
  categoria_gta text not null references categoria_gta(codigo),
  raca text not null references raca(codigo),
  castrado boolean not null default false,
  qualidade text check (qualidade in ('Excelente', 'Boa', 'Regular', 'Ruim')),
  quantidade int not null check (quantidade >= 0),
  carga int,
  rc numeric(5,4) not null default 0.5,
  peso_medio_estimado_kg numeric(8,2),
  valor_arroba_referencia numeric(10,2),
  valor_arroba_negociado numeric(10,2)
);

create table anexo (
  id uuid primary key default gen_random_uuid(),
  entidade text not null check (entidade in ('oportunidade', 'negociacao', 'desembarque')),
  entidade_id uuid not null,
  nome text not null, tipo_mime text not null, tamanho bigint not null,
  caminho text not null,                       -- Supabase Storage (aceita Excel, PDF, imagens)
  enviado_em timestamptz not null default now(),
  enviado_por uuid not null default auth.uid() references usuario(id)
);

-- ---------------------------------------------------------------- mapa de pesagem
create table mapa_pesagem (
  id uuid primary key,                         -- gerado no celular (offline)
  oportunidade_id uuid not null references oportunidade(id),
  concluido_em timestamptz,
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id)
);

create table animal_pesado (
  id uuid primary key,                         -- gerado no celular (offline)
  mapa_id uuid not null references mapa_pesagem(id) on delete cascade,
  id_usual text not null,
  categoria_gta text not null references categoria_gta(codigo),
  peso_vivo_kg numeric(7,2) not null check (peso_vivo_kg > 0),
  carga int not null default 1,
  observacao text,
  pesado_em timestamptz not null,              -- hora do celular no momento da pesagem
  pesado_por uuid not null references usuario(id),
  excluido boolean not null default false,
  sincronizado_em timestamptz not null default now()
);
create unique index animal_id_usual_unico on animal_pesado(mapa_id, id_usual) where not excluido;

-- ---------------------------------------------------------------- negociação
create table negociacao (
  id uuid primary key default gen_random_uuid(),
  oportunidade_id uuid not null unique references oportunidade(id),
  data_embarque date,
  observacoes text,
  boitel_tabela_preco text, boitel_quantidade_diarias int,
  boitel_dias_minimos_confinamento int, boitel_data_limite_saida date,
  observacoes_transportadora text,
  data_pagamento date,
  observacoes_financeiro text,
  data_pagamento_comissao date,
  aprovada_em timestamptz, aprovada_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id)
);

create table parcela (
  negociacao_id uuid not null references negociacao(id) on delete cascade,
  numero int not null, vencimento date not null, valor numeric(14,2) not null,
  primary key (negociacao_id, numero)
);

-- ---------------------------------------------------------------- GTA (sem aprovação: salvou, vinculou)
create table gta (
  id uuid primary key default gen_random_uuid(),
  negociacao_id uuid not null references negociacao(id),
  fazenda_id text not null references fazenda(id),
  fornecedor_bp text not null references parceiro_bp(numero_bp),
  endereco text, uf text not null,
  numero_gta text not null, serie text not null,
  especie text not null default 'BOVINO',
  meio_transporte text not null default 'Rodoviário',
  finalidade text not null default 'Engorda',
  data_emissao date not null, data_validade date not null,
  gta_devolucao text,
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id),
  unique (numero_gta, serie)
);

create table linha_gta (
  gta_id uuid not null references gta(id) on delete cascade,
  categoria_gta text not null references categoria_gta(codigo),
  machos int not null default 0 check (machos >= 0),
  femeas int not null default 0 check (femeas >= 0),
  primary key (gta_id, categoria_gta)
);

-- sexo × categoria: FEMEAS só fêmeas, MACHOS só machos (o AgriX aceitava errado)
create or replace function checa_sexo_linha_gta() returns trigger language plpgsql as $$
declare s char(1);
begin
  select sexo into s from categoria_gta where codigo = new.categoria_gta;
  if s = 'F' and new.machos > 0 then raise exception 'A categoria % só aceita fêmeas.', new.categoria_gta; end if;
  if s = 'M' and new.femeas > 0 then raise exception 'A categoria % só aceita machos.', new.categoria_gta; end if;
  return new;
end $$;
create trigger linha_gta_sexo before insert or update on linha_gta
  for each row execute function checa_sexo_linha_gta();

-- ---------------------------------------------------------------- desembarque
create table desembarque (
  id uuid primary key,                         -- gerado no celular (offline)
  gta_id uuid not null unique references gta(id),
  fazenda_id text not null references fazenda(id),
  tipo_destino text not null default 'Curral',
  destino text not null,
  lote_recepcao text,
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid() references usuario(id)
);

create table linha_desembarque (
  desembarque_id uuid not null references desembarque(id) on delete cascade,
  categoria_gta text not null references categoria_gta(codigo),
  vivos int not null check (vivos >= 0),
  mortos int not null default 0 check (mortos >= 0),
  faltantes int not null default 0 check (faltantes >= 0),
  excedentes int not null default 0 check (excedentes >= 0),
  primary key (desembarque_id, categoria_gta)
);

create table ocorrencia_desembarque (
  id uuid primary key default gen_random_uuid(),
  desembarque_id uuid not null references desembarque(id) on delete cascade,
  categoria_gta text not null references categoria_gta(codigo),
  tipo text not null check (tipo in ('condicao', 'sinistro')),
  descricao text not null, quantidade int not null default 1
);

-- GTAs com desembarque pendente (o app do curral lista só estas)
create view gta_desembarque_pendente as
  select g.* from gta g where not exists (select 1 from desembarque d where d.gta_id = g.id);

-- ---------------------------------------------------------------- auditoria
create table auditoria (
  id bigserial primary key,
  tabela text not null, registro_id text not null,
  acao text not null, antes jsonb, depois jsonb,
  em timestamptz not null default now(),
  por uuid default auth.uid()
);

create or replace function audita() returns trigger language plpgsql security definer as $$
begin
  insert into auditoria (tabela, registro_id, acao, antes, depois)
  values (tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', ''),
          lower(tg_op),
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create trigger aud_item after insert or update or delete on item_oportunidade for each row execute function audita();
create trigger aud_animal after insert or update or delete on animal_pesado for each row execute function audita();
create trigger aud_linha_desemb after insert or update or delete on linha_desembarque for each row execute function audita();
create trigger aud_premissas after insert on premissas_versao for each row execute function audita();
create trigger aud_oportunidade after update on oportunidade for each row execute function audita();

-- ---------------------------------------------------------------- segurança por perfil (RLS)
alter table oportunidade enable row level security;
alter table item_oportunidade enable row level security;
alter table mapa_pesagem enable row level security;
alter table animal_pesado enable row level security;
alter table negociacao enable row level security;
alter table gta enable row level security;
alter table linha_gta enable row level security;
alter table desembarque enable row level security;
alter table linha_desembarque enable row level security;
alter table premissas_versao enable row level security;

-- todos os usuários ativos leem
create policy leitura on oportunidade for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on item_oportunidade for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on mapa_pesagem for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on animal_pesado for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on negociacao for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on gta for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on linha_gta for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on desembarque for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on linha_desembarque for select using (exists (select 1 from usuario where id = auth.uid() and ativo));
create policy leitura on premissas_versao for select using (exists (select 1 from usuario where id = auth.uid() and ativo));

-- escrita por perfil (o Gestor passa em todas via tem_perfil)
create policy escrita on oportunidade for all using (tem_perfil('originador') or tem_perfil('financeiro')) with check (tem_perfil('originador') or tem_perfil('financeiro'));
create policy escrita on item_oportunidade for all using (tem_perfil('originador')) with check (tem_perfil('originador'));
create policy escrita on mapa_pesagem for all using (tem_perfil('balanceiro')) with check (tem_perfil('balanceiro'));
create policy escrita on animal_pesado for all using (tem_perfil('balanceiro')) with check (tem_perfil('balanceiro'));
create policy escrita on negociacao for all using (tem_perfil('originador')) with check (tem_perfil('originador'));
create policy escrita on gta for all using (tem_perfil('financeiro')) with check (tem_perfil('financeiro'));
create policy escrita on linha_gta for all using (tem_perfil('financeiro')) with check (tem_perfil('financeiro'));
create policy escrita on desembarque for all using (tem_perfil('recepcao')) with check (tem_perfil('recepcao'));
create policy escrita on linha_desembarque for all using (tem_perfil('recepcao')) with check (tem_perfil('recepcao'));
create policy escrita on premissas_versao for insert with check (tem_perfil('gestor'));
