/**
 * Cadastros vindos do SAP (BPs e condições de pagamento), importados por
 * planilha enquanto não há integração.
 */
import type { BancoLocal } from './banco-local';
import type { CondicaoPagamento, ParceiroBP } from '../dominio/compra/tipos';

/**
 * Grava os BPs importados. O SAP manda: o registro importado substitui o do
 * app, inclusive um criado aqui aguardando o SAP. BPs que não vieram ficam.
 */
export async function importarBPs(db: BancoLocal, bps: ParceiroBP[]): Promise<{ novos: number; atualizados: number }> {
  return db.transaction('rw', db.parceiros, async () => {
    const existentes = new Set((await db.parceiros.bulkGet(bps.map((b) => b.numeroBP))).filter(Boolean).map((b) => b!.numeroBP));
    await db.parceiros.bulkPut(bps);
    const atualizados = bps.filter((b) => existentes.has(b.numeroBP)).length;
    return { novos: bps.length - atualizados, atualizados };
  });
}

export async function importarCondicoes(db: BancoLocal, cs: CondicaoPagamento[]): Promise<number> {
  await db.condicoesPagamento.bulkPut(cs);
  return cs.length;
}

/**
 * Condição de pagamento que ainda não existe no SAP: fica marcada como
 * "pendente SAP" até a importação trazer a oficial.
 */
export async function criarCondicaoPendente(db: BancoLocal, descricao: string, dias: number[]): Promise<CondicaoPagamento> {
  const c: CondicaoPagamento = {
    codigo: 'APP-' + Date.now().toString(36).toUpperCase(),
    descricao: descricao.trim().toUpperCase(),
    parcelasDias: dias.length ? dias : [0],
    origem: 'pendente_sap',
  };
  await db.condicoesPagamento.add(c);
  return c;
}
