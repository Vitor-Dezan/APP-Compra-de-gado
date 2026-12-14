/**
 * Cotações salvas da calculadora (o "previsto"). A oportunidade criada a
 * partir de uma cotação fica ligada a ela para o histórico previsto × realizado.
 */
import type { BancoLocal } from './banco-local';
import { novoId } from './oportunidades';
import type { Cotacao, Usuario } from '../dominio/compra/tipos';

export async function salvarCotacao(
  db: BancoLocal,
  u: Usuario,
  dados: Omit<Cotacao, 'id' | 'criadoEm' | 'criadoPor'>,
): Promise<Cotacao> {
  const c: Cotacao = { ...dados, id: novoId(), criadoEm: new Date().toISOString(), criadoPor: u.id };
  await db.transaction('rw', db.cotacoes, db.auditoria, async () => {
    await db.cotacoes.add({ ...c, sincronizado: 0 });
    await db.auditoria.add({
      id: novoId(), entidade: 'cotacao', entidadeId: c.id, acao: 'criar', valorNovo: { valorMaximo: c.valorMaximo },
      em: c.criadoEm, por: u.id, sincronizado: 0,
    });
  });
  return c;
}

/** Liga a cotação à oportunidade criada com ela. */
export async function vincularCotacao(db: BancoLocal, cotacaoId: string, oportunidadeId: string) {
  await db.cotacoes.update(cotacaoId, { oportunidadeId, sincronizado: 0 });
}
