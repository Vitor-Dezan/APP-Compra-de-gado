/** Gravação dos pedidos à mesa. O preço executado entra na trava pelas regras de liquidar e rolar. */
import type { BancoLocal } from './banco-local';
import { ErroDeRegra } from './compra';
import { liquidarTrava, rolarTrava } from './venda';
import { podeMexer } from '../dominio/acessos';
import { hojeISO } from '../dominio/compra/datas';
import type { Usuario } from '../dominio/compra/tipos';
import { comFechamentos } from '../dominio/venda/derivativo';
import { type OperacaoNova, niveisDaNova, retratoDaTrava, retratoDoAcumulador, saldoDaMesa, validarSolicitacao, type SolicitacaoMesa } from '../dominio/venda/solicitacao';

const agora = () => new Date().toISOString();
const exigir = (u: Usuario) => { if (!podeMexer(u, 'travas')) throw new ErroDeRegra(['Seu acesso não permite mexer nas solicitações. Peça ao Gestor.']); };
const ler = async (db: BancoLocal, id: string) => { const s = await db.solicitacoes.get(id); if (!s) throw new ErroDeRegra(['Solicitação não encontrada.']); return s; };
const mudar = (db: BancoLocal, u: Usuario, s: SolicitacaoMesa) => db.solicitacoes.put({ ...s, alteradoEm: agora(), alteradoPor: u.id, sincronizado: 0 });

/** Cria ou corrige. Várias de uma vez: grava todas ou nenhuma. */
export async function salvarSolicitacoes(db: BancoLocal, u: Usuario, lista: SolicitacaoMesa[], hoje = hojeISO()): Promise<void> {
  exigir(u);
  await db.transaction('rw', db.solicitacoes, db.travas, db.fechamentosB3, async () => {
    const fechamentos = await db.fechamentosB3.toArray();
    const erros: string[] = [];
    for (const s of lista) {
      const todas = await db.solicitacoes.toArray();
      const antes = todas.find((x) => x.id === s.id);
      if (antes && antes.situacao !== 'pendente') throw new ErroDeRegra(['Este pedido já foi enviado à mesa. Cancele e faça outro.']);
      const t = await db.travas.get(s.travaId);
      const viva = t && comFechamentos(t, fechamentos, hoje);
      const e = validarSolicitacao(s, viva, todas, hoje);
      if (e.length) { erros.push(...(lista.length > 1 ? e.map((x) => `${s.lote ?? t?.lote ?? s.contraparte}: ${x}`) : e)); continue; }
      const numero = antes?.numero ?? Math.max(0, ...todas.map((x) => x.numero)) + 1;
      await db.solicitacoes.put({ ...s, ...retratoDaTrava(viva!), acumulador: retratoDoAcumulador(viva!, fechamentos, hoje), numero, situacao: 'pendente', execucoes: [], ...(antes ? { alteradoEm: agora(), alteradoPor: u.id } : { criadoEm: agora(), criadoPor: u.id }), sincronizado: 0 });
    }
    if (erros.length) throw new ErroDeRegra(erros);
  });
}

export async function marcarEnviadas(db: BancoLocal, u: Usuario, ids: string[]): Promise<void> {
  exigir(u);
  await db.transaction('rw', db.solicitacoes, async () => {
    for (const id of ids) { const s = await ler(db, id); if (s.situacao === 'pendente') await mudar(db, u, { ...s, situacao: 'enviada', enviadaEm: agora(), enviadaPor: u.id }); }
  });
}

/** Parte já executada continua lançada; o que faltava deixa de ser pedido. */
export async function cancelarSolicitacao(db: BancoLocal, u: Usuario, id: string, motivo: string): Promise<void> {
  exigir(u);
  if (!motivo.trim()) throw new ErroDeRegra(['Informe o motivo.']);
  await db.transaction('rw', db.solicitacoes, async () => {
    const s = await ler(db, id);
    if (s.situacao === 'lancada' || s.situacao === 'cancelada') throw new ErroDeRegra(['Esta solicitação já foi concluída.']);
    await mudar(db, u, { ...s, situacao: 'cancelada', motivo: motivo.trim() });
  });
}

/** A mesa executou: grava na trava e baixa o pedido, junto. Pode ser parcial. */
export async function lancarExecucao(db: BancoLocal, u: Usuario, id: string, x: { data: string; contratos: number; preco?: number; novoValor?: number; nova?: OperacaoNova }): Promise<string | undefined> {
  exigir(u);
  return db.transaction('rw', db.solicitacoes, db.travas, db.fechamentosB3, async () => {
    const s = await ler(db, id);
    if (s.situacao !== 'enviada') throw new ErroDeRegra(['Só dá para lançar o que está com a mesa.']);
    if (!(x.contratos > 0) || !Number.isInteger(x.contratos)) throw new ErroDeRegra(['Informe quantos contratos.']);
    if (x.contratos > saldoDaMesa(s)) throw new ErroDeRegra([`Faltam só ${saldoDaMesa(s)} contratos nesta solicitação.`]);
    if (x.data > hojeISO()) throw new ErroDeRegra(['A data da execução ainda não chegou.']);
    const t = await db.travas.get(s.travaId);
    if (!t) throw new ErroDeRegra(['A trava deste pedido foi excluída.']);
    let novaTravaId: string | undefined;
    if (s.tipo === 'liquidacao') await liquidarTrava(db, u, t.id, { data: x.data, contratos: x.contratos, preco: x.preco, tipo: 'liquidacao', ...(s.lote && { lote: s.lote }) });
    else novaTravaId = await rolarTrava(db, u, t.id, {
      data: x.data, contratos: x.contratos, precoSaida: x.preco, soLote: s.lote,
      nova: { mesVencimento: s.novoMes!, valorTravado: x.novoValor ?? 0, ferramenta: s.novaFerramenta ?? 'ndf', contraparte: s.novoBanco ?? (s.novaFerramenta === 'termo' ? '' : s.contraparte), base: t.base, angus: t.angus, bonificacoes: t.bonificacoes, ...niveisDaNova(s.novaFerramenta ?? 'ndf', x.nova ?? s.nova) },
    });
    const feita = (await db.travas.get(t.id))!.liquidacoes.at(-1)!;
    const depois: SolicitacaoMesa = { ...s, execucoes: [...s.execucoes, { id: feita.id, data: x.data, contratos: x.contratos, preco: x.preco!, ...(novaTravaId && { novoValor: x.novoValor, novaTravaId }) }] };
    await mudar(db, u, { ...depois, situacao: saldoDaMesa(depois) ? 'enviada' : 'lancada' });
    return novaTravaId;
  });
}
