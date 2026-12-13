/**
 * Cadastros iniciais. BPs, condições e formas de pagamento virão da
 * importação do SAP; aqui ficam só as tabelas fixas do processo.
 */
import type { CategoriaGTA, Fazenda, FormaPagamento, Raca } from './tipos';

const faixas: [string, number, number | null][] = [
  ['00-04', 0, 4],
  ['05-12', 5, 12],
  ['13-24', 13, 24],
  ['25-36', 25, 36],
  ['>36', 37, null],
];

/** Categorias da GTA: sexo + faixa de idade (ex.: MACHOS 13-24, FEMEAS 05-12) */
export const CATEGORIAS_GTA: CategoriaGTA[] = [
  ...faixas.map(([f, min, max]) => ({
    codigo: 'M' + f.replace('>', 'ACIMA'),
    descricao: 'MACHOS ' + f.replace('>36', 'ACIMA 36'),
    sexo: 'M' as const,
    idadeMinMeses: min,
    idadeMaxMeses: max,
  })),
  ...faixas.map(([f, min, max]) => ({
    codigo: 'F' + f.replace('>', 'ACIMA'),
    descricao: 'FEMEAS ' + f.replace('>36', 'ACIMA 36'),
    sexo: 'F' as const,
    idadeMinMeses: min,
    idadeMaxMeses: max,
  })),
];

/** Raças (descrição como no SAP/Multbovinos) e a raça usada na calculadora. */
export const RACAS: Raca[] = [
  { codigo: 'NE', descricao: 'NELORE', racaCalculadora: 'Nelore' },
  { codigo: 'CO', descricao: 'COMPOSTO', racaCalculadora: 'Cruzado' },
  { codigo: 'CZ', descricao: 'CRUZADO', racaCalculadora: 'Cruzado' },
  { codigo: 'CH', descricao: 'CHAROLÊS', racaCalculadora: 'Cruzado' },
  { codigo: 'AN', descricao: 'ABERDEEN ANGUS', racaCalculadora: 'Angus' },
];

export const FAZENDAS_CADASTRO: Fazenda[] = [
  { id: 'Verde', codigoSAP: 'FAZVMXC012', descricao: 'FAZENDA VERDE MAXIMO', uf: 'MT' },
  // códigos SAP de Serrinha e JB a confirmar na importação do SAP
  { id: 'Serrinha', codigoSAP: '', descricao: 'FAZENDA SERRINHA', uf: '' },
  { id: 'JB', codigoSAP: '', descricao: 'FAZENDA JOTABASSO', uf: '' },
];

export const FORMAS_PAGAMENTO: FormaPagamento[] = [
  { codigo: '2', descricao: 'TED' },
  { codigo: 'PIX', descricao: 'PIX' },
  { codigo: 'BOL', descricao: 'BOLETO' },
];

/** Mostra parceiro como "Nº BP – Nome" */
export function rotuloBP(numeroBP: string, nome: string): string {
  return `${numeroBP} – ${nome}`;
}
