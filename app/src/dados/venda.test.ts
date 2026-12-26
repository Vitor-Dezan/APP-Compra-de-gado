import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { aplicarMultbovinos, desfazerLiquidacao, importarPlanilha, liquidarTrava, rolarTrava, salvarVenda } from './venda';
import type { Usuario } from '../dominio/compra/tipos';
import { contratosAbertos, type Lote, type Trava } from '../dominio/venda/plataforma';

const u: Usuario = { id: 'u', nome: 'U', email: '', perfis: ['financeiro'], ativo: true };
let n = 0;
const novo = () => new BancoLocal('venda-' + n++);
const trava: Trava = { id: 't', data: '2026-12-08', mesVencimento: '2027-06', ferramenta: 'ndf', contraparte: 'X', contratos: 9, valorTravado: 402, lote: 'ROO-1', posicaoId: 'p', liquidacoes: [] };
const lote = (id: string, nome: string): Lote => ({ id, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55 });
const nova = { mesVencimento: '2027-08', valorTravado: 405, ferramenta: 'ndf' as const, contraparte: 'Y' };

describe('gravação da venda', () => {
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
    expect(await db.lotes.get('a')).toMatchObject({ dataSisbov: '2027-01-05', cabecas: 100, multbovinos: { cabecas: 98 } });
  });
});
