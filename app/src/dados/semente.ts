/**
 * Cadastros de exemplo enquanto a importação do SAP não está pronta.
 * Nomes e números de BP tirados da homologação do AgriX.
 */
import type { BancoLocal } from './banco-local';
import type { CondicaoPagamento, Oportunidade, ParceiroBP, ResponsavelTecnico } from '../dominio/compra/tipos';

const agora = () => new Date().toISOString();

export const PARCEIROS_EXEMPLO: ParceiroBP[] = [
  { numeroBP: '114', nome: 'MARCELO GARCIA DE ANDRADE', tipos: ['fornecedor'], uf: 'MT', origem: 'sap', atualizadoEm: '' },
  { numeroBP: '1113', nome: 'FERNANDO VITOR ROCHA', tipos: ['corretor'], origem: 'sap', atualizadoEm: '' },
  { numeroBP: '806', nome: 'TRANSPORTADORA (BP 806)', tipos: ['transportador'], origem: 'sap', atualizadoEm: '' },
  { numeroBP: '2201', nome: 'LUCIANO DOS REIS DUARTE FERREIRA', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: '' },
  { numeroBP: '2202', nome: 'JOSE CARLOS FELIX SOARES', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: '' },
  { numeroBP: '2203', nome: 'MARCOS LUIS BORGES BASSO', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: '' },
];

export const CONDICOES_EXEMPLO: CondicaoPagamento[] = [
  { codigo: '1', descricao: 'À VISTA', parcelasDias: [0], origem: 'sap' },
  { codigo: '2', descricao: '30 DIAS', parcelasDias: [30], origem: 'sap' },
  { codigo: '3', descricao: '30/60 DIAS', parcelasDias: [30, 60], origem: 'sap' },
];

export const RESPONSAVEIS_EXEMPLO: ResponsavelTecnico[] = [{ id: 'rt-2', nome: 'Adriano Romero Morais' }];

/** Oportunidade 1044 recriada (números da homologação) para conferência. */
export function oportunidade1044(): Oportunidade {
  const item = (id: string, categoriaGTA: string, raca: string) => ({
    id, categoriaGTA, raca, quantidade: 50, rc: 0.5, qualidade: 'Excelente' as const,
    pesoMedioEstimadoKg: 331.68, valorArrobaReferencia: 401, valorArrobaNegociado: 476.36,
  });
  return {
    id: 'exemplo-1044',
    numero: 1044,
    controle: 'Compra Marcelo Garcia (exemplo da homologação)',
    fornecedorBP: '114',
    fazendaId: 'Verde',
    corretorBP: '1113',
    transportadorBP: '806',
    responsavelTecnicoId: 'rt-2',
    condicaoPagamento: '2',
    formaPagamento: '2',
    tipoCompra: 'normal',
    compraNegociada: null,
    comissaoTotal: 31600,
    freteTotal: 5278.29,
    precoB3: 345.5,
    distanciaKm: 480,
    status: 'oportunidade_aberta',
    itens: [item('ex-1', 'M13-24', 'CO'), item('ex-2', 'F05-12', 'AN'), item('ex-3', 'M13-24', 'CO')],
    anexos: [],
    criadoEm: agora(),
    criadoPor: 'local',
  };
}

export async function semear(db: BancoLocal) {
  if ((await db.parceiros.count()) === 0)
    await db.parceiros.bulkPut(PARCEIROS_EXEMPLO.map((p) => ({ ...p, atualizadoEm: agora() })));
  if ((await db.condicoesPagamento.count()) === 0) await db.condicoesPagamento.bulkPut(CONDICOES_EXEMPLO);
  if ((await db.responsaveis.count()) === 0) await db.responsaveis.bulkPut(RESPONSAVEIS_EXEMPLO);
  if ((await db.oportunidades.count()) === 0) await db.oportunidades.put({ ...oportunidade1044(), sincronizado: 0 });
}
