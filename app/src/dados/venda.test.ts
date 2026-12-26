import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { criarFornecedor } from './cadastros';
import { aplicarMultbovinos, criarLote, desfazerLiquidacao, escolherApartes, importarPlanilha, liquidarTrava, rolarTrava, salvarVenda } from './venda';
import type { Usuario } from '../dominio/compra/tipos';
import { contaLote, contratosAbertos, type CompraDoApp, type Lote, type Trava } from '../dominio/venda/plataforma';

const u: Usuario = { id: 'u', nome: 'U', email: '', perfis: ['financeiro'], ativo: true };
let n = 0;
const novo = () => new BancoLocal('venda-' + n++);
const trava: Trava = { id: 't', data: '2026-12-08', mesVencimento: '2027-06', ferramenta: 'ndf', contraparte: 'X', contratos: 9, valorTravado: 402, lote: 'ROO-1', posicaoId: 'p', liquidacoes: [] };
const lote = (id: string, nome: string): Lote => ({ id, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55 });
const nova = { mesVencimento: '2027-08', valorTravado: 405, ferramenta: 'ndf' as const, contraparte: 'Y' };

describe('gravação da venda', () => {
  it('escolha de apartes: não some linha com trava nem reconta cabeças', async () => {
    const db = novo();
    const animais = Array.from({ length: 90 }, (_, k) => ({ id: 'a' + k, idUsual: String(k), categoriaGTA: 'M13-24', pesoVivoKg: 280 + k }));
    const compra = { op: { id: 'z', fazendaId: 'Verde', precoB3: 400, criadoEm: '2026-12-01T12:00:00Z', itens: [{ id: '1', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 90, rc: 0.5, valorArrobaNegociado: 470 }] }, animais, gtas: [], desembarques: [], fornecedor: 'F' } as unknown as CompraDoApp;
    await escolherApartes(db, u, compra, 3);
    await escolherApartes(db, u, compra, 2);
    await escolherApartes(db, u, compra, 3);
    expect(await db.posicoes.count()).toBe(1);
    await salvarVenda(db, u, 'travas', { ...trava, posicaoId: 'op-z-Macho-NE-3' });
    await expect(escolherApartes(db, u, compra, 2)).rejects.toThrow('trava');
    await escolherApartes(db, u, compra, 4);
  });
  it('trava dividida: rola só um lote, mantém a bonificação e dá para desfazer', async () => {
    const db = novo();
    await db.travas.add({ id: 'd', data: '2026-10-01', mesVencimento: '2026-12', ferramenta: 'ndf', contraparte: 'X', contratos: 16, valorTravado: 351, angus: 0.13, liquidacoes: [], lote: 'JTB-1 / JTB-2' });
    const rolar = { data: '2026-12-26', precoSaida: 340, contratos: 8, soLote: 'JTB-1', nova: { mesVencimento: '2027-02', ferramenta: 'ndf' as const, contraparte: 'X', valorTravado: 345, angus: 0.13 } };
    const id = await rolarTrava(db, u, 'd', rolar);
    expect(await db.travas.get(id)).toMatchObject({ lote: 'JTB-1', contratos: 8, angus: 0.13, rolagemDe: 'd' });
    expect((await db.travas.get('d'))!.lote).toBe('JTB-2');
    const travas = await db.travas.toArray();
    for (const n of ['JTB-1', 'JTB-2']) expect(contaLote(lote('x', n) as Lote, travas).contratosTravados).toBe(8);
    expect(contaLote(lote('x', 'JTB-1') as Lote, travas).preco).toBeCloseTo(345 * 1.13, 6);
    await db.travas.delete(id);
    await desfazerLiquidacao(db, u, 'd', (await db.travas.get('d'))!.liquidacoes[0].id);
    expect((await db.travas.get('d'))!).toMatchObject({ lote: 'JTB-1 / JTB-2', liquidacoes: [] });
  });
  it('lote criado do aparte fica ligado a ele', async () => {
    const db = novo();
    await db.travas.add({ id: 't', data: '2027-01-01', mesVencimento: '2027-07', ferramenta: 'ndf', contraparte: 'X', contratos: 2, valorTravado: 350, liquidacoes: [], posicaoId: 'op-z-Macho-NE' });
    await criarLote(db, u, { ...lote('a', 'ROO-1'), posicaoId: 'op-z-Macho-NE' });
    expect((await db.travas.get('t'))!.lote).toBe('ROO-1');
    expect(await db.posicoes.get('op-z-Macho-NE')).toMatchObject({ origem: 'compra', lote: 'ROO-1' });
    await criarLote(db, u, { ...lote('b', 'ROO-2'), posicaoId: 'op-z-Macho-NE' });
    expect((await db.posicoes.get('op-z-Macho-NE'))!.lote).toBe('ROO-1 / ROO-2');
  });
  it('fornecedor novo: exige nº BP, não troca o de outro e respeita o cargo', async () => {
    const db = novo();
    expect(await criarFornecedor(db, u, { numeroBP: ' 1113 ', nome: 'joão  da silva' })).toMatchObject({ numeroBP: '1113', nome: 'JOÃO DA SILVA', origem: 'pendente_sap', tipos: ['fornecedor'] });
    await expect(criarFornecedor(db, u, { numeroBP: '1113', nome: 'OUTRO' })).rejects.toThrow('JOÃO');
    await expect(criarFornecedor(db, u, { numeroBP: '', nome: 'OUTRO' })).rejects.toThrow('BP');
    await expect(criarFornecedor(db, u, { numeroBP: '2', nome: 'OUTRO', cpfCnpj: '123' })).rejects.toThrow('CPF');
    await expect(criarFornecedor(db, { ...u, perfis: ['balanceiro'] }, { numeroBP: '2', nome: 'OUTRO' })).rejects.toThrow('cargo');
    expect(await db.parceiros.count()).toBe(1);
  });
  it('não liquida mais do que está aberto', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    await liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 5, preco: 400, tipo: 'liquidacao' });
    await expect(liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 5, preco: 400, tipo: 'liquidacao' })).rejects.toThrow();
    await expect(liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 1, tipo: 'liquidacao' })).rejects.toThrow();
    expect(contratosAbertos((await db.travas.get('t'))!)).toBe(4);
  });
  it('rola parte da trava, mantém os vínculos e protege o desfazer', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    const id = await rolarTrava(db, u, 't', { data: '2027-06-01', contratos: 4, precoSaida: 400, nova });
    expect(await db.travas.get(id)).toMatchObject({ rolagemDe: 't', contratos: 4, lote: 'ROO-1', posicaoId: 'p', mesVencimento: '2027-08' });
    const antiga = (await db.travas.get('t'))!;
    expect(contratosAbertos(antiga)).toBe(5);
    await expect(desfazerLiquidacao(db, u, 't', antiga.liquidacoes[0].id)).rejects.toThrow();
  });
  it('rolagem inválida não deixa nada pela metade', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    await expect(rolarTrava(db, u, 't', { data: '2027-06-01', contratos: 4, precoSaida: 400, nova: { ...nova, mesVencimento: '2027-05' } })).rejects.toThrow();
    expect(contratosAbertos((await db.travas.get('t'))!)).toBe(9);
    expect(await db.travas.count()).toBe(1);
  });
  it('importar de novo não duplica nem apaga o que foi alterado aqui', async () => {
    const db = novo();
    const imp = { posicoes: [], travas: [trava], lotes: [lote('a', 'ROO-1'), lote('b', 'ROO-2')], ignoradas: [] };
    expect(await importarPlanilha(db, u, imp)).toEqual({ novos: 3, atualizados: 0, mantidos: 0 });
    await salvarVenda(db, u, 'lotes', { ...lote('a', 'ROO-1'), frigorifico: 'F' });
    expect(await importarPlanilha(db, u, imp)).toEqual({ novos: 0, atualizados: 2, mantidos: 1 });
    expect((await db.lotes.get('a'))?.frigorifico).toBe('F');
  });
  it('Multbovinos atualiza o lote ativo e devolve o que falta cadastrar', async () => {
    const db = novo();
    await salvarVenda(db, u, 'lotes', lote('a', 'ROO-1*'));
    const m = (nome: string) => ({ nome, sexo: 'Macho', raca: 'Nelore', retrato: { em: '2027-03-01', cabecas: 98, dataSisbov: '2027-01-05', semSisbov: 0, fornecedores: [] } });
    const r = await aplicarMultbovinos(db, u, [m('ROO-1'), m('ROO-9')]);
    expect(r.atualizados).toEqual(['ROO-1*']);
    expect(r.novos.map((x) => x.nome)).toEqual(['ROO-9']);
    expect((await db.lotesMultbovinos.toArray()).map((x) => x.nome)).toEqual(['ROO-1', 'ROO-9']);
    expect(await db.lotes.get('a')).toMatchObject({ dataSisbov: '2027-01-05', cabecas: 100, multbovinos: { cabecas: 98 } });
  });
});
