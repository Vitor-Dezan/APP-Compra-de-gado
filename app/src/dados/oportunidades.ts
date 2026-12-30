/**
 * Repositório das oportunidades (banco local). As telas só falam com estas
 * funções; quando o Supabase entrar, troca-se a implementação aqui.
 */
import { mudancasCongeladas } from '../dominio/congelar';
import { congeladosItem, congeladosOportunidade, negociacaoFechada } from '../dominio/compra/congelar';
import type { BancoLocal } from './banco-local';
import { juntar } from './sincronizacao';
import type {
  Anexo,
  ItemOportunidade,
  Oportunidade,
  RegistroAuditoria,
  Usuario,
} from '../dominio/compra/tipos';

export const NUMERO_INICIAL_OPORTUNIDADE = 1045; // AgriX parou na 1044

export function novoId(): string {
  return crypto.randomUUID();
}

export function novoItem(rc = 0.5): ItemOportunidade {
  return { id: novoId(), categoriaGTA: 'M13-24', raca: 'NE', quantidade: 0, rc };
}

export async function proximoNumero(db: BancoLocal): Promise<number> {
  return db.transaction('rw', db.contadores, db.oportunidades, async () => {
    const c = await db.contadores.get('oportunidade');
    const maior = (await db.oportunidades.orderBy('numero').last())?.numero ?? 0;
    const n = Math.max(c?.valor ?? NUMERO_INICIAL_OPORTUNIDADE - 1, maior) + 1;
    await db.contadores.put({ nome: 'oportunidade', valor: n });
    return n;
  });
}

/** Cria a oportunidade com uma linha e grava data, hora e usuário automaticamente. */
export async function criarOportunidade(
  db: BancoLocal,
  u: Usuario,
  dados: Omit<Oportunidade, 'id' | 'numero' | 'criadoEm' | 'criadoPor' | 'status' | 'compraNegociada' | 'anexos'> &
    Partial<Pick<Oportunidade, 'anexos'>>,
): Promise<Oportunidade> {
  const numero = await proximoNumero(db);
  const op: Oportunidade = {
    ...dados,
    itens: dados.itens.length ? dados.itens : [novoItem()],
    anexos: dados.anexos ?? [],
    id: novoId(),
    numero,
    status: 'oportunidade_aberta',
    compraNegociada: null,
    criadoEm: new Date().toISOString(),
    criadoPor: u.id,
  };
  await db.oportunidades.add({ ...op, sincronizado: 0 });
  await db.auditoria.add(registro(u, op.id, 'oportunidade', 'criar'));
  // criada a partir de uma cotação da calculadora: liga as duas (previsto × realizado)
  for (const id of op.cotacaoIds ?? (op.cotacaoId ? [op.cotacaoId] : [])) await db.cotacoes.update(id, { oportunidadeId: op.id, ...(op.fornecedorBP && { fornecedorBP: op.fornecedorBP }), sincronizado: 0 });
  return op;
}

function registro(
  u: Usuario,
  entidadeId: string,
  entidade: RegistroAuditoria['entidade'],
  acao: RegistroAuditoria['acao'],
  campo?: string,
  valorAnterior?: unknown,
  valorNovo?: unknown,
): RegistroAuditoria & { sincronizado: 0 } {
  return {
    id: novoId(), entidade, entidadeId, acao, campo, valorAnterior, valorNovo,
    em: new Date().toISOString(), por: u.id, sincronizado: 0,
  };
}

const CAMPOS_AUDITADOS_ITEM: (keyof ItemOportunidade)[] = [
  'quantidade', 'valorArrobaNegociado', 'valorArrobaReferencia', 'rc', 'carga', 'categoriaGTA', 'raca',
];
const CAMPOS_AUDITADOS_OP: (keyof Oportunidade)[] = [
  'comissaoTipo', 'comissaoTotal', 'comissaoPorCabeca', 'comissaoPercentual', 'comissaoPorArroba', 'freteTotal', 'outrosCustos', 'compraNegociada', 'status', 'fornecedorBP',
  'fazendaId', 'corretorBP', 'transportadorBP', 'condicaoPagamento', 'formaPagamento', 'tipoCompra', 'precoB3', 'distanciaKm',
];

/** Diferenças auditadas entre duas versões (valores negociados, quantidades, status...). */
export function diferencas(u: Usuario, antes: Oportunidade, depois: Oportunidade) {
  const regs: RegistroAuditoria[] = [];
  for (const c of CAMPOS_AUDITADOS_OP)
    if (antes[c] !== depois[c]) regs.push(registro(u, depois.id, 'oportunidade', 'alterar', c, antes[c], depois[c]));
  const porId = new Map(antes.itens.map((i) => [i.id, i]));
  for (const i of depois.itens) {
    const a = porId.get(i.id);
    if (!a) {
      regs.push(registro(u, i.id, 'item', 'criar', undefined, undefined, i));
      continue;
    }
    porId.delete(i.id);
    for (const c of CAMPOS_AUDITADOS_ITEM)
      if (a[c] !== i[c]) regs.push(registro(u, i.id, 'item', 'alterar', String(c), a[c], i[c]));
  }
  for (const a of porId.values()) regs.push(registro(u, a.id, 'item', 'excluir', undefined, a, undefined));
  return regs;
}

/**
 * `base` = versão que a tela abriu: preserva o que outra pessoa gravou no meio
 * tempo. Campo de etapa concluída é recusado; `correcao` é o Gestor corrigindo
 * a compra negociada (a negociação finalizada precisa ser reaberta).
 */
export async function salvarOportunidade(db: BancoLocal, u: Usuario, editada: Oportunidade, base?: Oportunidade, correcao = false): Promise<Oportunidade> {
  return gravarOportunidade(db, u, editada, base, (antes, depois) => {
    if (correcao && u.perfis.includes('gestor') && !negociacaoFechada(antes)) return [];
    return [
      ...mudancasCongeladas(congeladosOportunidade(antes), antes, depois),
      ...(negociacaoFechada(antes) ? [] : antes.itens.flatMap((i) => {
        const d = depois.itens.find((x) => x.id === i.id);
        return d ? mudancasCongeladas(congeladosItem(antes, i.id), i, d) : [];
      })),
    ];
  });
}

/** Gravação do próprio sistema (pesagem e status), sem a conferência dos campos congelados. */
export async function gravarOportunidade(db: BancoLocal, u: Usuario, editada: Oportunidade, base?: Oportunidade, conferir?: (antes: Oportunidade, depois: Oportunidade) => string[]): Promise<Oportunidade> {
  return db.transaction('rw', db.oportunidades, db.auditoria, async () => {
    const antes = await db.oportunidades.get(editada.id);
    const op = base && antes ? juntar(base, editada, antes) : editada;
    const erros = antes && conferir ? conferir(antes, op) : [];
    if (erros.length) throw new Error([...new Set(erros)].join(' '));
    const depois: Oportunidade = { ...op, alteradoEm: new Date().toISOString(), alteradoPor: u.id };
    await db.oportunidades.put({ ...depois, sincronizado: 0 });
    if (antes) {
      const regs = diferencas(u, antes, depois);
      if (regs.length) await db.auditoria.bulkAdd(regs.map((r) => ({ ...r, sincronizado: 0 as const })));
    }
    return depois;
  });
}

/** Tipos de arquivo aceitos como anexo (inclui Excel, que o AgriX recusava). */
export const ANEXOS_ACEITOS =
  '.pdf,.xlsx,.xls,.xlsm,.csv,.doc,.docx,.jpg,.jpeg,.png,.heic,application/pdf,image/*,' +
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';

export async function anexarArquivo(db: BancoLocal, u: Usuario, arquivo: File): Promise<Anexo> {
  const id = novoId();
  await db.arquivos.put({ id, blob: arquivo });
  return {
    id,
    nome: arquivo.name,
    tipoMime: arquivo.type || 'application/octet-stream',
    tamanho: arquivo.size,
    caminho: 'local:' + id,
    enviadoEm: new Date().toISOString(),
    enviadoPor: u.id,
  };
}

export async function abrirAnexo(db: BancoLocal, anexo: Anexo) {
  // enviado por outro aparelho: busca na nuvem
  const blob = (await db.arquivos.get(anexo.id))?.blob ?? (await (await import('./nuvem-sync')).baixarArquivo(anexo.id));
  if (!blob) {
    alert('O arquivo ainda não chegou da nuvem. Confira a internet e tente de novo.');
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = anexo.nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
