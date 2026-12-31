import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { cancelarSolicitacao, lancarExecucao, marcarEnviadas, salvarSolicitacoes } from './solicitacoes';
import { desfazerLiquidacao, excluirVenda } from './venda';
import type { Usuario } from '../dominio/compra/tipos';
import { conferencias, contratosAbertos, type Lote, type Trava } from '../dominio/venda/plataforma';
import { type OperacaoNova, embarquesDaLinha, mesesDoAbate, contratosAPedir, impedeSolicitar, pedeSozinha, pedidoDoAviso, pernas, resumoDaMesa, solicitacaoDaTrava, dispoeParaRolar, saindoHoje, sugestoes, textoParaMesa, valorDaNova, type SolicitacaoMesa } from '../dominio/venda/solicitacao';
import { historiaDaOperacao } from '../dominio/venda/historia-operacao';
import type { FechamentoB3 } from '../dominio/venda/derivativo';
import { pdfMesa } from '../integracoes/relatorio-mesa';

const u: Usuario = { id: 'u', nome: 'U', email: '', perfis: ['financeiro'], ativo: true };
const hoje = '2026-12-30';
let n = 0;
const trava = (x: Partial<Trava> = {}): Trava => ({ id: 't', data: '2026-10-01', mesVencimento: '2027-01', ferramenta: 'ndf', contraparte: 'Banco A', contratos: 10, valorTravado: 400, angus: 0.1, lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 6, 'ROO-2': 4 }, liquidacoes: [], ...x });
const montar = async (x: Partial<Trava> = {}) => { const db = new BancoLocal('mesa-' + n++); await db.travas.add(trava(x)); return db; };
const pedido = (t: Trava, x: Partial<SolicitacaoMesa> & { id?: string } = {}, todas: SolicitacaoMesa[] = []) => ({ ...solicitacaoDaTrava(t, { id: x.id ?? 's1', tipo: x.tipo ?? 'rolagem', lote: x.lote, novoMes: '2027-04', hoje, todas }), ...x });

describe('solicitação à mesa', () => {
  it('rolagem de um lote: pede, envia, lança em partes e baixa o pedido', async () => {
    const db = await montar();
    await salvarSolicitacoes(db, u, [pedido(trava(), { lote: 'ROO-1' })], hoje);
    let s = (await db.solicitacoes.get('s1'))!;
    expect(s).toMatchObject({ numero: 1, contratos: 6, novoMes: '2027-04', situacao: 'pendente', valorTravado: 400 });
    expect(pernas(s).map((p) => p.texto)).toEqual(['Comprar BGIF27', 'Vender BGIJ27']);
    // pedir não mexe na trava
    expect(contratosAbertos((await db.travas.get('t'))!)).toBe(10);
    await expect(lancarExecucao(db, u, 's1', { data: hoje, contratos: 6, preco: 390, novoValor: 395 })).rejects.toThrow('com a mesa');
    await marcarEnviadas(db, u, ['s1']);
    await expect(salvarSolicitacoes(db, u, [{ ...s, contratos: 2 }], hoje)).rejects.toThrow('já foi enviado');
    await expect(lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 7, preco: 390, novoValor: 395 })).rejects.toThrow('Faltam só 6');
    await expect(lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 2, preco: 390 })).rejects.toThrow('valor travado');
    expect((await db.travas.get('t'))!.liquidacoes).toEqual([]);
    const a = await lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 2, preco: 390, novoValor: 395 });
    expect(await db.travas.get(a!)).toMatchObject({ mesVencimento: '2027-04', contratos: 2, valorTravado: 395, angus: 0.1, lote: 'ROO-1', contraparte: 'Banco A' });
    expect((await db.solicitacoes.get('s1'))!.situacao).toBe('enviada');
    const b = await lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 4, preco: 391, novoValor: 396 });
    s = (await db.solicitacoes.get('s1'))!;
    expect([s.situacao, s.execucoes.length]).toEqual(['lancada', 2]);
    expect((await db.travas.get('t'))!.lote).toBe('ROO-2');
    // desfazer na trava devolve o pedido para a mesa
    const gestor: Usuario = { ...u, perfis: ['gestor'] };
    await excluirVenda(db, gestor, 'travas', a!); await excluirVenda(db, gestor, 'travas', b!);
    await desfazerLiquidacao(db, u, 't', s.execucoes[1].id);
    s = (await db.solicitacoes.get('s1'))!;
    expect([s.situacao, s.execucoes.length]).toEqual(['enviada', 1]);
  });

  it('não pede o mesmo contrato duas vezes e grava todas ou nenhuma', async () => {
    const db = await montar(), t = trava();
    await salvarSolicitacoes(db, u, [pedido(t, { id: 'a', lote: 'ROO-1' }), pedido(t, { id: 'b', lote: 'ROO-2' })], hoje);
    const todas = await db.solicitacoes.toArray();
    expect(todas.map((s) => s.numero).sort()).toEqual([1, 2]);
    expect([contratosAPedir(t, undefined, todas), contratosAPedir(t, 'ROO-1', todas)]).toEqual([0, 0]);
    await db.travas.add(trava({ id: 'x', lote: 'ROO-9', porLote: undefined }));
    await expect(salvarSolicitacoes(db, u, [pedido(trava({ id: 'x', lote: 'ROO-9' }), { id: 'c' }), { ...pedido(t, { id: 'd' }), contratos: 1 }], hoje)).rejects.toThrow('outra solicitação');
    expect(await db.solicitacoes.count()).toBe(2);
    await expect(cancelarSolicitacao(db, u, 'a', ' ')).rejects.toThrow('motivo');
    await cancelarSolicitacao(db, u, 'a', 'mudou o embarque');
    expect(contratosAPedir(t, 'ROO-1', await db.solicitacoes.toArray())).toBe(6);
  });

  it('liquidação lança o preço na trava, e quem só vê não mexe', async () => {
    const db = await montar({ lote: 'ROO-1', porLote: undefined });
    const s = pedido(trava({ lote: 'ROO-1', porLote: undefined }), { tipo: 'liquidacao' });
    await expect(salvarSolicitacoes(db, { ...u, perfis: ['originador'] }, [s], hoje)).rejects.toThrow('acesso');
    await salvarSolicitacoes(db, u, [s], hoje);
    await marcarEnviadas(db, u, ['s1']);
    await lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 10, preco: 390 });
    expect((await db.travas.get('t'))!.liquidacoes).toMatchObject([{ contratos: 10, preco: 390, tipo: 'liquidacao' }]);
    expect((await db.solicitacoes.get('s1'))!.situacao).toBe('lancada');
  });

  it('o que não passa pela mesa é recusado com o motivo', () => {
    expect(impedeSolicitar(trava({ ferramenta: 'termo' }), 'rolagem', hoje)).toContain('frigorífico');
    expect(impedeSolicitar(trava({ mesVencimento: '2026-11' }), 'liquidacao', hoje)).toContain('venceu');
    expect(impedeSolicitar(trava({ ferramenta: 'acumulador', acumulando: true, acumulado: 3 }), 'rolagem', hoje)).toContain('correndo');
  });

  it('as sugestões seguem a conferência e somem quando já foram pedidas', () => {
    const lote: Lote = { id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-10', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 90, rc: 0.55 };
    const t = trava({ lote: 'ROO-1', porLote: undefined });
    const avisos = conferencias([], [lote], [t], hoje);
    const [x] = sugestoes(avisos, [t], [], hoje);
    expect(x).toMatchObject({ tipo: 'rolagem', lote: 'ROO-1', novoMes: '2027-04', contratos: 10 });
    const s = pedido(t);
    expect(sugestoes(avisos, [t], [s], hoje)).toEqual([]);
    expect(pedidoDoAviso(avisos.find((a) => a.pedido)!, [s])).toBe(s);
  });

  it('trava aberta que a conferência não alcança também aparece, para decidir', () => {
    const lote = (nome: string, dias: number): Lote => ({ id: nome, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2026-10-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: dias, rc: 0.55 });
    const dez = { mesVencimento: '2026-12', porLote: undefined };
    const ts = [
      trava({ ...dez, id: 'fora', lote: 'ROO-242 / ROO-244' }), trava({ ...dez, id: 'sem', lote: undefined }), trava({ ...dez, id: 'termo', lote: 'X-1', ferramenta: 'termo' }),
      trava({ ...dez, id: 'parte', lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 6, 'ROO-2': 4 } }), trava({ id: 'ndf27', lote: 'X-2', porLote: undefined }),
      trava({ id: 'acum27', lote: 'X-3', porLote: undefined, ferramenta: 'acumulador', acumulado: 3, acumulando: true }), trava({ ...dez, id: 'feita', lote: 'X-4', liquidacoes: [{ id: 'l', data: hoje, contratos: 10, preco: 1, tipo: 'liquidacao' }] }),
    ];
    const lotes = [lote('ROO-1', 180), lote('ROO-2', 80)];
    const ver = (todas: SolicitacaoMesa[] = [], dia = hoje) => sugestoes(conferencias([], lotes, ts, dia), ts, todas, dia, lotes);
    const r = ver();
    expect(r.map((s) => [s.trava.id, s.lote, s.contratos, !!s.decidir])).toEqual([['parte', 'ROO-1', 6, false], ['fora', undefined, 10, true], ['sem', undefined, 10, true], ['parte', 'ROO-2', 4, true], ['acum27', undefined, 3, true]]);
    // só o que tem contrato livre e gado a embarcar vai para a lista de rolagem
    expect(r.filter(dispoeParaRolar).map((s) => [s.trava.id, s.lote])).toEqual([['parte', 'ROO-1']]);
    const parcial = ver([pedido(ts[3], { lote: 'ROO-1', contratos: 4 })]).filter(dispoeParaRolar);
    expect(parcial.map((s) => s.contratos)).toEqual([2]);
    expect(ver([pedido(ts[3], { lote: 'ROO-1', contratos: 6 })]).filter(dispoeParaRolar)).toEqual([]);
    expect(dispoeParaRolar({ ...r[0], impede: 'O acumulador ainda está correndo.' })).toBe(false);
    expect(r[1].decidir).toBe('Vence em 31/12/2026. ROO-242, ROO-244: lote fora da plataforma.');
    expect(r[3].decidir).toContain('ROO-2 tinha embarque em 20/12/2026');
    // o mês do abate: para onde rola, o embarque do lote, ou nenhum quando o lote não está aqui
    expect(r.slice(0, 4).map((s) => mesesDoAbate(s, lotes))).toEqual([['2027-03'], [], [], ['2026-12']]);
    // o frigorífico é o do plano; o lote que já saiu da plataforma vem do histórico de embarques
    const feitos = [{ lote: 'ROO-242', data: '2026-11-12', frigorifico: 'JBS' }, { lote: 'roo-242', data: '2026-11-13', frigorifico: 'JBS' }];
    expect(embarquesDaLinha({ trava: ts[3] }, [{ ...lotes[0], frigorifico: 'Minerva' }, lotes[1]], feitos).map((e) => [e.nome, e.feito, e.frigorificos])).toEqual([['ROO-2', false, []], ['ROO-1', false, ['Minerva']]]);
    const f = sugestoes(conferencias([], lotes, ts, hoje), ts, [], hoje, lotes, feitos).find((s) => s.trava.id === 'fora')!;
    expect(f.decidir).toBe('Vence em 31/12/2026. ROO-242 embarcou em 13/11/2026. ROO-244: lote fora da plataforma.');
    expect(embarquesDaLinha(f, lotes, feitos)).toEqual([{ nome: 'ROO-242', data: '2026-11-13', feito: true, frigorificos: ['JBS'] }]);
    expect(mesesDoAbate(f, lotes, feitos)).toEqual(['2026-11']);
    // depois de pedida, some; depois de vencida, fica com o motivo
    expect(ver([pedido(ts[0], { tipo: 'liquidacao' })]).some((s) => s.trava.id === 'fora')).toBe(false);
    expect(ver([], '2027-01-04').find((s) => s.trava.id === 'fora')?.impede).toContain('venceu');
  });

  it('fence: a nova estrutura é escolhida por quem pede', async () => {
    const f = trava({ ferramenta: 'knockin', call: 430, barreira: 450 }), db = await montar({ ferramenta: 'knockin', call: 430, barreira: 450 });
    expect([pedeSozinha({ tipo: 'rolagem', trava: f, novoMes: '2027-04' }), pedeSozinha({ tipo: 'rolagem', trava: trava(), novoMes: '2027-04' })]).toEqual([true, false]);
    await expect(salvarSolicitacoes(db, u, [pedido(f)], hoje)).rejects.toThrow('nova operação');
    await expect(salvarSolicitacoes(db, u, [{ ...pedido(f), novaFerramenta: 'knockin' }], hoje)).rejects.toThrow('a put');
    await salvarSolicitacoes(db, u, [{ ...pedido(f), novaFerramenta: 'ndf' }], hoje);
  });

  it('do acumulador, a rolagem é uma operação nova e guarda contratado, fixado e previsto', async () => {
    const x: Partial<Trava> = { ferramenta: 'acumulador', lote: 'ROO-1', porLote: undefined, gatilho: 380, inicio: '2026-12-14', expiracao: '2026-12-18' };
    const t = trava(x), db = await montar(x);
    // 5 pregões, 2 contratos por dia: dobra, dobra, simples, simples e nada = 12
    await db.fechamentosB3.bulkAdd([405, 405, 395, 395, 370].map((ajuste, k) => ({ id: `2026-12-${14 + k}`, contratos: { BGIF27: { ajuste } }, sincronizado: 1 as const })));
    const p = { tipo: 'rolagem' as const, trava: t, novoMes: '2027-04' };
    expect([pedeSozinha(p), pedeSozinha(p, 'ndf'), pedeSozinha({ ...p, novoMes: undefined }, 'ndf')]).toEqual([true, false, true]);
    await expect(salvarSolicitacoes(db, u, [pedido(t)], hoje)).rejects.toThrow('nova operação');
    const com = (nova: OperacaoNova): SolicitacaoMesa => ({ ...pedido(t), contratos: 5, novaFerramenta: 'acumulador', nova });
    await expect(salvarSolicitacoes(db, u, [com({ valor: 400, gatilho: 410 })], hoje)).rejects.toThrow('menor que o preço');
    await salvarSolicitacoes(db, u, [com({ valor: 400, gatilho: 390, inicio: '2027-01-04', call: 9 })], hoje);
    const s = (await db.solicitacoes.get('s1'))!;
    expect(s.acumulador).toMatchObject({ contratado: 10, fixado: 12, correndo: false });
    expect(textoParaMesa([s], hoje)).toContain('contratado 10, fixado 12');
    expect(pernas(s)[1].texto).toBe('Montar Acumulador em BGIJ27: fixação 400,00, gatilho 390,00, de 04/01/2027');
    await marcarEnviadas(db, u, ['s1']);
    // a mesa fechou em outro nível: vale o que ela devolveu, sem sobra da fence
    const id = await lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 5, preco: 390, novoValor: 401, nova: { ...s.nova, gatilho: 391 } });
    const nova = (await db.travas.get(id!))!;
    expect(nova).toMatchObject({ ferramenta: 'acumulador', valorTravado: 401, gatilho: 391, inicio: '2027-01-04', contratos: 5, rolagemDe: 't' });
    expect([nova.call, nova.acumulado]).toEqual([undefined, undefined]);
  });

  it('para termo, a mesa só faz a saída e o banco antigo não vira frigorífico', async () => {
    const t = trava({ lote: 'ROO-1', porLote: undefined }), db = await montar({ lote: 'ROO-1', porLote: undefined });
    const s = solicitacaoDaTrava(t, { id: 's1', tipo: 'rolagem', novoMes: '2027-04', novaFerramenta: 'termo', hoje, todas: [] });
    await expect(salvarSolicitacoes(db, u, [{ ...s, ordem: 'limite', limite: -3 }], hoje)).rejects.toThrow('preço máximo');
    await salvarSolicitacoes(db, u, [s], hoje);
    expect(pernas(s).map((x) => x.texto)).toEqual(['Comprar BGIF27']);
    expect(textoParaMesa([s], hoje)).toContain('fechar termo para 04/2027 (fora da mesa)');
    await marcarEnviadas(db, u, ['s1']);
    const id = await lancarExecucao(db, u, 's1', { data: '2026-12-29', contratos: 10, preco: 390, novoValor: 395 });
    expect(await db.travas.get(id!)).toMatchObject({ ferramenta: 'termo', contraparte: '', valorTravado: 395 });
  });

  it('a operação aberta conta a história desde a compra, passando pelas rolagens', () => {
    const lote: Lote = { id: 'l1', nome: 'ROO-1', posicaoId: 'c1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2026-11-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 180, rc: 0.55 };
    const velha = trava({ id: 'v', data: '2026-08-01', mesVencimento: '2026-10', lote: 'ROO-2', liquidacoes: [
      { id: 'a', data: '2026-10-20', contratos: 6, preco: 380, tipo: 'rolagem', loteRolado: 'ROO-1' }, { id: 'b', data: '2026-10-21', contratos: 4, preco: 381, tipo: 'liquidacao', lote: 'ROO-2' }] });
    const t = trava({ rolagemDe: 'v', data: '2026-10-20', lote: 'ROO-1', porLote: undefined });
    const compra = { id: 'c1', origem: 'manual', fazenda: 'Verde', dataLancada: '2026-07-01', sexo: 'Macho', raca: 'Nelore', cabecas: 100, arrobasAbate: 20, dias: 200, percentual: 0.8 } as const;
    const h = historiaDaOperacao({ trava: t, travas: [t, velha], posicoes: [compra, { ...compra, id: 'outra' }], lotes: [lote], feitos: [], solicitacoes: [{ ...pedido(t), numero: 7, criadoEm: '2026-12-30T12:00:00Z' }], hoje });
    expect(h.map((x) => [x.data, x.titulo, x.previsto])).toEqual([
      ['2026-07-01', 'Compra do gado', false], ['2026-08-01', 'Trava para 10/2026', false], ['2026-10-20', 'Saída da trava, na rolagem', false], ['2026-10-20', 'Trava nova da rolagem, para 01/2027', false],
      ['2026-11-01', 'Entrada na engorda', false], ['2026-12-30', 'Solicitação 7: rolagem', false], ['2027-01-31', 'Vencimento da trava', true], ['2027-04-30', 'Embarque programado', true]]);
  });

  it('sem vínculo, acha a compra pelo pedido e depois pelo nome do lote; a chegada vem do Multbovinos', () => {
    const lote = { id: 'l1', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaGmd: 1, engordaDias: 180, rc: 0.55, engordaData: '2026-11-01', engordaPesoKg: 400, multbovinos: { em: hoje, cabecas: 100, dataEntrada: '2026-07-10', pesoInicialKg: 251 } } as Lote;
    const c = { origem: 'planilha', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, arrobasAbate: 20, dias: 200, percentual: 0.8 } as const;
    const posicoes = [{ ...c, id: 'p', dataLancada: '2026-07-01', pedido: '45' }, { ...c, id: 'n', dataLancada: '2026-07-02', lote: 'ROO-9 / roo-1' }, { ...c, id: 'x', dataLancada: '2026-07-03', lote: 'ROO-11' }];
    const ver = (x: Partial<Trava>) => { const t = trava({ lote: 'ROO-1', ...x }); return historiaDaOperacao({ trava: t, travas: [t], posicoes, lotes: [lote], feitos: [], solicitacoes: [], hoje }).slice(0, 2).map((p) => [p.data, p.titulo, p.rota]); };
    expect(ver({ pedido: '45' })).toEqual([['2026-07-01', 'Compra do gado', '/compras/p'], ['2026-07-10', 'Chegada na fazenda', '/lotes/l1']]);
    expect(ver({ pedido: '46' })[0]).toEqual(['2026-07-02', 'Compra do gado', '/compras/n']);
  });

  it('sem valor definido, diz como a operação nova sai; o ajuste usa o último preço da B3', () => {
    const s = pedido(trava());
    expect([valorDaNova(s), valorDaNova({ ...s, ordem: 'limite' }), valorDaNova({ ...s, novaFerramenta: 'termo' }), valorDaNova({ ...s, novaFerramenta: 'termo', nova: { valor: 395 } })]).toEqual(['A mercado', 'Pela diferença', 'A definir', 'R$ 395,00']);
    const f: FechamentoB3[] = [{ id: '2026-12-28', contratos: { BGIF27: { ajuste: 390 } } }, { id: '2026-12-29', contratos: { BGIG27: { ajuste: 1 } } }];
    expect(saindoHoje(trava(), 2, f)).toEqual({ data: '2026-12-28', preco: 390, ajuste: 6600 });
    expect(saindoHoje(trava({ ferramenta: 'termo' }), 2, f)).toEqual({ data: '2026-12-28', preco: 390 });
    expect(saindoHoje(trava({ mesVencimento: '2027-09' }), 2, f)).toBeUndefined();
  });

  it('relatório: soma por banco e operação, e a fence sai desmontando as opções', async () => {
    const t = trava(), a = { ...pedido(t, { id: 'a', lote: 'ROO-1' }), numero: 1 }, b = { ...pedido(t, { id: 'b', lote: 'ROO-2' }), numero: 2, ordem: 'limite' as const, limite: -3 };
    expect(resumoDaMesa([a, b])).toEqual([{ banco: 'Banco A', texto: 'Comprar BGIF27', contratos: 10, arrobas: 3300 }, { banco: 'Banco A', texto: 'Vender BGIJ27', contratos: 10, arrobas: 3300 }]);
    expect(textoParaMesa([a, b], hoje)).toContain('Diferença mínima de R$ -3,00/@');
    const f = pedido(trava({ ferramenta: 'knockin', call: 430, barreira: 450 }), { tipo: 'liquidacao' });
    expect(pernas(f)[0].texto).toBe('Desmontar a fence em BGIF27: vender a put 400,00 e comprar a call 430,00 (KI 450,00)');
    const pdf = await pdfMesa([a, b, { ...f, numero: 3, observacao: 'Avisar antes de executar.' }], { hoje, quem: 'Teste' });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  });
});
