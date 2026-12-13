import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { criarOportunidade, novoItem, NUMERO_INICIAL_OPORTUNIDADE, salvarOportunidade } from './oportunidades';
import { semear } from './semente';
import type { Usuario } from '../dominio/compra/tipos';

const u: Usuario = { id: 'u1', nome: 'Teste', email: '', perfis: ['originador'], ativo: true };
const base = () => ({
  controle: 'Lote teste', fornecedorBP: '114', fazendaId: 'Verde' as const, responsavelTecnicoId: 'rt-2',
  tipoCompra: 'normal' as const, itens: [novoItem()],
});

describe('repositório de oportunidades', () => {
  it('numera a partir de 1045 (depois da 1044 do AgriX), sem repetir', async () => {
    const db = new BancoLocal('teste-num');
    await semear(db); // traz a 1044 de exemplo
    const a = await criarOportunidade(db, u, base());
    const b = await criarOportunidade(db, u, base());
    expect(a.numero).toBe(NUMERO_INICIAL_OPORTUNIDADE);
    expect(b.numero).toBe(NUMERO_INICIAL_OPORTUNIDADE + 1);
    expect(a.status).toBe('oportunidade_aberta');
    expect(a.criadoPor).toBe('u1');
    expect(a.criadoEm).toMatch(/^\d{4}-\d\d-\d\dT/);
    db.close();
  });

  it('grava data, usuário e log de auditoria das alterações de valor e quantidade', async () => {
    const db = new BancoLocal('teste-aud');
    const op = await criarOportunidade(db, u, base());
    const it0 = op.itens[0];
    await salvarOportunidade(db, u, {
      ...op,
      comissaoTotal: 31600,
      itens: [{ ...it0, quantidade: 50, valorArrobaNegociado: 476.36 }, novoItem()],
    });
    const salva = await db.oportunidades.get(op.id);
    expect(salva?.alteradoPor).toBe('u1');
    const log = await db.auditoria.where('entidadeId').anyOf(op.id, it0.id).toArray();
    const campos = log.map((r) => `${r.acao}:${r.campo ?? ''}`).sort();
    expect(campos).toEqual(['alterar:comissaoTotal', 'alterar:quantidade', 'alterar:valorArrobaNegociado', 'criar:']);
    expect(await db.auditoria.where('entidade').equals('item').count()).toBe(3); // 2 alterações + 1 linha nova
    db.close();
  });
});
