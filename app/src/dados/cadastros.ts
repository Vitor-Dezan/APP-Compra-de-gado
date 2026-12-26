/**
 * Cadastros vindos do SAP (BPs e condições de pagamento), importados por
 * planilha enquanto não há integração.
 */
import type { BancoLocal } from './banco-local';
import { ErroDeRegra } from './compra';
import { podeFazer } from './sessao';
import type { CondicaoPagamento, LocalRecepcao, ParceiroBP, Usuario } from '../dominio/compra/tipos';

/**
 * Grava os BPs importados. O SAP manda: o registro importado substitui o do
 * app, inclusive um criado aqui aguardando o SAP. BPs que não vieram ficam.
 */
export async function importarBPs(db: BancoLocal, bps: ParceiroBP[]): Promise<{ novos: number; atualizados: number }> {
  return db.transaction('rw', db.parceiros, async () => {
    const antes = (await db.parceiros.bulkGet(bps.map((b) => b.numeroBP))).filter((b) => !!b);
    const existentes = new Set(antes.map((b) => b.numeroBP));
    // quem foi marcado como frigorífico no app continua sendo, mesmo que a planilha não diga
    const frigorificos = new Set(antes.filter((b) => b.tipos.includes('frigorifico')).map((b) => b.numeroBP));
    await db.parceiros.bulkPut(bps.map((b) => (frigorificos.has(b.numeroBP) && !b.tipos.includes('frigorifico') ? { ...b, tipos: [...b.tipos, 'frigorifico' as const] } : b)));
    const atualizados = bps.filter((b) => existentes.has(b.numeroBP)).length;
    return { novos: bps.length - atualizados, atualizados };
  });
}

/**
 * Fornecedor criado na oportunidade, ou frigorífico criado no lote, com o nº BP. Fica "pendente SAP" até a
 * importação trazer o cadastro oficial, que substitui este.
 */
export async function criarParceiro(db: BancoLocal, u: Usuario, f: { numeroBP: string; nome: string; cpfCnpj?: string }, tipo: 'fornecedor' | 'frigorifico' = 'fornecedor'): Promise<ParceiroBP> {
  const rotulo = tipo === 'fornecedor' ? 'fornecedor' : 'frigorífico';
  const numeroBP = f.numeroBP.trim();
  const nome = f.nome.trim().replace(/\s+/g, ' ').toUpperCase();
  const erros: string[] = [];
  if (!podeFazer(u, 'originador') && !podeFazer(u, 'financeiro')) erros.push(`Seu cargo não permite cadastrar ${rotulo}.`);
  if (!/^\d{1,10}$/.test(numeroBP)) erros.push('Informe o nº BP do SAP, só com números.');
  if (nome.length < 3) erros.push(`Informe o nome do ${rotulo}.`);
  const doc = (f.cpfCnpj ?? '').replace(/\D/g, '');
  if (doc && doc.length !== 11 && doc.length !== 14) erros.push('O CPF tem 11 números e o CNPJ tem 14.');
  if (erros.length) throw new ErroDeRegra(erros);
  return db.transaction('rw', db.parceiros, async () => {
    const atual = await db.parceiros.get(numeroBP);
    // o mesmo BP pode ser fornecedor e frigorífico: só ganha mais um tipo, com o nome do cadastro
    if (atual && tipo === 'frigorifico' && !atual.tipos.includes(tipo)) {
      if (atual.nome.trim().toUpperCase() !== nome) throw new ErroDeRegra([`O BP ${numeroBP} já é de ${atual.nome}. Se for o mesmo, use esse nome.`]);
      const junto: ParceiroBP = { ...atual, tipos: [...atual.tipos, tipo], atualizadoEm: new Date().toISOString() };
      await db.parceiros.put(junto);
      return junto;
    }
    if (atual) throw new ErroDeRegra([`O BP ${numeroBP} já é de ${atual.nome}.${atual.tipos.includes(tipo) ? ' Escolha na lista.' : ' Ele está cadastrado, mas não como fornecedor: ajuste no SAP e importe de novo.'}`]);
    const novo: ParceiroBP = { numeroBP, nome, ...(doc && { cpfCnpj: doc }), tipos: [tipo], origem: 'pendente_sap', atualizadoEm: new Date().toISOString() };
    await db.parceiros.add(novo);
    return novo;
  });
}

export const podeCadastrarLocal = (u: Usuario) => podeFazer(u, 'recepcao') || podeFazer(u, 'financeiro');

/**
 * Baias, currais, pastos ou lotes de recepção. Aceita vários nomes de uma vez,
 * separados por vírgula. O id sai do nome: dois aparelhos cadastrando a mesma
 * baia não a duplicam, e cadastrar de novo uma fora de uso a traz de volta.
 */
export async function criarLocais(db: BancoLocal, u: Usuario, d: Omit<LocalRecepcao, 'id' | 'inativo'>): Promise<LocalRecepcao[]> {
  const nomes = [...new Set(d.nome.split(/[,;\n]/).map((n) => n.trim().replace(/\s+/g, ' ').toUpperCase()).filter(Boolean))];
  if (!podeCadastrarLocal(u)) throw new ErroDeRegra(['Seu cargo não permite cadastrar baia ou lote.']);
  if (!nomes.length) throw new ErroDeRegra([d.uso === 'lote' ? 'Informe o nome do lote.' : 'Informe o nome da baia, curral ou pasto.']);
  return db.transaction('rw', db.locaisRecepcao, async () => {
    const novos = nomes.map((nome): LocalRecepcao => ({
      id: [d.fazendaId, d.uso, nome].join('-').toLowerCase().replace(/\s+/g, '_'), fazendaId: d.fazendaId, uso: d.uso, nome,
      ...(d.uso === 'destino' && { tipoDestino: d.tipoDestino ?? 'Curral' }), ...(d.capacidade && { capacidade: d.capacidade }),
    }));
    const repetidos = (await db.locaisRecepcao.bulkGet(novos.map((n) => n.id))).filter((x) => x && !x.inativo);
    if (repetidos.length) throw new ErroDeRegra([`Já cadastrado: ${repetidos.map((x) => x!.nome).join(', ')}.`]);
    await db.locaisRecepcao.bulkPut(novos);
    return novos;
  });
}

/** Tira de uso (ou volta a usar). Não apaga: os desembarques antigos continuam com o nome. */
export async function usarLocal(db: BancoLocal, u: Usuario, id: string, emUso: boolean) {
  if (!podeCadastrarLocal(u)) throw new ErroDeRegra(['Seu cargo não permite mudar este cadastro.']);
  await db.locaisRecepcao.update(id, { inativo: emUso ? undefined : true });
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
