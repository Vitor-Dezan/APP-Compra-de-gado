/** Gravação da plataforma de venda. Grava no aparelho e a sincronização leva para a nuvem. */
import type { BancoLocal } from './banco-local';
import { ErroDeRegra } from './compra';
import { novoId } from './oportunidades';
import { podeMexer } from '../dominio/acessos';
import { hojeISO } from '../dominio/compra/datas';
import { comFechamentos, validarDerivativo } from '../dominio/venda/derivativo';
import { igual, juntar } from './sincronizacao';
import type { ParceiroBP, Usuario } from '../dominio/compra/tipos';
import { nomeFrigorifico, type FrigorificoLido } from '../dominio/venda/frigorificos';
import type { LoteMultbovinos } from '../integracoes/multbovinos-lotes';
import type { Importacao } from '../dominio/venda/planilha';
import { mudancasCongeladas, type Congelados } from '../dominio/congelar';
import { planoDaCalculadora } from '../dominio/venda/lote-calculado';
import { congeladosLote, congeladosPosicao, congeladosTrava, podeRefazer, semPlanoRefeito, soMultbovinos, temTrava } from '../dominio/venda/congelar';
import { comEmbarques, contratosAbertos, contratosDoLote, partesDaTrava, repartir, idEscolhaAparte, juntarPosicoes, nomesDeLote, normalizarLote, sisbovDoLote, travasSemLote, type CompraDoApp, type Embarque, type Liquidacao, type Lote, type PosicaoGravada, type Trava } from '../dominio/venda/plataforma';
import type { AvisoEmbarque } from '../dominio/venda/dia-embarque';
import { vencimentoTrava } from '../dominio/venda/trava';

export type TabelaVenda = 'posicoes' | 'travas' | 'lotes' | 'avisosEmbarque';
interface Registros { posicoes: PosicaoGravada; travas: Trava; lotes: Lote; avisosEmbarque: AvisoEmbarque }
const agora = () => new Date().toISOString();

function exigir(u: Usuario, p: 'lotes' | 'travas') {
  if (!podeMexer(u, p)) throw new ErroDeRegra([`Seu acesso não permite mudar ${p === 'lotes' ? 'lotes e avisos' : 'compras a travar e travas'}. Peça ao Gestor.`]);
}
const PROCESSO_DE = { posicoes: 'travas', travas: 'travas', lotes: 'lotes', avisosEmbarque: 'lotes' } as const;
/** com o que os fechamentos da B3 dizem dela hoje */
const lerTrava = async (db: BancoLocal, id: string) => {
  const t = await db.travas.get(id);
  return t && comFechamentos(t, await db.fechamentosB3.toArray(), hojeISO());
};
const CALCULADOS = { lotes: ['embarcadoEm', 'embarques', 'acerto', 'prazo'], travas: ['acumulado', 'acumulando', 'tocouEm'], posicoes: [], avisosEmbarque: [] } as const;
const semCalculados = <T extends object>(tabela: TabelaVenda, reg: T): T => {
  const r = { ...reg } as Record<string, unknown>;
  for (const k of CALCULADOS[tabela]) delete r[k];
  return r as T;
};

/** Campos já congelados do registro, como está gravado agora. */
async function congeladosDe(db: BancoLocal, tabela: TabelaVenda, reg: { id: string }): Promise<{ campos: Congelados; livre?: (depois: Lote) => boolean; plano?: (depois: Lote) => Partial<Lote> | null }> {
  if (tabela === 'travas') return { campos: congeladosTrava(await db.travas.get(reg.id)) };
  if (tabela === 'posicoes') {
    const antes = (await db.posicoes.get(reg.id)) ?? { id: reg.id, origem: (reg as PosicaoGravada).origem };
    return { campos: congeladosPosicao(antes, await db.travas.toArray(), await db.lotes.toArray()) };
  }
  if (tabela !== 'lotes') return { campos: {} };
  const gravado = await db.lotes.get(reg.id);
  const antes = gravado && comEmbarques([gravado], await db.embarques.toArray(), await db.lotesMultbovinos.toArray())[0];
  const noMb = antes && (await db.lotesMultbovinos.toArray()).find((m) => m.nome === normalizarLote(antes.nome));
  const plano = noMb && podeRefazer(antes, noMb.retrato) ? (depois: Lote) => planoDaCalculadora(noMb, antes.fazenda, depois.castrado) : undefined;
  return { plano, campos: congeladosLote(antes, await db.travas.toArray()), livre: antes && ((depois) => soMultbovinos({ ...gravado!, embarcadoEm: antes.embarcadoEm }, depois)) };
}

/**
 * `base` = versão que a tela abriu: preserva o que a outra pessoa gravou no
 * meio tempo. Campo de etapa concluída é recusado, a não ser na `correcao` do Gestor.
 */
export async function salvarVenda<K extends TabelaVenda>(db: BancoLocal, u: Usuario, tabela: K, reg: Registros[K], base?: Registros[K], correcao = false): Promise<void> {
  exigir(u, PROCESSO_DE[tabela]);
  if (correcao && u.perfis.includes('gestor')) return gravar(db, u, tabela, reg, base);
  const { campos, livre, plano } = await congeladosDe(db, tabela, reg);
  return gravar(db, u, tabela, reg, base, (antes, depois) => {
    if (livre?.(depois as Lote)) return [];
    const novo = plano?.(depois as Lote);
    return mudancasCongeladas(novo ? semPlanoRefeito(campos, depois as Lote, novo) : campos, antes, depois);
  });
}

/** Gravação do próprio sistema (ligar trava ao lote, trocar o nome antigo), sem a conferência dos campos congelados. */
async function gravar<K extends TabelaVenda>(db: BancoLocal, u: Usuario, tabela: K, reg: Registros[K], base?: Registros[K], conferir?: (antes: unknown, depois: unknown) => string[]): Promise<void> {
  const t = db.table(tabela);
  await db.transaction('rw', t, async () => {
    const antes = (await t.get(reg.id)) as Registros[K] | undefined;
    // compra de gado só entra pelo aplicativo de compra; aqui só se divide uma que já existe
    const p = reg as Partial<PosicaoGravada>;
    if (tabela === 'posicoes' && !antes && p.origem !== 'compra' && !(p.separadaDe && (await db.posicoes.get(p.separadaDe))))
      throw new ErroDeRegra(['Compra de gado entra só pelo aplicativo de compra.']);
    const junto = { ...(base && antes ? juntar(base, reg, antes) : reg) };
    // compra do app sem nada gravado também congela: o que chega aqui já é mudança
    const erros = conferir && (antes || tabela === 'posicoes') ? conferir(antes ?? {}, junto) : [];
    if (erros.length) throw new ErroDeRegra(erros);
    const carimbo = antes ? { alteradoEm: agora(), alteradoPor: u.id } : { criadoEm: agora(), criadoPor: u.id };
    // embarque e acerto são do Multbovinos, e o acumulado, da B3: não ficam gravados
    await t.put({ ...semCalculados(tabela, junto), ...carimbo, sincronizado: 0 });
  });
}

export async function excluirVenda(db: BancoLocal, u: Usuario, tabela: TabelaVenda, id: string): Promise<void> {
  exigir(u, PROCESSO_DE[tabela]);
  const erro = await impedeExcluir(db, u, tabela, id);
  if (erro) throw new ErroDeRegra([erro]);
  await db.transaction('rw', db.table(tabela), db.exclusoes, async () => {
    await db.table(tabela).delete(id);
    await db.exclusoes.put({ chave: `${tabela}|${id}`, colecao: tabela, id });
  });
}

/** Excluir no meio do processo perderia a informação: desfaz antes a etapa seguinte. */
async function impedeExcluir(db: BancoLocal, u: Usuario, tabela: TabelaVenda, id: string): Promise<string | undefined> {
  const gestor = u.perfis.includes('gestor');
  if (tabela === 'posicoes' && (await db.travas.filter((t) => t.posicaoId === id).count())) return 'Exclua antes as travas desta compra.';
  if (tabela === 'travas') {
    const t = await db.travas.get(id);
    if (t?.liquidacoes.length) return 'Esta trava já tem contrato liquidado ou rolado. Desfaça antes esse lançamento.';
    if (t && !gestor && (t.lote || t.rolagemDe)) return 'Esta trava já está no lote. Só o Gestor exclui.';
  }
  if (tabela === 'lotes' && !gestor) {
    const l = await db.lotes.get(id);
    if (l && temTrava(l, await db.travas.toArray())) return 'Este lote já tem trava. Só o Gestor exclui.';
  }
  return undefined;
}

/**
 * Em quantos apartes vender uma compra que veio do app. Não deixa sumir linha
 * que já tem trava.
 */
export async function escolherApartes(db: BancoLocal, u: Usuario, compra: CompraDoApp, n: number, correcao = false): Promise<void> {
  exigir(u, 'travas');
  if (!Number.isInteger(n) || n < 1 || n > 20) throw new ErroDeRegra(['Informe de 1 a 20 apartes.']);
  const id = idEscolhaAparte(compra.op.id);
  await db.transaction('rw', db.posicoes, db.travas, db.lotes, async () => {
    const gravadas = await db.posicoes.toArray();
    const linhas = (lista: PosicaoGravada[]) => juntarPosicoes([compra], lista.filter((g) => g.origem === 'compra')).map((p) => p.id);
    const antes = gravadas.find((g) => g.id === id);
    const registro: PosicaoGravada = { ...antes, id, origem: 'compra', oportunidadeId: compra.op.id, apartesEscolhidos: n };
    const atuais = linhas(gravadas);
    if (!(correcao && u.perfis.includes('gestor'))) {
      const presa = (x: { posicaoId?: string }) => !!x.posicaoId && atuais.includes(x.posicaoId);
      if (await db.travas.filter(presa).count()) throw new ErroDeRegra(['Um aparte desta compra já tem trava. Só o Gestor muda a quantidade de apartes.']);
      if (await db.lotes.filter(presa).count()) throw new ErroDeRegra(['Um aparte desta compra já virou lote. Só o Gestor muda a quantidade de apartes.']);
    }
    const depois = new Set(linhas([...gravadas.filter((g) => g.id !== id), registro]));
    const somem = atuais.filter((x) => !depois.has(x));
    if (await db.travas.filter((t) => !!t.posicaoId && somem.includes(t.posicaoId)).count()) throw new ErroDeRegra(['Já existe trava em um aparte que sairia da lista. Ligue essa trava a outro aparte antes de diminuir.']);
    await db.posicoes.put({ ...registro, ...(antes ? { alteradoEm: agora(), alteradoPor: u.id } : { criadoEm: agora(), criadoPor: u.id }), sincronizado: 0 });
  });
}

function validarLiquidacao(t: Trava, l: Omit<Liquidacao, 'id'>) {
  const erros: string[] = [];
  if (!l.data) erros.push('Informe a data.');
  else if (t.mesVencimento && l.data > vencimentoTrava(t.mesVencimento)) erros.push(`Esta trava termina em ${vencimentoTrava(t.mesVencimento).split('-').reverse().join('/')}. A data não pode ser depois disso.`);
  if (!(l.contratos > 0)) erros.push('Informe quantos contratos.');
  // o acumulador fixa pedaços de contrato; o encerramento é em contratos inteiros
  else if (l.contratos > (t.acumulado == null ? contratosAbertos(t) : Math.ceil(contratosAbertos(t)))) erros.push(`A trava tem só ${contratosAbertos(t).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} contratos em aberto.`);
  else if (l.lote && partesDaTrava(t) && nomesDeLote(t.lote).includes(normalizarLote(l.lote)) && l.contratos > Math.ceil(contratosDoLote(t, l.lote)))
    erros.push(`O lote ${l.lote} tem só ${Math.ceil(contratosDoLote(t, l.lote))} contratos em aberto nesta trava.`);
  if (t.ferramenta !== 'termo' && !(l.preco && l.preco > 0)) erros.push('Informe o preço de liquidação.');
  if (erros.length) throw new ErroDeRegra(erros);
}

export async function liquidarTrava(db: BancoLocal, u: Usuario, id: string, l: Omit<Liquidacao, 'id'>): Promise<void> {
  exigir(u, 'travas');
  await db.transaction('rw', db.travas, db.fechamentosB3, async () => {
    const t = await lerTrava(db, id);
    if (!t) throw new ErroDeRegra(['Trava não encontrada.']);
    validarLiquidacao(t, l);
    await db.travas.put({ ...semCalculados('travas', t), liquidacoes: [...t.liquidacoes, { ...l, id: novoId() }], alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
  });
}

export async function desfazerLiquidacao(db: BancoLocal, u: Usuario, id: string, liquidacaoId: string): Promise<void> {
  exigir(u, 'travas');
  await db.transaction('rw', db.travas, db.solicitacoes, async () => {
    const t = await db.travas.get(id);
    if (!t) return;
    const l = t.liquidacoes.find((x) => x.id === liquidacaoId);
    if (l?.tipo === 'rolagem' && (await db.travas.filter((x) => x.rolagemDe === id).count())) throw new ErroDeRegra(['Exclua antes a trava nova que nasceu desta rolagem.']);
    const lote = l?.loteRolado && !nomesDeLote(t.lote).includes(l.loteRolado) ? [l.loteRolado, t.lote].filter(Boolean).join(' / ') : t.lote;
    await db.travas.put({ ...t, lote, liquidacoes: t.liquidacoes.filter((x) => x.id !== liquidacaoId), alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
    // veio da mesa: o pedido volta a esperar o lançamento
    for (const s of await db.solicitacoes.where('travaId').equals(id).filter((x) => x.execucoes.some((e) => e.id === liquidacaoId)).toArray())
      await db.solicitacoes.put({ ...s, situacao: s.situacao === 'lancada' ? 'enviada' : s.situacao, execucoes: s.execucoes.filter((e) => e.id !== liquidacaoId), alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
  });
}

/** Rolagem: encerra os contratos na trava atual e abre outra no novo mês, com os mesmos vínculos. */
export async function rolarTrava(
  db: BancoLocal, u: Usuario, id: string,
  p: { data: string; contratos: number; precoSaida?: number; /** rola só a parte deste lote */ soLote?: string;
    nova: Pick<Trava, 'mesVencimento' | 'valorTravado' | 'ferramenta' | 'contraparte' | 'base' | 'angus' | 'bonificacoes' | 'custoOpcao' | 'gatilho' | 'porDia' | 'inicio' | 'expiracao' | 'call' | 'barreira' | 'fechamento'> },
): Promise<string> {
  exigir(u, 'travas');
  return db.transaction('rw', db.travas, db.fechamentosB3, async () => {
    const t = await lerTrava(db, id);
    if (!t) throw new ErroDeRegra(['Trava não encontrada.']);
    if (t.acumulando) throw new ErroDeRegra(['O acumulador ainda está correndo. Role depois do último pregão.']);
    validarLiquidacao(t, { data: p.data, contratos: p.contratos, preco: p.precoSaida, tipo: 'rolagem' });
    if (!p.nova.mesVencimento || p.nova.mesVencimento <= t.mesVencimento) throw new ErroDeRegra(['O novo vencimento precisa ser depois do atual.']);
    if (!(p.nova.valorTravado > 0) || (p.nova.ferramenta !== 'termo' && !p.nova.contraparte.trim())) throw new ErroDeRegra(['Informe o valor travado e o banco da nova trava.']);
    const faltam = validarDerivativo({ id: '', liquidacoes: [], data: p.data, contratos: p.contratos, ...p.nova });
    if (faltam.length) throw new ErroDeRegra(faltam);
    const nomes = nomesDeLote(t.lote);
    const rolado = p.soLote && nomes.length > 1 && nomes.includes(normalizarLote(p.soLote)) ? normalizarLote(p.soLote) : undefined;
    // o lote só sai da trava antiga quando a parte dele foi rolada inteira
    const sai = rolado && p.contratos >= Math.floor(contratosDoLote(t, rolado));
    await liquidarTrava(db, u, id, { data: p.data, contratos: p.contratos, preco: p.precoSaida, tipo: 'rolagem', ...(rolado && { lote: rolado }), ...(sai && { loteRolado: rolado }) });
    if (sai) await db.travas.update(id, { lote: nomes.filter((x) => x !== rolado).join(' / ') });
    // rolou a trava toda: a nova leva a divisão entre os lotes
    const partes = !rolado && nomes.length > 1 && partesDaTrava(t) ? repartir(nomes.map((n) => contratosDoLote(t, n)), p.contratos) : undefined;
    const levam = nomes.filter((_, k) => !partes || partes[k] > 0);
    const novo = novoId();
    await db.travas.add({
      ...p.nova, id: novo, data: p.data, contratos: p.contratos, liquidacoes: [], rolagemDe: id,
      posicaoId: t.posicaoId, pedido: t.pedido, lote: rolado ?? (partes ? levam.join(' / ') : t.lote), ...(partes && levam.length > 1 && { porLote: Object.fromEntries(nomes.flatMap((n, k) => (partes[k] > 0 ? [[n, partes[k]]] : []))) }), fazenda: t.fazenda, sexoRaca: t.sexoRaca, cabecas: rolado ? undefined : t.cabecas,
      criadoEm: agora(), criadoPor: u.id, sincronizado: 0,
    });
    return novo;
  });
}

export interface ResultadoImportar { novos: number; atualizados: number; mantidos: number }

/** Importa a planilha. O que já foi alterado na plataforma não é sobrescrito. */
export async function importarPlanilha(db: BancoLocal, u: Usuario, imp: Pick<Importacao, 'posicoes' | 'travas' | 'lotes'>): Promise<ResultadoImportar> {
  exigir(u, 'lotes');
  exigir(u, 'travas');
  const r = { novos: 0, atualizados: 0, mantidos: 0 };
  await db.transaction('rw', db.posicoes, db.travas, db.lotes, async () => {
    for (const tabela of ['posicoes', 'travas', 'lotes'] as const) {
      const t = db.table(tabela);
      const antigos = (await t.bulkGet(imp[tabela].map((x) => x.id))) as (Partial<Lote> | undefined)[];
      const gravar = imp[tabela].flatMap((x, k) => {
        const a = antigos[k];
        if (a?.alteradoEm) { r.mantidos++; return []; }
        if (a) r.atualizados++; else r.novos++;
        return [{ ...x, criadoEm: a?.criadoEm ?? agora(), criadoPor: a?.criadoPor ?? u.id, sincronizado: 0 as const }];
      });
      await t.bulkPut(gravar);
    }
  });
  return r;
}

/** Trava lançada antes do lote: passa a mostrar o lote da compra (lote digitado na própria trava não muda). */
export async function ligarTravasAoLote(db: BancoLocal, u: Usuario, posicaoId: string, antes: string | undefined, lote: string | undefined): Promise<void> {
  if (!lote || lote === antes) return;
  for (const t of await db.travas.filter((x) => x.posicaoId === posicaoId && (!x.lote || x.lote === antes)).toArray())
    await gravar(db, u, 'travas', { ...t, lote });
}

/** Lotes da planilha com o nome antigo do frigorífico passam para o do cadastro, com nº BP. */
export async function trocarFrigorifico(db: BancoLocal, u: Usuario, nomeAntigo: string, novo: { numeroBP: string; nome: string }, menos?: string): Promise<number> {
  const lotes = await db.lotes.filter((l) => !l.frigorificoBP && l.frigorifico === nomeAntigo && l.id !== menos).toArray();
  for (const l of lotes) await gravar(db, u, 'lotes', { ...l, frigorifico: novo.nome, frigorificoBP: novo.numeroBP }, l);
  return lotes.length;
}

/**
 * Carga dos BPs de frigorífico e cliente. Quem já existe ganha o tipo e os dados do SAP, sem perder banco nem
 * os outros tipos. Se o nome ou a cidade mudou no SAP, os lotes e avisos desse BP acompanham.
 */
export async function importarFrigorificos(db: BancoLocal, u: Usuario, lidos: FrigorificoLido[]): Promise<{ novos: number; atualizados: number }> {
  exigir(u, 'lotes');
  return db.transaction('rw', db.parceiros, db.lotes, db.avisosEmbarque, async () => {
    let novos = 0;
    for (const f of lidos) {
      const antes = await db.parceiros.get(f.numeroBP);
      if (!antes) novos++;
      const p: ParceiroBP = { ...antes, ...f, tipos: [...new Set([...(antes?.tipos ?? []), 'frigorifico' as const])], origem: 'sap', atualizadoEm: agora() };
      await db.parceiros.put(p);
      const nome = nomeFrigorifico(p);
      const velho = antes && nomeFrigorifico(antes);
      if (!velho) continue;
      for (const l of await db.lotes.filter((x) => x.frigorificoBP === f.numeroBP && x.frigorifico !== nome).toArray()) await gravar(db, u, 'lotes', { ...l, frigorifico: nome }, l);
      if (velho !== nome) for (const a of await db.avisosEmbarque.filter((x) => x.frigorifico === velho).toArray()) await gravar(db, u, 'avisosEmbarque', { ...a, frigorifico: nome }, a);
    }
    return { novos, atualizados: lidos.length - novos };
  });
}

/** Sai da lista de frigoríficos. O cadastro do BP continua, para quem também é fornecedor. */
export async function tirarFrigorifico(db: BancoLocal, u: Usuario, numeroBP: string): Promise<void> {
  exigir(u, 'lotes');
  await db.transaction('rw', db.parceiros, db.lotes, async () => {
    const p = await db.parceiros.get(numeroBP);
    if (!p) return;
    const lotes = (await db.lotes.filter((l) => l.frigorificoBP === numeroBP).toArray()).map((l) => l.nome);
    if (lotes.length) throw new ErroDeRegra([`${p.nome} está em ${lotes.length === 1 ? 'um lote' : `${lotes.length} lotes`}: ${lotes.slice(0, 5).join(', ')}${lotes.length > 5 ? '…' : ''}. Troque antes o frigorífico.`]);
    await db.parceiros.put({ ...p, tipos: p.tipos.filter((t) => t !== 'frigorifico'), atualizadoEm: agora() });
  });
}

/** Lote novo: grava e já liga ao aparte ou à compra de onde nasceu. */
export async function criarLote(db: BancoLocal, u: Usuario, lote: Lote): Promise<void> {
  await db.transaction('rw', db.lotes, db.posicoes, db.travas, async () => {
    const soltas = travasSemLote(lote.posicaoId, await db.travas.toArray(), await db.lotes.toArray());
    await gravar(db, u, 'lotes', lote);
    if (!lote.posicaoId) return;
    // o valor travado acompanha o lote, mesmo que ele nasça com outro nome
    for (const t of soltas) await gravar(db, u, 'travas', { ...t, lote: normalizarLote(lote.nome) });
    const g = await db.posicoes.get(lote.posicaoId);
    const nomes = (g?.lote ?? '').split(/[/;,]/).map((x) => x.trim()).filter(Boolean);
    if (nomes.some((x) => normalizarLote(x) === normalizarLote(lote.nome))) return;
    // compra do app sem nada gravado ainda: nasce só o registro do lote
    await gravar(db, u, 'posicoes', { ...(g ?? { id: lote.posicaoId, origem: 'compra' as const }), lote: [...nomes, lote.nome].join(' / ') });
    await ligarTravasAoLote(db, u, lote.posicaoId, g?.lote, [...nomes, lote.nome].join(' / '));
  });
}

export interface ResultadoMultbovinos { atualizados: string[]; novos: LoteMultbovinos[]; repetidos: string[] }

/** Guarda o retrato nos lotes que já existem; os que faltam são devolvidos para cadastrar. */
export async function aplicarMultbovinos(db: BancoLocal, u: Usuario, lotes: LoteMultbovinos[]): Promise<ResultadoMultbovinos> {
  exigir(u, 'lotes');
  const r: ResultadoMultbovinos = { atualizados: [], novos: [], repetidos: [] };
  await db.transaction('rw', db.lotes, db.lotesMultbovinos, async () => {
    // fica guardado para buscar na hora de escolher ou criar o lote finalidade
    await db.lotesMultbovinos.bulkPut(lotes.map((m) => ({ ...m, id: m.nome, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 as const })));
    const todos = await db.lotes.toArray();
    for (const m of lotes) {
      const mesmos = todos.filter((l) => normalizarLote(l.nome) === m.nome);
      const ativos = mesmos.filter((l) => !l.embarcadoEm);
      if (!mesmos.length) r.novos.push(m);
      else if (ativos.length > 1) r.repetidos.push(m.nome);
      else if (ativos.length) {
        const l = ativos[0];
        const dataSisbov = sisbovDoLote(m.retrato) ?? l.dataSisbov;
        await db.lotes.put({ ...l, multbovinos: m.retrato, dataSisbov, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });
        r.atualizados.push(l.nome);
      }
    }
  });
  return r;
}

/**
 * Embarques do Multbovinos: grava só o que é novo ou mudou. Relatório sem os
 * valores não apaga o acerto que já tinha vindo. Venda que sumiu de lá (foi
 * desfeita) fica com zero cabeças e deixa de aparecer.
 */
export async function gravarEmbarques(db: BancoLocal, u: Usuario, embarques: Embarque[]): Promise<number> {
  exigir(u, 'lotes');
  return db.transaction('rw', db.embarques, async () => {
    const gravados = await db.embarques.toArray();
    const antes = new Map(gravados.map((g) => [g.id, g]));
    const vieram = new Set(embarques.map((e) => e.id));
    const desde = new Map<string | undefined, string>();
    for (const e of embarques) if (e.data < (desde.get(e.propriedade) ?? '9')) desde.set(e.propriedade, e.data);
    const desfeitos = gravados.filter((g) => g.cabecas && !vieram.has(g.id) && g.data > (desde.get(g.propriedade) ?? '9'))
      .map((g) => ({ ...g, cabecas: 0, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 as const }));
    const mudou = embarques.flatMap((x) => {
      const a = antes.get(x.id);
      const e = !x.acerto && a?.acerto ? { ...x, acerto: a.acerto } : x;
      if (a) { const { sincronizado: _s, criadoEm: _c, criadoPor: _p, alteradoEm: _e, alteradoPor: _q, ...ja } = a; if (igual(ja, e)) return []; }
      return [{ ...e, criadoEm: a?.criadoEm ?? agora(), criadoPor: a?.criadoPor ?? u.id, ...(a && { alteradoEm: agora(), alteradoPor: u.id }), sincronizado: 0 as const }];
    });
    await db.embarques.bulkPut([...mudou, ...desfeitos]);
    return mudou.length + desfeitos.length;
  });
}

/** Compras finalizadas no app de compra, com tudo o que a venda precisa. */
export async function comprasFinalizadas(db: BancoLocal): Promise<CompraDoApp[]> {
  const ops = await db.oportunidades.where('status').equals('compra_finalizada').toArray();
  const [negs, mapas, cotacoes, parceiros] = await Promise.all([db.negociacoes.toArray(), db.mapas.toArray(), db.cotacoes.toArray(), db.parceiros.toArray()]);
  return Promise.all(ops.map(async (op) => {
    const neg = negs.find((n) => n.oportunidadeId === op.id);
    const gtas = neg ? await db.gtas.where('negociacaoId').equals(neg.id).toArray() : [];
    return {
      op, neg, gtas,
      desembarques: await db.desembarques.where('gtaId').anyOf(gtas.map((g) => g.id)).toArray(),
      animais: await db.animais.where('mapaId').anyOf(mapas.filter((m) => m.oportunidadeId === op.id).map((m) => m.id)).toArray(),
      cotacao: cotacoes.find((c) => c.id === op.cotacaoId || c.oportunidadeId === op.id),
      fornecedor: parceiros.find((p) => p.numeroBP === op.fornecedorBP)?.nome ?? op.fornecedorBP,
    };
  }));
}
