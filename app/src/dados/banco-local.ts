/**
 * Banco local (IndexedDB via Dexie) para o modo offline do celular:
 * mapa de pesagem e desembarque gravam aqui primeiro e sincronizam depois.
 * Cada registro guarda `sincronizado` para a fila de envio ao Supabase.
 */
import Dexie, { type Table } from 'dexie';
import type { Embarque, Lote, PosicaoGravada, Trava } from '../dominio/venda/plataforma';
import type { AvisoEmbarque } from '../dominio/venda/dia-embarque';
import type { SolicitacaoMesa } from '../dominio/venda/solicitacao';
import type { LoteMultbovinos } from '../integracoes/multbovinos-lotes';
import type {
  AnimalPesado,
  Desembarque,
  GTA,
  LocalRecepcao,
  MapaPesagem,
  Negociacao,
  Oportunidade,
  ParceiroBP,
  CondicaoPagamento,
  Cotacao,
  RegistroAuditoria,
  ResponsavelTecnico,
} from '../dominio/compra/tipos';

import type { FechamentoB3 } from '../dominio/venda/derivativo';
import type { Orcamento, RebanhoMes } from '../dominio/orcamento/rebanho';

export interface ControleSync {
  /** false = ainda não foi enviado ao servidor */
  sincronizado?: 0 | 1;
}

export class BancoLocal extends Dexie {
  oportunidades!: Table<Oportunidade & ControleSync, string>;
  mapas!: Table<MapaPesagem & ControleSync, string>;
  animais!: Table<AnimalPesado & ControleSync, string>;
  negociacoes!: Table<Negociacao & ControleSync, string>;
  gtas!: Table<GTA & ControleSync, string>;
  desembarques!: Table<Desembarque & ControleSync, string>;
  parceiros!: Table<ParceiroBP, string>;
  condicoesPagamento!: Table<CondicaoPagamento, string>;
  /** um registro por pregão, trazido pelo robô */
  fechamentosB3!: Table<FechamentoB3 & ControleSync, string>;
  auditoria!: Table<RegistroAuditoria & ControleSync, string>;
  /** conteúdo dos anexos (o metadado fica dentro da oportunidade/negociação) */
  arquivos!: Table<{ id: string; blob: Blob }, string>;
  responsaveis!: Table<ResponsavelTecnico, string>;
  /** baias, currais, pastos e lotes de recepção de cada fazenda */
  locaisRecepcao!: Table<LocalRecepcao, string>;
  /** sequências locais, ex.: nº da oportunidade */
  contadores!: Table<{ nome: string; valor: number }, string>;
  /** cotações salvas da calculadora (previsto) */
  cotacoes!: Table<Cotacao & ControleSync, string>;
  /** última versão conhecida da nuvem de cada registro ("colecao|id") */
  versoes!: Table<{ chave: string; rev: number; base: Record<string, unknown> }, string>;
  /** excluídos aqui, a avisar à nuvem */
  exclusoes!: Table<{ chave: string; colecao: string; id: string }, string>;
  /** plataforma de venda */
  posicoes!: Table<PosicaoGravada & ControleSync, string>;
  travas!: Table<Trava & ControleSync, string>;
  lotes!: Table<Lote & ControleSync, string>;
  /** último retrato de cada lote finalidade do Multbovinos (id = nome) */
  lotesMultbovinos!: Table<LoteMultbovinos & { id: string; alteradoEm?: string; alteradoPor?: string } & ControleSync, string>;

  /** vendas registradas no Multbovinos, por lote e dia */
  embarques!: Table<Embarque & ControleSync, string>;
  /** dias de embarque e avisos cadastrados */
  avisosEmbarque!: Table<AvisoEmbarque & ControleSync, string>;
  /** pedidos de liquidação e rolagem à mesa */
  solicitacoes!: Table<SolicitacaoMesa & ControleSync, string>;

  /** versões do orçamento do rebanho */
  orcamentos!: Table<Orcamento & ControleSync, string>;
  /** rebanho realizado por mês e fazenda, trazido pelo robô */
  rebanho!: Table<RebanhoMes & ControleSync, string>;

  constructor(nome = 'compra-gado') {
    super(nome);
    this.version(1).stores({
      oportunidades: 'id, numero, status, fornecedorBP, fazendaId, sincronizado',
      mapas: 'id, oportunidadeId, sincronizado',
      animais: 'id, mapaId, [mapaId+idUsual], carga, categoriaGTA, sincronizado',
      negociacoes: 'id, oportunidadeId, sincronizado',
      gtas: 'id, negociacaoId, numeroGTA, sincronizado',
      desembarques: 'id, gtaId, sincronizado',
      parceiros: 'numeroBP, nome, *tipos',
      condicoesPagamento: 'codigo',
      auditoria: 'id, entidade, entidadeId, em, sincronizado',
    });
    this.version(2).stores({
      arquivos: 'id',
      responsaveis: 'id, nome',
      contadores: 'nome',
    });
    this.version(3).stores({
      cotacoes: 'id, oportunidadeId, criadoEm, sincronizado',
    });
    this.version(4).stores({
      versoes: 'chave',
      exclusoes: 'chave',
    });
    this.version(5).stores({
      posicoes: 'id, sincronizado',
      travas: 'id, sincronizado',
      lotes: 'id, sincronizado',
    });
    this.version(6).stores({
      locaisRecepcao: 'id, fazendaId',
      lotesMultbovinos: 'id, sincronizado',
    }).upgrade(async (tx) => {
      // a versão antiga pulava estas coleções ao baixar: recomeça a leitura da nuvem
      await tx.table('contadores').put({ nome: 'nuvem.rev', valor: 0 });
    });
    this.version(7).stores({
      embarques: 'id, sincronizado',
      avisosEmbarque: 'id, sincronizado',
    }).upgrade(async (tx) => {
      await tx.table('contadores').put({ nome: 'nuvem.rev', valor: 0 });
    });
    this.version(8).stores({
      fechamentosB3: 'id, sincronizado',
    }).upgrade(async (tx) => {
      await tx.table('contadores').put({ nome: 'nuvem.rev', valor: 0 });
    });
    this.version(9).stores({
      solicitacoes: 'id, travaId, sincronizado',
    }).upgrade(async (tx) => {
      await tx.table('contadores').put({ nome: 'nuvem.rev', valor: 0 });
    });
    this.version(10).stores({
      orcamentos: 'id, ano, sincronizado',
      rebanho: 'id, mes, sincronizado',
    }).upgrade(async (tx) => {
      await tx.table('contadores').put({ nome: 'nuvem.rev', valor: 0 });
    });
  }
}

export const banco = new BancoLocal();

/** Pede ao navegador para não apagar os dados offline (importante no iPhone). */
export async function pedirArmazenamentoPersistente(): Promise<boolean> {
  if (navigator.storage?.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}
