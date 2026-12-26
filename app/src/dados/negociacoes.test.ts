import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { criarCondicaoPendente, importarBPs } from './cadastros';
import { abrirNegociacao, aprovarNegociacao, reabrirNegociacao, salvarNegociacao } from './negociacoes';
import { oportunidade1044 } from './semente';
import type { Usuario } from '../dominio/compra/tipos';

const u: Usuario = { id: 'orig', nome: 'Originador', email: '', perfis: ['originador'], ativo: true };

async function preparar(nome: string) {
  const db = new BancoLocal(nome);
  const op = { ...oportunidade1044(), compraNegociada: true, status: 'compra_negociada' as const };
  await db.oportunidades.put({ ...op, sincronizado: 0 });
  return { db, op };
}

describe('negociação no banco local', () => {
  it('uma negociação por oportunidade; salvar e aprovar ficam no log', async () => {
    const { db, op } = await preparar('neg-1');
    const n1 = await abrirNegociacao(db, u, op);
    const n2 = await abrirNegociacao(db, u, op);
    expect(n2.id).toBe(n1.id);
    expect(n1.numeroOportunidade).toBe(1044);
    expect(n1.criadoPor).toBe('orig');

    await salvarNegociacao(db, u, { ...n1, dataEmbarque: '2027-01-10' });
    const aprovada = await aprovarNegociacao(db, u, { ...n1, dataEmbarque: '2027-01-10' }, op);
    expect(aprovada.aprovadaPor).toBe('orig');
    expect((await db.oportunidades.get(op.id))?.status).toBe('negociacao_aprovada');

    const log = await db.auditoria.where('entidade').equals('negociacao').toArray();
    expect(log.map((r) => r.campo ?? r.acao)).toEqual(expect.arrayContaining(['criar', 'dataEmbarque', 'aprovadaEm']));
    db.close();
  });

  it('reabrir volta os status, mesmo com GTA lançada; compra finalizada não reabre', async () => {
    const { db, op } = await preparar('neg-2');
    const n = await aprovarNegociacao(db, u, { ...(await abrirNegociacao(db, u, op)), dataEmbarque: '2027-01-10' }, op);
    const opAprovada = (await db.oportunidades.get(op.id))!;
    const r = await reabrirNegociacao(db, u, n, opAprovada);
    expect(r.aprovadaEm).toBeUndefined();
    expect((await db.oportunidades.get(op.id))?.status).toBe('compra_negociada');

    await db.gtas.add({
      id: 'g', negociacaoId: n.id, fazendaId: 'Verde', fornecedorBP: '114', uf: 'MT', numeroGTA: '123', serie: 'A',
      especie: 'BOVINO', meioTransporte: 'Rodoviário', finalidade: 'Engorda', dataEmissao: '2027-01-10', dataValidade: '2027-01-15',
      linhas: [], criadoEm: '', criadoPor: 'u',
    });
    expect((await reabrirNegociacao(db, u, n, opAprovada)).aprovadaEm).toBeUndefined();
    await expect(reabrirNegociacao(db, u, n, { ...opAprovada, status: 'compra_finalizada' })).rejects.toThrow('finalizada');
    db.close();
  });

  it('importar BPs atualiza o existente e conta os novos; condição pendente do SAP', async () => {
    const db = new BancoLocal('neg-cad');
    await db.parceiros.put({ numeroBP: '114', nome: 'ANTIGO', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: '' });
    const t = await importarBPs(db, [
      { numeroBP: '114', nome: 'NOVO NOME', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: 'x' },
      { numeroBP: '9', nome: 'OUTRO', tipos: ['corretor'], origem: 'sap', atualizadoEm: 'x' },
    ]);
    expect(t).toEqual({ novos: 1, atualizados: 1 });
    expect((await db.parceiros.get('114'))?.nome).toBe('NOVO NOME');
    const c = await criarCondicaoPendente(db, '30/60/90 dias', [30, 60, 90]);
    expect(c.origem).toBe('pendente_sap');
    expect(c.descricao).toBe('30/60/90 DIAS');
    db.close();
  });
});
