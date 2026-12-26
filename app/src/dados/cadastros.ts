/**
 * Cadastros vindos do SAP (BPs e condições de pagamento), importados por
 * planilha enquanto não há integração.
 */
import type { BancoLocal } from './banco-local';
import { ErroDeRegra } from './compra';
import { podeFazer } from './sessao';
import type { CondicaoPagamento, ParceiroBP, Usuario } from '../dominio/compra/tipos';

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

/**
 * Fornecedor criado na oportunidade com o nº BP. Fica "pendente SAP" até a
 * importação trazer o cadastro oficial, que substitui este.
 */
export async function criarFornecedor(db: BancoLocal, u: Usuario, f: { numeroBP: string; nome: string; cpfCnpj?: string }): Promise<ParceiroBP> {
  const numeroBP = f.numeroBP.trim();
  const nome = f.nome.trim().replace(/\s+/g, ' ').toUpperCase();
  const erros: string[] = [];
  if (!podeFazer(u, 'originador') && !podeFazer(u, 'financeiro')) erros.push('Seu cargo não permite cadastrar fornecedor.');
  if (!/^\d{1,10}$/.test(numeroBP)) erros.push('Informe o nº BP do SAP, só com números.');
  if (nome.length < 3) erros.push('Informe o nome do fornecedor.');
  const doc = (f.cpfCnpj ?? '').replace(/\D/g, '');
  if (doc && doc.length !== 11 && doc.length !== 14) erros.push('O CPF tem 11 números e o CNPJ tem 14.');
  if (erros.length) throw new ErroDeRegra(erros);
  return db.transaction('rw', db.parceiros, async () => {
    const atual = await db.parceiros.get(numeroBP);
    if (atual) throw new ErroDeRegra([`O BP ${numeroBP} já é de ${atual.nome}.${atual.tipos.includes('fornecedor') ? ' Escolha na lista de fornecedores.' : ' Ele está cadastrado, mas não como fornecedor: ajuste no SAP e importe de novo.'}`]);
    const novo: ParceiroBP = { numeroBP, nome, ...(doc && { cpfCnpj: doc }), tipos: ['fornecedor'], origem: 'pendente_sap', atualizadoEm: new Date().toISOString() };
    await db.parceiros.add(novo);
    return novo;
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
