/**
 * Importação dos cadastros do SAP enquanto não há integração: o SAP exporta
 * uma planilha (salva como CSV, separador ";") e o app lê pelo cabeçalho.
 * A ordem das colunas não importa; colunas desconhecidas são ignoradas.
 * Ponto de integração isolado: quando houver API, só este adaptador muda.
 */
import type { CondicaoPagamento, ParceiroBP, Testemunha, TipoParceiro } from './tipos';

export interface ResultadoImportacao<T> {
  registros: T[];
  /** linhas recusadas, com o motivo */
  erros: string[];
}

/** minúsculas, sem acento e sem pontuação: "Nº BP" → "n bp" */
function chave(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function separador(linha: string): string {
  const conta = (c: string) => linha.split(c).length - 1;
  return [';', '\t', ','].reduce((melhor, c) => (conta(c) > conta(melhor) ? c : melhor), ';');
}

/** Divide uma linha CSV respeitando aspas ("A;B" fica junto). */
function dividir(linha: string, sep: string): string[] {
  const out: string[] = [];
  let atual = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (aspas && linha[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas;
    } else if (c === sep && !aspas) { out.push(atual.trim()); atual = ''; } else atual += c;
  }
  out.push(atual.trim());
  return out;
}

/** CSV em linhas de células, como vem de uma aba do Excel. */
export function linhasCSV(texto: string): string[][] {
  const brutas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  // o relatório pode ter um título antes do cabeçalho: vale o separador que mais aparece
  const sep = separador(brutas.slice(0, 20).join(' '));
  return brutas.map((l) => dividir(l, sep));
}

/** Lê a planilha em linhas de objetos indexados pelo nome normalizado da coluna. */
function lerTabela(texto: string): { linhas: Record<string, string>[]; colunas: string[] } {
  const brutas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!brutas.length) return { linhas: [], colunas: [] };
  const sep = separador(brutas[0]);
  const colunas = dividir(brutas[0], sep).map(chave);
  const linhas = brutas.slice(1).map((l) => {
    const v = dividir(l, sep);
    return Object.fromEntries(colunas.map((c, k) => [c, v[k] ?? '']));
  });
  return { linhas, colunas };
}

/** Primeiro valor preenchido entre os nomes de coluna aceitos. */
function campo(l: Record<string, string>, ...nomes: string[]): string {
  for (const n of nomes) {
    const v = l[chave(n)];
    if (v != null && v.trim() !== '') return v.trim();
  }
  return '';
}

function lerTipos(t: string): TipoParceiro[] {
  const k = chave(t);
  const tipos: TipoParceiro[] = [];
  if (/fornec|vendedor|produtor/.test(k)) tipos.push('fornecedor');
  if (/corret|comission/.test(k)) tipos.push('corretor');
  if (/transport/.test(k)) tipos.push('transportador');
  if (/frigorif|abatedouro/.test(k)) tipos.push('frigorifico');
  return tipos;
}

function testemunha(l: Record<string, string>, n: 1 | 2): Testemunha | undefined {
  const nome = campo(l, `testemunha ${n}`, `testemunha${n}`, `nome testemunha ${n}`);
  if (!nome) return undefined;
  return {
    nome,
    cpf: campo(l, `cpf testemunha ${n}`, `cpf testemunha${n}`, `testemunha ${n} cpf`),
    codigoSAP: campo(l, `codigo testemunha ${n}`, `cod testemunha ${n}`, `testemunha ${n} codigo`) || undefined,
  };
}

/** Cabeçalho do modelo de BPs (o mesmo que o botão "Baixar modelo" gera). */
export const COLUNAS_MODELO_BP = [
  'Nº BP', 'Nome', 'CPF/CNPJ', 'Tipo', 'Endereço', 'Município', 'UF',
  'Banco', 'Agência', 'Conta', 'Titular', 'CPF/CNPJ titular',
  'Testemunha 1', 'CPF testemunha 1', 'Código testemunha 1',
  'Testemunha 2', 'CPF testemunha 2', 'Código testemunha 2',
];

/**
 * BPs do SAP. Obrigatórios: nº do BP, nome e tipo (fornecedor, corretor,
 * transportador e/ou frigorífico — pode haver mais de um na mesma célula, ex.: "Fornecedor/Corretor").
 */
export function lerPlanilhaBP(texto: string, agora = new Date().toISOString()): ResultadoImportacao<ParceiroBP> {
  const { linhas } = lerTabela(texto);
  const registros: ParceiroBP[] = [];
  const erros: string[] = [];
  linhas.forEach((l, k) => {
    const n = k + 2; // linha da planilha (1 = cabeçalho)
    const numeroBP = campo(l, 'n bp', 'numero bp', 'bp', 'parceiro', 'codigo', 'codigo bp').replace(/^0+(?=\d)/, '');
    const nome = campo(l, 'nome', 'razao social', 'nome parceiro');
    const tipos = lerTipos(campo(l, 'tipo', 'tipos', 'funcao', 'papel'));
    if (!numeroBP || !nome) return void erros.push(`Linha ${n}: falta o nº do BP ou o nome.`);
    if (!tipos.length) return void erros.push(`Linha ${n} (BP ${numeroBP}): tipo deve ser fornecedor, corretor, transportador ou frigorífico.`);
    const banco = campo(l, 'banco');
    registros.push({
      numeroBP,
      nome: nome.toUpperCase(),
      cpfCnpj: campo(l, 'cpf cnpj', 'cpf', 'cnpj', 'documento') || undefined,
      tipos,
      endereco: campo(l, 'endereco') || undefined,
      municipio: campo(l, 'municipio', 'cidade') || undefined,
      uf: campo(l, 'uf', 'estado').toUpperCase() || undefined,
      banco: banco
        ? {
            banco,
            agencia: campo(l, 'agencia'),
            conta: campo(l, 'conta', 'conta corrente'),
            titular: campo(l, 'titular', 'titular conta') || nome.toUpperCase(),
            cpfCnpjTitular: campo(l, 'cpf cnpj titular', 'cpf titular', 'cnpj titular') || campo(l, 'cpf cnpj', 'cpf', 'cnpj'),
          }
        : undefined,
      testemunha1: testemunha(l, 1),
      testemunha2: testemunha(l, 2),
      origem: 'sap',
      atualizadoEm: agora,
    });
  });
  return { registros, erros };
}

export const COLUNAS_MODELO_CONDICAO = ['Código', 'Descrição', 'Dias'];

/** "30/60/90", "30;60", "0" → [30, 60, 90] · À VISTA sem dias → [0] */
function lerDias(t: string, descricao: string): number[] | null {
  const partes = t.split(/[^\d]+/).filter(Boolean).map(Number);
  if (partes.length) return partes;
  if (/vista/.test(chave(descricao))) return [0];
  // tenta tirar da descrição: "30/60 DIAS"
  const daDescricao = descricao.split(/[^\d]+/).filter(Boolean).map(Number);
  return daDescricao.length ? daDescricao : null;
}

/** Condições de pagamento do SAP: código, descrição e dias das parcelas. */
export function lerPlanilhaCondicoes(texto: string): ResultadoImportacao<CondicaoPagamento> {
  const { linhas } = lerTabela(texto);
  const registros: CondicaoPagamento[] = [];
  const erros: string[] = [];
  linhas.forEach((l, k) => {
    const n = k + 2;
    const codigo = campo(l, 'codigo', 'cod', 'condicao');
    const descricao = campo(l, 'descricao', 'nome');
    if (!codigo || !descricao) return void erros.push(`Linha ${n}: falta o código ou a descrição.`);
    const dias = lerDias(campo(l, 'dias', 'prazos', 'parcelas'), descricao);
    if (!dias) return void erros.push(`Linha ${n} (${descricao}): informe os dias das parcelas, ex.: 30/60.`);
    registros.push({ codigo, descricao: descricao.toUpperCase(), parcelasDias: dias, origem: 'sap' });
  });
  return { registros, erros };
}

/** Planilha-modelo (CSV com ";", abre no Excel). */
export function modeloCSV(colunas: string[], exemplos: string[][]): string {
  return '﻿' + [colunas, ...exemplos].map((l) => l.join(';')).join('\r\n');
}
