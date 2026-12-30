import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { cancelarSolicitacao, lancarExecucao, marcarEnviadas, salvarSolicitacoes } from './solicitacoes';
import { desfazerLiquidacao, excluirVenda } from './venda';
import type { Usuario } from '../dominio/compra/tipos';
import { conferencias, contratosAbertos, type Lote, type Trava } from '../dominio/venda/plataforma';
import { contratosAPedir, impedeSolicitar, pedeSozinha, pedidoDoAviso, pernas, resumoDaMesa, solicitacaoDaTrava, sugestoes, textoParaMesa, type SolicitacaoMesa } from '../dominio/venda/solicitacao';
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

  it('fence: a nova estrutura é escolhida por quem pede', async () => {
    const f = trava({ ferramenta: 'knockin', call: 430, barreira: 450 }), db = await montar({ ferramenta: 'knockin', call: 430, barreira: 450 });
    expect([pedeSozinha({ tipo: 'rolagem', trava: f, novoMes: '2027-04' }), pedeSozinha({ tipo: 'rolagem', trava: trava(), novoMes: '2027-04' })]).toEqual([true, false]);
    await expect(salvarSolicitacoes(db, u, [pedido(f)], hoje)).rejects.toThrow('nova ferramenta');
    await expect(salvarSolicitacoes(db, u, [{ ...pedido(f), novaFerramenta: 'knockin' }], hoje)).rejects.toThrow('níveis');
    await salvarSolicitacoes(db, u, [{ ...pedido(f), novaFerramenta: 'ndf' }], hoje);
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
