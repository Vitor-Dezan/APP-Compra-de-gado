/** Dois aparelhos trocando dados pelo SQL de verdade (Postgres embutido + migrações do projeto). */
import 'fake-indexeddb/auto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { beforeAll, describe, expect, it } from 'vitest';
import sql1 from '../../../supabase/migrations/0001_modelo_inicial.sql?raw';
import sql2 from '../../../supabase/migrations/0002_usuarios_e_seguranca.sql?raw';
import sql3 from '../../../supabase/migrations/0003_base_unica.sql?raw';
import sql6 from '../../../supabase/migrations/0006_baias_recepcao.sql?raw';
import sql5 from '../../../supabase/migrations/0005_gestor_ve_usuarios.sql?raw';
import sql4 from '../../../supabase/migrations/0004_plataforma_venda.sql?raw';
import sql7 from '../../../supabase/migrations/0007_reimportar_arquivados.sql?raw';
import sql9 from '../../../supabase/migrations/0009_embarques.sql?raw';
import sql10 from '../../../supabase/migrations/0010_acessos_e_fechamentos.sql?raw';
import sql11 from '../../../supabase/migrations/0011_b3_pela_nuvem.sql?raw';
import sql12 from '../../../supabase/migrations/0012_solicitacoes_mesa.sql?raw';
import sql13 from '../../../supabase/migrations/0013_historico_b3.sql?raw';
import sql14 from '../../../supabase/migrations/0014_orcamento.sql?raw';
import { criarRevisao, excluirRascunho, gravarRebanho, salvarRascunho, tornarVigente } from './orcamento';
import { nivel, NIVEL_DO_CARGO, PROCESSOS, type Acessos } from '../dominio/acessos';
import { PERFIS, PROCESSOS as PROCESSOS_SERVIDOR } from '../../../supabase/functions/usuarios/regras';
import sql8 from '../../../supabase/migrations/0008_pedido_ao_robo.sql?raw';
import { BancoLocal } from './banco-local';
import { excluirGTA } from './compra';
import { abrirNegociacao } from './negociacoes';
import { anexarArquivo, criarOportunidade, novoItem, salvarOportunidade } from './oportunidades';
import { concluirPesagem, registrarAnimais } from './pesagem';
import { contarPendentes, esquecerOQueNaoVe, igual, juntar, recomecarParceiros, sincronizar, type Servidor } from './sincronizacao';
import { aplicarMultbovinos, excluirVenda, importarPlanilha, liquidarTrava, salvarVenda, gravarEmbarques } from './venda';
import { criarLocais } from './cadastros';
import type { GTA, Perfil, Usuario } from '../dominio/compra/tipos';
import type { Lote, Trava } from '../dominio/venda/plataforma';

const pg = new PGlite({ extensions: { pgcrypto } });
const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const usuario = (n: number, ...perfis: Perfil[]): Usuario => ({ id: uid(n), nome: 'U' + n, email: '', perfis, ativo: true });
const gestor = usuario(1, 'gestor');
const originador = usuario(2, 'originador');
const balanceiro = usuario(3, 'balanceiro');
const recepcao = usuario(4, 'recepcao');
const financeiro = usuario(5, 'financeiro');
const daFazenda = usuario(6, 'gestor_fazenda');
const administrativo = usuario(7, 'administrativo_fazenda');

let fila: Promise<unknown> = Promise.resolve();
/** roda como o usuário, com as permissões de "authenticated" */
function como<T>(u: Usuario | null, sql: string, p: unknown[] = []): Promise<T[]> {
  const r = fila.then(async () => {
    await pg.exec(`set role ${u ? 'authenticated' : 'anon'}; set app.uid = '${u?.id ?? ''}'`);
    try {
      return (await pg.query<T>(sql, p)).rows;
    } finally {
      await pg.exec('reset role');
    }
  });
  fila = r.catch(() => {});
  return r;
}
const arquivos = new Map<string, Blob>();
const servidor = (u: Usuario): Servidor => ({
  enviar: async (itens) => (await como<{ r: never }>(u, 'select enviar_registros($1::jsonb) r', [JSON.stringify(itens)]))[0].r,
  baixar: async (d, l) => (await como<{ rev: unknown }>(u, 'select * from baixar_registros($1, $2)', [d, l])).map((x) => ({ ...x, rev: Number(x.rev) })) as never,
  enviarArquivo: async (id, b) => { arquivos.set(id, b); },
});
let seq = 0;
const aparelho = () => new BancoLocal('sync-' + seq++);
const dados = (controle: string, quantidade = 100) => ({
  controle, fornecedorBP: '114', fazendaId: 'Verde' as const, responsavelTecnicoId: 'rt', tipoCompra: 'normal' as const,
  itens: [{ ...novoItem(0.5), quantidade, valorArrobaNegociado: 330 }],
});

beforeAll(async () => {
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects(id uuid, bucket_id text); alter table storage.objects enable row level security;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  await pg.exec(sql1);
  await pg.exec(sql2);
  await pg.exec("insert into parceiro_bp (numero_bp, nome, tipos, uf) values ('114', 'FORNECEDOR', '{fornecedor}', 'MT')");
  await pg.exec(sql3);
  await pg.exec(sql4);
  await pg.exec(sql5);
  await pg.exec(sql6);
  await pg.exec(sql7);
  await pg.exec(sql8);
  await pg.exec(sql9);
  await pg.exec(sql10);
  await pg.exec(sql11);
  await pg.exec(sql12);
  await pg.exec(sql13);
  await pg.exec(sql14);
  for (const u of [gestor, originador, balanceiro, recepcao, financeiro, daFazenda, administrativo])
    await pg.exec(`insert into auth.users values ('${u.id}', '${u.nome}'); insert into usuario (id, nome, perfis) values ('${u.id}', '${u.nome}', '{${u.perfis}}')`);
}, 60000);

describe('juntar', () => {
  it('cada lado muda um campo: ficam os dois; no mesmo campo vale o meu', () => {
    expect(juntar({ a: 1, b: 1, c: 1 }, { a: 2, b: 1, c: 5 }, { a: 1, b: 3, c: 4 })).toEqual({ a: 2, b: 3, c: 5 });
    expect(juntar<{ a?: number; b: number }>({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 2 })).toEqual({ b: 2 });
  });
  it('compara sem depender da ordem dos campos', () => {
    expect(igual({ a: 1, b: [{ c: 1, d: 2 }] }, { b: [{ d: 2, c: 1 }], a: 1 })).toBe(true);
    expect(igual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(igual([1, 2], [2, 1])).toBe(false);
  });
});

describe('base única entre aparelhos', () => {
  it('a compra criada em um aparelho aparece no outro, com os cadastros', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Compra A'));
    expect(await contarPendentes(a)).toBe(1);
    await sincronizar(a, servidor(originador));
    expect(await contarPendentes(a)).toBe(0);
    await sincronizar(b, servidor(balanceiro));
    expect((await b.oportunidades.get(op.id))?.controle).toBe('Compra A');
    expect((await b.parceiros.get('114'))?.nome).toBe('FORNECEDOR');
  });

  it('200 animais pesados sem internet chegam todos, e as linhas se ajustam', async () => {
    const [a, campo, c] = [aparelho(), aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Pesagem', 200));
    await sincronizar(a, servidor(originador));
    await sincronizar(campo, servidor(balanceiro));
    await registrarAnimais(campo, balanceiro, op.id, Array.from({ length: 200 }, (_, i) => ({ idUsual: String(i + 1), categoriaGTA: 'M13-24', pesoVivoKg: 330, carga: 1 })));
    await concluirPesagem(campo, balanceiro, op.id);
    expect((await sincronizar(campo, servidor(balanceiro))).negados).toBe(0);
    await sincronizar(c, servidor(financeiro));
    expect(await c.animais.count()).toBe(200);
    expect((await c.oportunidades.get(op.id))?.status).toBe('linhas_ajustadas');
  });

  it('dois celulares pesam a mesma compra sem internet: somam no mesmo mapa', async () => {
    const [a, c1, c2] = [aparelho(), aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Dois currais'));
    await sincronizar(a, servidor(originador));
    for (const c of [c1, c2]) await sincronizar(c, servidor(balanceiro));
    await registrarAnimais(c1, balanceiro, op.id, [{ idUsual: 'A1', categoriaGTA: 'M13-24', pesoVivoKg: 300, carga: 1 }]);
    await registrarAnimais(c2, balanceiro, op.id, [{ idUsual: 'B1', categoriaGTA: 'M13-24', pesoVivoKg: 340, carga: 1 }]);
    for (const c of [c1, c2, c1]) await sincronizar(c, servidor(balanceiro));
    for (const c of [c1, c2]) {
      expect(await c.mapas.where('oportunidadeId').equals(op.id).count()).toBe(1);
      expect((await c.animais.where('mapaId').equals('mapa-' + op.id).toArray()).map((x) => x.idUsual).sort()).toEqual(['A1', 'B1']);
      expect(await contarPendentes(c)).toBe(0);
    }
  });

  it('dois editam a mesma compra: os campos diferentes ficam os dois e o anterior vai para o histórico', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Editada'));
    await sincronizar(a, servidor(originador));
    await sincronizar(b, servidor(gestor));
    await salvarOportunidade(a, originador, { ...(await a.oportunidades.get(op.id))!, freteTotal: 5000 });
    await salvarOportunidade(b, gestor, { ...(await b.oportunidades.get(op.id))!, comissaoTotal: 31600 });
    await sincronizar(a, servidor(originador));
    await sincronizar(b, servidor(gestor));
    await sincronizar(a, servidor(originador));
    for (const x of [a, b]) expect(await x.oportunidades.get(op.id)).toMatchObject({ freteTotal: 5000, comissaoTotal: 31600 });
    const h = await como<{ n: number }>(gestor, 'select count(*)::int n from registro_historico where id = $1', [op.id]);
    expect(h[0].n).toBe(2);
  });

  it('tela aberta com versão antiga não apaga o que chegou no meio tempo', async () => {
    const a = aparelho();
    const op = await criarOportunidade(a, originador, dados('Tela aberta'));
    const aberta = (await a.oportunidades.get(op.id))!;
    await salvarOportunidade(a, originador, { ...aberta, freteTotal: 900 });
    const s = await salvarOportunidade(a, originador, { ...aberta, controle: 'Novo nome' }, aberta);
    expect(s).toMatchObject({ freteTotal: 900, controle: 'Novo nome' });
  });

  it('mesmo número criado sem internet em dois aparelhos: o segundo recebe o próximo, e a negociação acompanha', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const o1 = await criarOportunidade(a, originador, dados('Um'));
    const o2 = await criarOportunidade(b, originador, dados('Dois'));
    await abrirNegociacao(b, originador, o2);
    expect(o1.numero).toBe(o2.numero);
    await sincronizar(a, servidor(originador));
    await sincronizar(b, servidor(originador));
    await sincronizar(a, servidor(originador));
    const nums = (await a.oportunidades.toArray()).map((o) => o.numero);
    expect(new Set(nums).size).toBe(nums.length);
    const n2 = (await b.oportunidades.get(o2.id))!.numero;
    expect(n2).not.toBe((await a.oportunidades.get(o1.id))!.numero);
    expect((await b.negociacoes.get('neg-' + o2.id))?.numeroOportunidade).toBe(n2);
    expect(await contarPendentes(b)).toBe(0);
  });

  it('GTA excluída some do outro aparelho', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Com GTA'));
    const neg = await abrirNegociacao(a, originador, op);
    await a.gtas.add({ id: 'g-1', negociacaoId: neg.id, fazendaId: 'Verde', numeroGTA: '1', serie: 'A', linhas: [], criadoEm: '', criadoPor: '', sincronizado: 0 } as unknown as GTA);
    await sincronizar(a, servidor(gestor));
    await sincronizar(b, servidor(financeiro));
    expect(await b.gtas.count()).toBe(1);
    await excluirGTA(b, financeiro, 'g-1');
    expect(await contarPendentes(b)).toBe(1);
    await sincronizar(b, servidor(financeiro));
    await sincronizar(a, servidor(gestor));
    expect(await a.gtas.count()).toBe(0);
    expect(await contarPendentes(b)).toBe(0);
  });

  it('se a internet cai no meio, nada se perde nem duplica', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Queda'));
    const s = servidor(originador);
    // a nuvem gravou, mas a resposta não chegou
    await expect(sincronizar(a, { ...s, enviar: async (i) => { await s.enviar(i); throw new Error('rede'); } })).rejects.toThrow('rede');
    expect(await contarPendentes(a)).toBe(1);
    await sincronizar(a, s);
    expect(await contarPendentes(a)).toBe(0);
    await sincronizar(b, s);
    expect((await b.oportunidades.toArray()).filter((o) => o.id === op.id)).toHaveLength(1);
  });

  it('anexo é enviado uma vez só', async () => {
    const a = aparelho();
    const x = await anexarArquivo(a, originador, new File(['abc'], 'nota.xlsx'));
    let n = 0;
    const s = { ...servidor(originador), enviarArquivo: async (id: string, b: Blob) => { n++; arquivos.set(id, b); } };
    await sincronizar(a, s);
    await sincronizar(a, s);
    expect(n).toBe(1);
    expect(arquivos.has(x.id)).toBe(true);
  });
});

describe('segurança da base única', () => {
  it('o gestor vê a lista de usuários, os outros só a própria ficha, e ninguém grava direto', async () => {
    expect(await como(gestor, 'select id from usuario')).toHaveLength(7);
    expect(await como(originador, 'select id from usuario')).toEqual([{ id: originador.id }]);
    for (const u of [gestor, originador]) {
      await como(u, "update usuario set perfis = '{gestor}', administrador = true").catch(() => null);
      expect(await como(gestor, 'select id from usuario where administrador')).toHaveLength(0);
    }
  });
  it('a recepção cadastra baia e a venda guarda os lotes do Multbovinos; o balanceiro não', async () => {
    const [a, b, c] = [aparelho(), aparelho(), aparelho()];
    await criarLocais(a, recepcao, { fazendaId: 'Verde', uso: 'destino', tipoDestino: 'Curral', nome: 'RCP1-12' });
    expect((await sincronizar(a, servidor(recepcao))).negados).toBe(0);
    await sincronizar(b, servidor(balanceiro));
    expect((await b.locaisRecepcao.toArray()).map((x) => x.nome)).toEqual(['RCP1-12']);
    await b.locaisRecepcao.put({ id: 'x', fazendaId: 'Verde', uso: 'lote', nome: 'INDEVIDO' });
    expect((await sincronizar(b, servidor(balanceiro))).negados).toBe(1);
    await aplicarMultbovinos(c, financeiro, [{ nome: 'ROO-7', sexo: 'Macho', raca: 'Nelore', retrato: { em: '2027-01-01', cabecas: 10, semSisbov: 0, fornecedores: [] } }]);
    await gravarEmbarques(c, financeiro, [{ id: 'e', lote: 'ROO-7', data: '2027-01-01', sexo: 'Macho', raca: 'Nelore', cabecas: 10 }]);
    await salvarVenda(c, financeiro, 'avisosEmbarque', { id: 'av', texto: 'Feriado', de: '2027-01-01' });
    expect((await sincronizar(c, servidor(financeiro))).negados).toBe(0);
    const [g, r] = [aparelho(), aparelho()];
    await sincronizar(g, servidor(gestor));
    await sincronizar(r, servidor(recepcao));
    expect([await g.lotesMultbovinos.count(), await r.lotesMultbovinos.count()]).toEqual([1, 0]);
    expect([await g.embarques.count(), await g.avisosEmbarque.count(), await r.embarques.count(), await r.avisosEmbarque.count()]).toEqual([1, 1, 0, 0]);
    await r.avisosEmbarque.put({ id: 'ind', texto: 'x', de: '2027-01-01', sincronizado: 0 });
    await r.embarques.put({ id: 'ind', lote: 'X', data: '2027-01-01', sexo: '', raca: '', cabecas: 1, sincronizado: 0 });
    expect((await sincronizar(r, servidor(recepcao))).negados).toBe(2);
  });
  it('orçamento: só o Gestor muda, quem vê o caixa vê, e a versão oficial fica guardada', async () => {
    const [g, f, r] = [aparelho(), aparelho(), aparelho()];
    const um = await criarRevisao(g, gestor, { ano: 2027, nome: 'Um' });
    await tornarVigente(g, gestor, (await g.orcamentos.get(um))!);
    const dois = await criarRevisao(g, gestor, { ano: 2027, nome: 'Dois' });
    await tornarVigente(g, gestor, (await g.orcamentos.get(dois))!);
    expect([(await g.orcamentos.get(um))!.situacao, (await g.orcamentos.get(dois))!.situacao]).toEqual(['substituido', 'vigente']);
    await expect(salvarRascunho(g, gestor, (await g.orcamentos.get(um))!)).rejects.toThrow(/nova revisão/);
    await expect(excluirRascunho(g, gestor, dois)).rejects.toThrow(/rascunho/);
    await expect(criarRevisao(f, financeiro, { ano: 2027, nome: 'X' })).rejects.toThrow(/Gestor/);
    expect((await sincronizar(g, servidor(gestor))).negados).toBe(0);
    // o robô grava o realizado com o acesso do financeiro
    const mov = { inicial: 1, compra: 0, outras: 0, abate: 0, morte: 0, fim: 1, diarias: 31 };
    const mes = { id: '2027-01-Verde', mes: '2027-01', fazenda: 'Verde' as const, ate: '2027-01-31', macho: mov, femea: mov };
    expect([await gravarRebanho(f, financeiro, [mes]), await gravarRebanho(f, financeiro, [mes])]).toEqual([1, 0]);
    expect((await sincronizar(f, servidor(financeiro))).negados).toBe(0);
    expect([await f.orcamentos.count(), await f.rebanho.count()]).toEqual([2, 1]);
    await f.orcamentos.update(dois, { nome: 'Trocado', sincronizado: 0 });
    expect((await sincronizar(f, servidor(financeiro))).negados).toBe(1);
    await sincronizar(r, servidor(recepcao));
    expect([await r.orcamentos.count(), await r.rebanho.count()]).toEqual([0, 0]);
  });
  it('sem login não lê nem grava; com login ninguém acessa a tabela direto', async () => {
    await expect(como(null, 'select * from baixar_registros(0)')).rejects.toThrow(/permission/);
    await expect(como(null, "select enviar_registros('[]')")).rejects.toThrow(/permission/);
    await expect(como(gestor, 'select * from registro')).rejects.toThrow(/permission/);
    await expect(como(gestor, "update registro set dados = '{}'")).rejects.toThrow(/permission/);
    expect(await como(balanceiro, 'select * from registro_historico')).toHaveLength(0);
  });
  it('usuário bloqueado não baixa nada', async () => {
    await pg.exec(`update usuario set ativo = false where id = '${recepcao.id}'`);
    await expect(como(recepcao, 'select * from baixar_registros(0)')).rejects.toThrow('Acesso não liberado');
    await pg.exec(`update usuario set ativo = true where id = '${recepcao.id}'`);
  });
  it('o balanceiro não muda valor nem cria compra, e o app avisa', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const op = await criarOportunidade(a, originador, dados('Protegida'));
    await sincronizar(a, servidor(originador));
    await sincronizar(b, servidor(balanceiro));
    await salvarOportunidade(b, balanceiro, { ...(await b.oportunidades.get(op.id))!, comissaoTotal: 1 });
    await criarOportunidade(b, balanceiro, dados('Indevida'));
    expect((await sincronizar(b, servidor(balanceiro))).negados).toBe(2);
    await sincronizar(a, servidor(originador));
    expect((await a.oportunidades.get(op.id))?.comissaoTotal).toBeUndefined();
  });
  it('só o Gestor aprova valor acima do máximo', async () => {
    const a = aparelho();
    const op = await criarOportunidade(a, originador, dados('Acima'));
    await sincronizar(a, servidor(originador));
    const v = (await a.oportunidades.get(op.id))!;
    await salvarOportunidade(a, originador, { ...v, aprovacaoGestor: { em: '2027-01-01', por: originador.id, valores: {} } });
    expect((await sincronizar(a, servidor(originador))).negados).toBe(1);
    expect((await sincronizar(a, servidor(gestor))).negados).toBe(0);
  });
  it('dados bancários só chegam para quem negocia ou paga, e mudam com o perfil', async () => {
    const [a, b] = [aparelho(), aparelho()];
    await sincronizar(a, servidor(financeiro));
    const p = (await a.parceiros.get('114'))!;
    await a.parceiros.put({ ...p, cpfCnpj: '000', banco: { banco: 'X', agencia: '1', conta: '2', titular: 'T', cpfCnpjTitular: '0' } });
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(balanceiro));
    expect((await b.parceiros.get('114'))?.nome).toBe('FORNECEDOR');
    expect((await b.parceiros.get('114'))?.banco).toBeUndefined();
    expect((await b.parceiros.get('114'))?.cpfCnpj).toBeUndefined();
    await recomecarParceiros(b);
    await sincronizar(b, servidor(originador));
    expect((await b.parceiros.get('114'))?.banco?.conta).toBe('2');
    await recomecarParceiros(b);
    await sincronizar(b, servidor(balanceiro));
    expect((await b.parceiros.get('114'))?.banco).toBeUndefined();
  });
});

describe('plataforma de venda', () => {
  const trava = (id: string): Trava => ({ id, data: '2026-12-08', mesVencimento: '2027-07', ferramenta: 'ndf', contraparte: 'X', contratos: 9, valorTravado: 402, liquidacoes: [] });

  it('Gestor e Financeiro trocam travas; os outros perfis não recebem nem gravam', async () => {
    const [a, b, c] = [aparelho(), aparelho(), aparelho()];
    await salvarVenda(a, financeiro, 'travas', trava('t1'));
    expect((await sincronizar(a, servidor(financeiro))).negados).toBe(0);
    await sincronizar(b, servidor(gestor));
    expect((await b.travas.get('t1'))?.valorTravado).toBe(402);
    await sincronizar(c, servidor(originador));
    expect(await c.travas.count()).toBe(0);
    await c.travas.put({ ...trava('t2'), sincronizado: 0 });
    expect((await sincronizar(c, servidor(originador))).negados).toBe(1);
    await expect(salvarVenda(c, originador, 'travas', trava('t3'))).rejects.toThrow();
  });
  it('as duas pessoas mexem na mesma trava ao mesmo tempo: fica tudo', async () => {
    const [a, b] = [aparelho(), aparelho()];
    await salvarVenda(a, gestor, 'travas', trava('t4'));
    await sincronizar(a, servidor(gestor));
    await sincronizar(b, servidor(financeiro));
    const aberta = (await b.travas.get('t4'))!;
    await liquidarTrava(a, gestor, 't4', { data: '2027-07-20', contratos: 4, preco: 400, tipo: 'liquidacao' });
    await salvarVenda(b, financeiro, 'travas', { ...aberta, numeroContrato: '123' }, aberta);
    await sincronizar(a, servidor(gestor));
    await sincronizar(b, servidor(financeiro));
    await sincronizar(a, servidor(gestor));
    for (const x of [a, b]) {
      const t = (await x.travas.get('t4'))!;
      expect(t.numeroContrato).toBe('123');
      expect(t.liquidacoes).toHaveLength(1);
    }
  });
  it('a exclusão chega ao outro aparelho', async () => {
    const [a, b] = [aparelho(), aparelho()];
    await salvarVenda(a, financeiro, 'travas', trava('t5'));
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(gestor));
    await excluirVenda(a, financeiro, 'travas', 't5');
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(gestor));
    expect(await b.travas.get('t5')).toBeUndefined();
  });
  it('quem ganha o perfil Financeiro depois passa a receber as travas antigas', async () => {
    const a = aparelho();
    await sincronizar(a, servidor(balanceiro));
    expect(await a.travas.count()).toBe(0);
    await recomecarParceiros(a);
    await sincronizar(a, servidor(financeiro));
    expect(await a.travas.count()).toBeGreaterThan(0);
  });

  it('arquivado some dos aparelhos, edição atrasada não o traz de volta e a planilha pode ser importada de novo', async () => {
    const [a, b] = [aparelho(), aparelho()];
    const linha = { id: 'pl-lote-x', nome: 'X', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 10, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55 } as Lote;
    const planilha = { posicoes: [], travas: [], lotes: [linha], ignoradas: [] };
    await importarPlanilha(a, financeiro, planilha);
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(financeiro));
    await b.lotes.update('pl-lote-x', { cabecas: 99, sincronizado: 0 }); // sem internet na hora de arquivar
    await pg.exec("update registro set excluido = true, rev = nextval('registro_rev_seq') where id = 'pl-lote-x'");
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(financeiro));
    expect([await a.lotes.get('pl-lote-x'), await b.lotes.get('pl-lote-x')]).toEqual([undefined, undefined]);
    await importarPlanilha(a, financeiro, { ...planilha, lotes: [{ ...linha, cabecas: 12 }] });
    await sincronizar(a, servidor(financeiro));
    await sincronizar(b, servidor(financeiro));
    expect(await contarPendentes(a)).toBe(0);
    expect((await b.lotes.get('pl-lote-x'))?.cabecas).toBe(12);
  });
});

describe('pedido ao robô do Multbovinos', () => {
  const pedir = async (u: Usuario | null) => (await como<{ r: { situacao: string; ligado: boolean; quem: string; mensagem: string } }>(u, 'select pedir_relatorio() r'))[0].r;
  const ver = async (u: Usuario | null) => (await como<{ r: { situacao: string; ligado: boolean; quem: string; mensagem: string } }>(u, 'select situacao_robo() r'))[0].r;
  const robo = async (chave: string, s: string | null = null, m: string | null = null) => (await como<{ r: string }>(null, 'select robo_avisar($1, $2, $3) r', [chave, s, m]))[0].r;

  it('o pedido chega ao robô e o resultado volta para o site', async () => {
    await expect(robo('segredo')).rejects.toThrow(/inválida/); // sem chave cadastrada ninguém entra
    await pg.exec("update robo set chave_sha256 = encode(sha256(convert_to('segredo', 'UTF8')), 'hex')");
    expect((await pedir(financeiro))).toMatchObject({ situacao: 'pedido', ligado: false, quem: financeiro.nome });
    expect(await robo('segredo')).toBe('pedido');
    expect((await ver(recepcao)).ligado).toBe(true);
    await robo('segredo', 'buscando');
    expect((await pedir(gestor)).situacao).toBe('buscando'); // segundo clique não recomeça
    await robo('segredo', 'erro', 'O login venceu.');
    expect(await ver(financeiro)).toMatchObject({ situacao: 'erro', mensagem: 'O login venceu.' });
    expect(await robo('segredo')).toBe('erro');
    expect(await ver(financeiro)).toMatchObject({ mensagem: 'O login venceu.' }); // sinal de vida não apaga o motivo
    expect((await pedir(gestor)).situacao).toBe('pedido');
    await robo('segredo', 'buscando');
    await pg.exec("update robo set visto_em = now() - interval '5 minutes'");
    expect((await pedir(gestor)).situacao).toBe('pedido'); // computador caiu no meio: aceita de novo
  });

  it('só quem pode mexe no pedido', async () => {
    await expect(robo('errada')).rejects.toThrow(/inválida/);
    await expect(pedir(balanceiro)).rejects.toThrow(/perfil/);
    await expect(pedir(null)).rejects.toThrow(/permission denied/);
    await expect(ver(null)).rejects.toThrow(/permission denied/);
    await expect(como(gestor, 'select * from robo')).rejects.toThrow(/permission denied/);
    await expect(como(null, 'select * from robo')).rejects.toThrow(/permission denied/);
    await expect(como(gestor, "select robo_avisar('segredo')")).rejects.toThrow(/permission denied/);
  });
});

describe('acesso por aba', () => {
  const ajustar = (u: Usuario, a: Acessos) => pg.exec(`update usuario set acessos = '${JSON.stringify(a)}' where id = '${u.id}'`);
  /** a função só mostra o nível de quem está logado, e o app não a chama */
  const niveis = async (u: Usuario) => {
    await pg.exec(`set app.uid = '${u.id}'`);
    return Object.fromEntries(await Promise.all(PROCESSOS.map(async (p) => [p.id, (await pg.query<{ n: number }>('select nivel($1) n', [p.id])).rows[0].n])));
  };
  it('a tabela do banco, a do servidor e a das telas são a mesma', async () => {
    expect(PROCESSOS_SERVIDOR).toEqual(PROCESSOS.map((p) => p.id));
    expect([...PERFIS].sort()).toEqual(Object.keys(NIVEL_DO_CARGO).sort());
    for (const u of [gestor, originador, balanceiro, recepcao, financeiro, daFazenda, administrativo])
      expect(await niveis(u)).toEqual(Object.fromEntries(PROCESSOS.map((p) => [p.id, nivel(u, p.id)])));
    for (const a of [{ caixa: 1 }, { travas: 1, lotes: 0 }, { cadastros: 2, financeiro: 0 }, { gta: 1, calculadora: 0 }] as Acessos[]) {
      await ajustar(administrativo, a);
      expect(await niveis(administrativo)).toEqual(Object.fromEntries(PROCESSOS.map((p) => [p.id, nivel({ ...administrativo, acessos: a }, p.id)])));
    }
    await ajustar(administrativo, {});
  });
  it('gestor de fazenda pesa, mas não muda o preço nem vê a venda', async () => {
    const a = aparelho();
    const op = await criarOportunidade(a, originador, dados('Da fazenda'));
    await sincronizar(a, servidor(originador));
    const b = aparelho();
    await sincronizar(b, servidor(daFazenda));
    expect(await b.travas.count()).toBe(0);
    const v = (await b.oportunidades.get(op.id))!;
    await salvarOportunidade(b, daFazenda, { ...v, itens: [{ ...v.itens[0], quantidade: 90 }] });
    expect((await sincronizar(b, servidor(daFazenda))).negados).toBe(0);
    await salvarOportunidade(b, daFazenda, { ...(await b.oportunidades.get(op.id))!, freteTotal: 9 });
    expect((await sincronizar(b, servidor(daFazenda))).negados).toBe(1);
  });
  it('liberado só para ver os lotes: recebe os lotes, sem as travas, e não grava', async () => {
    await ajustar(administrativo, { lotes: 1 });
    const eu = { ...administrativo, acessos: { lotes: 1 as const } };
    const a = aparelho();
    await sincronizar(a, servidor(eu));
    expect([await a.lotes.count() > 0, await a.travas.count()]).toEqual([true, 0]);
    const [l] = await a.lotes.toArray();
    await expect(salvarVenda(a, eu, 'lotes', { ...l, baia: 'X' })).rejects.toThrow('acesso');
    await a.lotes.update(l.id, { baia: 'X', sincronizado: 0 });
    expect((await sincronizar(a, servidor(eu))).negados).toBe(1);
    // tirou o acesso: o que já desceu some do aparelho
    await a.lotes.update(l.id, { sincronizado: 1 });
    await esquecerOQueNaoVe(a, administrativo);
    expect(await a.lotes.count()).toBe(0);
    await ajustar(administrativo, {});
  });
  it('financeiro grava o nº do pedido, mas não muda a linha da oportunidade', async () => {
    const a = aparelho();
    const op = await criarOportunidade(a, originador, dados('Pedido'));
    await sincronizar(a, servidor(originador));
    const b = aparelho();
    await sincronizar(b, servidor(financeiro));
    await b.oportunidades.update(op.id, { numeroPedidoSAP: '4500099990', sincronizado: 0 });
    expect((await sincronizar(b, servidor(financeiro))).negados).toBe(0);
    await b.oportunidades.update(op.id, { freteTotal: 1, sincronizado: 0 });
    expect((await sincronizar(b, servidor(financeiro))).negados).toBe(1);
  });
});

describe('fechamentos da B3 trazidos pelo robô', () => {
  const enviar = (chave: string, f: unknown[] = [], u: Usuario | null = null) => como<{ r: { desde: string; tem: string[] } }>(u, 'select robo_fechamento($1, $2::jsonb) r', [chave, JSON.stringify(f)]).then((x) => x[0].r);
  it('só com a chave; quem vê as travas recebe, e ninguém grava pela tela', async () => {
    await pg.exec("update robo set chave_sha256 = encode(sha256(convert_to('chave-b3', 'UTF8')), 'hex') where id = 'multbovinos'");
    const dia = (data: string, ajuste: number) => ({ data, contratos: { BGIF27: { ajuste } } });
    await expect(enviar('outra', [dia('2026-12-29', 409)])).rejects.toThrow('Chave');
    await expect(enviar('chave-b3', [], financeiro)).rejects.toThrow();
    for (const f of ['gravar_fechamentos()', 'b3_pode_buscar()', "b3_terminou('x')"]) for (const quem of [null, financeiro]) await expect(como(quem, `select ${f}`)).rejects.toThrow('permission denied');
    // a nuvem busca no máximo uma vez a cada 10 minutos
    await pg.exec("update robo set visto_em = null where id = 'b3'");
    expect((await pg.query<{ a: boolean }>('select b3_pode_buscar() a')).rows[0].a).toBe(true);
    expect((await pg.query<{ a: boolean }>('select b3_pode_buscar() a')).rows[0].a).toBe(false);
    await expect(enviar('chave-b3', [{ data: 'ontem', contratos: {} }])).rejects.toThrow('inválido');
    expect(await enviar('chave-b3', [dia('2026-12-28', 408), dia('2026-12-29', 1)])).toEqual({ desde: '2026-12-28', tem: ['2026-12-28', '2026-12-29'] });
    // acumulador que começou antes: o robô precisa voltar até ele
    const c = aparelho();
    const mes = `${new Date().getUTCFullYear() + 1}-06`;
    const cedo = new Date(Date.UTC(2026, 11, 10)).toISOString().slice(0, 10);
    await salvarVenda(c, financeiro, 'travas', { id: 'acu', data: cedo, mesVencimento: mes, ferramenta: 'acumulador', contraparte: 'B', contratos: 10, valorTravado: 400, liquidacoes: [], acumulado: 3 });
    await sincronizar(c, servidor(financeiro));
    expect((await c.travas.get('acu'))!.acumulado).toBeUndefined();
    expect((await enviar('chave-b3')).desde).toBe(cedo);
    await enviar('chave-b3', [dia('2026-12-29', 409)]);
    const [a, b] = [aparelho(), aparelho()];
    await sincronizar(a, servidor(financeiro));
    expect((await a.fechamentosB3.get('2026-12-29'))!.contratos.BGIF27.ajuste).toBe(409);
    await a.fechamentosB3.update('2026-12-29', { contratos: {}, sincronizado: 0 });
    expect((await sincronizar(a, servidor(financeiro))).negados).toBe(1);
    await sincronizar(b, servidor(originador));
    expect(await b.fechamentosB3.count()).toBe(0);
  });
});

describe('solicitações à mesa', () => {
  it('vão para quem vê as travas; quem não mexe nelas não grava', async () => {
    const [a, b, c] = [aparelho(), aparelho(), aparelho()];
    const pedido = { id: 'sol', numero: 1, tipo: 'liquidacao' as const, situacao: 'pendente' as const, travaId: 'x', contratos: 2, mes: '2027-06', ferramenta: 'ndf' as const, contraparte: 'B', valorTravado: 400, ordem: 'mercado' as const, executarEm: '2027-01-05', execucoes: [] };
    await a.solicitacoes.add({ ...pedido, sincronizado: 0 });
    expect((await sincronizar(a, servidor(financeiro))).negados).toBe(0);
    await sincronizar(b, servidor(gestor));
    expect((await b.solicitacoes.get('sol'))!.contratos).toBe(2);
    await sincronizar(c, servidor(originador));
    expect(await c.solicitacoes.count()).toBe(0);
    await c.solicitacoes.add({ ...pedido, id: 'sol2', sincronizado: 0 });
    expect((await sincronizar(c, servidor(originador))).negados).toBe(1);
  });
});
