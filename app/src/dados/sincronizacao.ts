/**
 * Base única: o app grava primeiro no aparelho e troca os registros com a
 * nuvem (supabase/migrations/0003). Cada registro tem uma versão (rev). Se
 * outro aparelho gravou antes, os campos são juntados: o que só um lado mudou
 * vale; se os dois mudaram o mesmo campo, fica o de quem enviou por último e o
 * valor anterior continua no histórico da nuvem.
 */
import type { Table } from 'dexie';
import type { BancoLocal } from './banco-local';
import { podeVer } from '../dominio/acessos';
import type { Usuario } from '../dominio/compra/tipos';

type Dados = Record<string, unknown>;
export interface ItemEnvio { colecao: string; id: string; dados: Dados | null; excluido: boolean; rev: number | null }
export interface RespostaEnvio { situacao: 'ok' | 'conflito' | 'negado'; rev?: number; dados?: Dados }
export interface RegistroNuvem { colecao: string; id: string; dados: Dados; rev: number; excluido: boolean }

/** O que a sincronização precisa da nuvem (nos testes é trocado por um simulado). */
export interface Servidor {
  enviar(itens: ItemEnvio[]): Promise<RespostaEnvio[]>;
  baixar(desde: number, limite: number): Promise<RegistroNuvem[]>;
  enviarArquivo(id: string, blob: Blob): Promise<void>;
}

/** tabelas com a marca `sincronizado` */
const LANCAMENTOS = ['oportunidades', 'mapas', 'animais', 'negociacoes', 'gtas', 'desembarques', 'cotacoes', 'posicoes', 'travas', 'lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque', 'fechamentosB3', 'solicitacoes', 'orcamentos', 'rebanho', 'auditoria'] as const;
/** cadastros: poucos registros, a mudança é achada comparando com a última versão da nuvem */
const CADASTROS = ['parceiros', 'condicoesPagamento', 'responsaveis', 'locaisRecepcao'] as const;
const TODAS = [...LANCAMENTOS, ...CADASTROS] as const;
const LOTE = 200;

const tabela = (db: BancoLocal, c: string) => (db as unknown as Record<string, Table<Dados, string>>)[c];
const chave = (colecao: string, id: string) => colecao + '|' + id;

/** Como vai para a nuvem: sem a marca local e sem campos undefined. */
function limpo(r: Dados): Dados {
  const { sincronizado: _s, ...resto } = r;
  return JSON.parse(JSON.stringify(resto));
}

/** Comparação que não depende da ordem dos campos (o Postgres reordena). */
export function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a == null && b == null;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Dados;
  const y = b as Dados;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => igual(x[k], y[k]));
}

/** Junta campo a campo: `meu` só vence onde eu mudei em relação à `base`. */
export function juntar<T extends object>(base: Partial<T> | undefined, meu: T, deles: T): T {
  const b = (base ?? {}) as Dados;
  const m = meu as Dados;
  const saida: Dados = { ...(deles as Dados) };
  for (const k of new Set([...Object.keys(b), ...Object.keys(m)])) {
    if (igual(m[k], b[k])) continue;
    if (m[k] === undefined) delete saida[k];
    else saida[k] = m[k];
  }
  return saida as T;
}

const gravar = (c: string, dados: Dados, pendente: boolean): Dados =>
  (LANCAMENTOS as readonly string[]).includes(c) ? { ...dados, sincronizado: pendente ? 0 : 1 } : dados;

async function baixar(db: BancoLocal, s: Servidor) {
  for (;;) {
    const desde = (await db.contadores.get('nuvem.rev'))?.valor ?? 0;
    const regs = await s.baixar(desde, 500);
    if (!regs.length) return;
    await db.transaction('rw', [...TODAS.map((c) => tabela(db, c)), db.versoes, db.exclusoes, db.contadores], async () => {
      for (const r of regs) {
        const t = tabela(db, r.colecao);
        if (!t) continue; // coleção de uma versão mais nova do app
        const k = chave(r.colecao, r.id);
        if (r.excluido) {
          await t.delete(r.id);
          await db.exclusoes.delete(k);
          await db.versoes.put({ chave: k, rev: r.rev, base: r.dados });
          continue;
        }
        const v = await db.versoes.get(k);
        if (v && v.rev >= r.rev) continue;
        const atual = await t.get(r.id);
        await db.versoes.put({ chave: k, rev: r.rev, base: r.dados });
        // excluído aqui e ainda não enviado: a exclusão segue para a nuvem
        if (await db.exclusoes.get(k)) continue;
        const meu = atual && limpo(atual);
        // sem versão anterior: lançamento feito aqui também (ex.: o mesmo mapa aberto
        // em dois celulares) é juntado; cadastro fica com o da nuvem
        const pendente = !!meu && (v ? !igual(meu, v.base) : (LANCAMENTOS as readonly string[]).includes(r.colecao));
        const final = pendente ? juntar(v?.base, meu!, r.dados) : r.dados;
        await t.put(gravar(r.colecao, final, !igual(final, r.dados)));
      }
      await db.contadores.put({ nome: 'nuvem.rev', valor: regs[regs.length - 1].rev });
    });
    if (regs.length < 500) return;
  }
}

/** Registros do aparelho que a nuvem ainda não tem. */
async function pendentes(db: BancoLocal): Promise<ItemEnvio[]> {
  const itens: ItemEnvio[] = [];
  const incluir = async (colecao: string, linhas: Dados[]) => {
    const t = tabela(db, colecao);
    const ids = linhas.map((l) => String(l[t.schema.primKey.keyPath as string]));
    const vs = await db.versoes.bulkGet(ids.map((id) => chave(colecao, id)));
    linhas.forEach((l, i) => {
      const dados = limpo(l);
      if ((CADASTROS as readonly string[]).includes(colecao) && vs[i] && igual(dados, vs[i]!.base)) return;
      itens.push({ colecao, id: ids[i], dados, excluido: false, rev: vs[i]?.rev ?? null });
    });
  };
  for (const c of LANCAMENTOS) await incluir(c, await tabela(db, c).where('sincronizado').equals(0).toArray());
  for (const c of CADASTROS) await incluir(c, await tabela(db, c).toArray());
  for (const x of await db.exclusoes.toArray())
    itens.push({ colecao: x.colecao, id: x.id, dados: null, excluido: true, rev: (await db.versoes.get(x.chave))?.rev ?? null });
  return itens;
}

export async function contarPendentes(db: BancoLocal): Promise<number> {
  let n = await db.exclusoes.count();
  // a auditoria vai junto, mas não é um lançamento para o usuário contar
  for (const c of LANCAMENTOS) if (c !== 'auditoria') n += await tabela(db, c).where('sincronizado').equals(0).count();
  return n;
}

/** Devolve true se sobrou mudança para mandar em outra volta. */
async function confirmar(db: BancoLocal, it: ItemEnvio, r: RespostaEnvio): Promise<boolean> {
  const k = chave(it.colecao, it.id);
  const t = tabela(db, it.colecao);
  return db.transaction('rw', [t, db.versoes, db.exclusoes, db.negociacoes], async () => {
    if (it.excluido) {
      await db.exclusoes.delete(k);
      return false;
    }
    await db.versoes.put({ chave: k, rev: r.rev!, base: it.colecao === 'auditoria' ? {} : r.dados! });
    const atual = await t.get(it.id);
    if (!atual) return false;
    // se o usuário mexeu enquanto enviava, a mudança dele continua pendente
    const final = juntar(it.dados!, limpo(atual), r.dados!);
    await t.put(gravar(it.colecao, final, !igual(final, r.dados)));
    if (it.colecao === 'oportunidades' && it.dados!.numero !== r.dados!.numero) {
      // o número já tinha sido usado em outro aparelho: a negociação acompanha o novo
      await db.negociacoes.where('oportunidadeId').equals(it.id).modify({ numeroOportunidade: r.dados!.numero as number, sincronizado: 0 });
      return true;
    }
    return false;
  });
}

/** O perfil mudou: baixa os parceiros de novo, com ou sem os dados bancários. */
export async function recomecarParceiros(db: BancoLocal) {
  await db.transaction('rw', db.versoes, db.contadores, async () => {
    await db.versoes.where('chave').startsWith('parceiros|').delete();
    await db.contadores.put({ nome: 'nuvem.rev', valor: 0 });
  });
}

/** O acesso foi tirado: o que já tinha descido some do aparelho. O que falta enviar fica. */
export async function esquecerOQueNaoVe(db: BancoLocal, u: Usuario) {
  const some = [...(podeVer(u, 'calculadora') ? [] : ['cotacoes']), ...(podeVer(u, 'travas') ? [] : ['posicoes', 'travas', 'fechamentosB3', 'solicitacoes']), ...(podeVer(u, 'lotes') ? [] : ['lotes', 'lotesMultbovinos', 'embarques', 'avisosEmbarque']), ...(podeVer(u, 'caixa') ? [] : ['orcamentos', 'rebanho'])];
  for (const c of some)
    await db.transaction('rw', tabela(db, c), db.versoes, async () => {
      const ids = await tabela(db, c).where('sincronizado').equals(1).primaryKeys();
      await tabela(db, c).bulkDelete(ids);
      await db.versoes.bulkDelete(ids.map((id) => chave(c, id)));
    });
}

export interface ResultadoSync { negados: number }

/** Uma rodada completa: baixa, envia e repete enquanto houver conflito. */
export async function sincronizar(db: BancoLocal, s: Servidor): Promise<ResultadoSync> {
  let negados = 0;
  for (let volta = 0; volta < 4; volta++) {
    await baixar(db, s);
    const itens = await pendentes(db);
    let outraVolta = false;
    negados = 0;
    for (let i = 0; i < itens.length; i += LOTE) {
      const parte = itens.slice(i, i + LOTE);
      const resp = await s.enviar(parte);
      for (let j = 0; j < parte.length; j++) {
        if (resp[j].situacao === 'ok') outraVolta = (await confirmar(db, parte[j], resp[j])) || outraVolta;
        else if (resp[j].situacao === 'conflito') outraVolta = true;
        else negados++;
      }
    }
    if (!outraVolta) break;
  }
  // arquivos dos anexos
  const ids = await db.arquivos.toCollection().primaryKeys();
  const feitos = await db.versoes.bulkGet(ids.map((id) => chave('arquivos', id)));
  for (let i = 0; i < ids.length; i++) {
    if (feitos[i]) continue;
    const a = await db.arquivos.get(ids[i]);
    if (!a) continue;
    await s.enviarArquivo(a.id, a.blob);
    await db.versoes.put({ chave: chave('arquivos', a.id), rev: 1, base: {} });
  }
  return { negados };
}
