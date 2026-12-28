/**
 * Traz a planilha "Planejamento e execução Operacional e Comercial" para a
 * plataforma. As colunas são achadas pelo título. O mesmo arquivo pode ser
 * importado de novo: cada linha tem um código fixo e é atualizada.
 */
import { somarDias } from '../compra/datas';
import { ARROBAS_POR_CONTRATO } from './trava';
import { normalizarLote, type Ferramenta, type Liquidacao, type Lote, type Posicao, type Trava } from './plataforma';

export type Celula = string | number | boolean | Date | null | undefined;
export type Aba = { nome: string; linhas: Celula[][] };

export const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const numero = (c: Celula): number | undefined => {
  if (typeof c === 'boolean') return c ? 1 : 0; // caixa de seleção do Excel
  if (typeof c === 'number') return Number.isFinite(c) ? c : undefined;
  if (typeof c !== 'string' || !/\d/.test(c)) return undefined;
  const n = Number(c.includes(',') ? c.replace(/\./g, '').replace(',', '.') : c);
  return Number.isFinite(n) ? n : undefined;
};
const texto = (c: Celula): string | undefined => {
  const s = c == null || c instanceof Date ? '' : String(c).replace(/\s+/g, ' ').trim();
  return s && s !== '-' ? s : undefined;
};
/** Data do Excel (número de série), Date ou dd/mm/aaaa → aaaa-mm-dd. */
export function dataISO(c: Celula): string | undefined {
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? undefined : c.toISOString().slice(0, 10);
  if (typeof c === 'number') return c > 30000 && c < 80000 ? somarDias('1899-12-30', Math.floor(c)) : undefined;
  const m = String(c ?? '').match(/^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(String(c ?? '')) ? String(c).slice(0, 10) : undefined;
}

/** Acha a linha de cabeçalho e devolve um leitor por título (n = 2ª coluna com o mesmo título...). */
export function comCabecalho(linhas: Celula[][], obrigatorias: string[]) {
  const h = linhas.findIndex((l) => l && obrigatorias.every((o) => l.some((c) => norm(c) === norm(o))));
  if (h < 0) return null;
  const col = (titulo: string, n = 0) => {
    const ks = linhas[h].flatMap((c, k) => (norm(c) === norm(titulo) ? [k] : []));
    return ks[n] ?? -1;
  };
  return { corpo: linhas.slice(h + 1), col, tem: (t: string) => col(t) >= 0 };
}

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const fazenda = (s?: string) => {
  const t = (s ?? '').replace(/^faz(enda|\.)?\s*/i, '').trim();
  return /jotabasso/i.test(t) ? 'JB' : t;
};
function sexoRaca(s?: string): { sexo: string; raca: string } {
  const [a, ...b] = (s ?? '').split('-');
  const x = a.toUpperCase();
  const raca = b.join('-').trim();
  return { sexo: x.includes('F') && x.includes('M') ? 'Macho e fêmea' : x.includes('F') ? 'Fêmea' : 'Macho', raca: raca ? raca[0].toUpperCase() + raca.slice(1) : '' };
}
export function ferramentaDe(s?: string): Ferramenta {
  const t = norm(s);
  if (/knock|ki\b|collar/.test(t)) return 'knockin';
  if (/acumul/.test(t)) return 'acumulador';
  if (/ndf/.test(t)) return 'ndf';
  return /termo|minerva|jbs/.test(t) ? 'termo' : 'ndf';
}

export interface Importacao { posicoes: Posicao[]; travas: Trava[]; lotes: Lote[]; ignoradas: { aba: string; linha: string; motivo: string }[] }

export function lerPlanilha(abas: Aba[]): Importacao {
  const r: Importacao = { posicoes: [], travas: [], lotes: [], ignoradas: [] };
  const usados = new Map<string, number>();
  // linhas iguais (mesmo pedido, lote...) recebem -2, -3 na ordem da planilha
  const codigo = (prefixo: string, partes: unknown[]) => {
    const base = prefixo + partes.map((p) => norm(p).replace(/[^a-z0-9]+/g, '')).join('-').slice(0, 70);
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  const total = (l: Celula[]) => l.some((c) => norm(c) === 'total');

  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Pedido', 'Data Venda', 'Lote Venda']);
    if (!c) continue;
    for (const l of c.corpo) {
      const v = (t: string) => l[c.col(t)];
      const data = dataISO(v('Data'));
      const cab = numero(v('Qtd. cab'));
      if (!l || total(l) || (!data && !texto(v('Pedido')))) continue;
      const linha = [texto(v('Pedido')), texto(v('Lote Venda')), texto(v('Fornecedor'))].filter(Boolean).join(' · ');
      if (!data || !cab) { r.ignoradas.push({ aba: aba.nome, linha, motivo: !data ? 'sem data' : 'sem quantidade de cabeças' }); continue; }
      const venda = dataISO(v('Data Venda'));
      const { sexo, raca } = sexoRaca(texto(v('Sexo')));
      const calculados = (cab * (numero(v('@ Abate')) ?? 0)) / ARROBAS_POR_CONTRATO;
      const executar = numero(v('Para Executar'));
      const tipo: Ferramenta | undefined = numero(v('Termo')) ? 'termo' : numero(v('NDF')) ? 'ndf' : numero(v('Acumulador')) ? 'acumulador' : numero(v('Knock-in')) ? 'knockin' : undefined;
      r.posicoes.push({
        id: codigo('pl-pos-', [v('Pedido'), v('Lote Venda'), data, v('Sexo')]), origem: 'planilha',
        pedido: texto(v('Pedido')), fornecedor: texto(v('Fornecedor')), fazenda: fazenda(texto(v('Unidade'))), dataLancada: data, sexo, raca,
        cabecas: cab, arrobaMedia: numero(v('@ média')), arrobasAbate: numero(v('@ Abate')) ?? 0,
        // a data de venda da planilha manda (há linhas com ajuste somado aos dias)
        dias: venda ? Math.round((Date.parse(venda) - Date.parse(data)) / 864e5) : (numero(v('Dias')) ?? 0),
        valorCompra: numero(v('Realizado de compra')), precoPrevisto: numero(v('Valor previsto de Venda')),
        percentual: executar != null && calculados ? Math.min(1, Math.round((executar / calculados) * 20) / 20) : 0.8,
        paraExecutar: executar ?? 0, executadosPlanilha: numero(v('Contratos Executados')),
        lote: texto(v('Lote Venda')), ferramenta: tipo, nivel: numero(v('Valor Trava')), observacao: texto(v('Descrição da operação')),
      });
    }
  }

  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Data da Negociação', 'Mês Vencimento', 'Operação']);
    if (!c) continue;
    for (const l of c.corpo) {
      const v = (t: string) => l[c.col(t)];
      const op = texto(v('Operação'));
      if (!l || total(l) || !op) continue;
      const contratos = numero(v('Contratos')) ?? (numero(v('Quantidade @')) ?? 0) / ARROBAS_POR_CONTRATO;
      const mes = MESES.indexOf(norm(v('Mês Vencimento'))) + 1;
      const ano = numero(v('Ano'));
      const valor = numero(v('Valor @ travada'));
      const linha = [op, texto(v('Lote de finalidade')), texto(v('Pedido de Compra'))].filter(Boolean).join(' · ');
      if (!mes || !ano || !contratos || !valor) { r.ignoradas.push({ aba: aba.nome, linha, motivo: 'sem mês, contratos ou valor travado' }); continue; }
      const mesVencimento = `${ano}-${String(mes).padStart(2, '0')}`;
      const situacao = norm(v('Situação'));
      const dataLiq = dataISO(v('Data Lançamento')) ?? `${mesVencimento}-28`;
      const q = (n: number, tipo: Liquidacao['tipo']): Liquidacao[] => (n > 0 ? [{ id: 'planilha', data: dataLiq, contratos: Math.min(n, contratos), preco: numero(v('Liquidado / NDF')), tipo }] : []);
      const exec = numero(v('Contratos Executados'));
      const parcialRolada = Number(situacao.match(/rolagem parcial \((\d+)\)/)?.[1] ?? 0);
      const liquidacoes = parcialRolada ? q(parcialRolada, 'rolagem')
        : /rolagem/.test(situacao) ? q(contratos, 'rolagem')
        : /parcial/.test(situacao) ? q(exec ?? 0, 'liquidacao')
        : /liquidad|caduc/.test(situacao) ? q(contratos, 'liquidacao')
        // sem situação escrita: vale a quantidade da coluna Liquidação
        : q(numero(v('Liquidação')) ?? 0, 'liquidacao');
      const bonus = ['EU R$', 'Hilton R$', 'C', 'Couro R$'].reduce((s, t) => s + (numero(v(t)) ?? 0), 0);
      const [nomeOp, quem] = op.split(/\s+-\s+/);
      r.travas.push({
        id: codigo('pl-trv-', [v('Lote de finalidade'), v('Pedido de Compra'), mesVencimento, op, valor, contratos]),
        data: dataISO(v('Data da Negociação')) ?? `${mesVencimento}-01`, mesVencimento, ferramenta: ferramentaDe(op), contraparte: (quem ?? nomeOp).trim(),
        contratos, valorTravado: valor, base: numero(v('Diferencial de Base R$')) || undefined,
        angus: (numero(v('Angus')) ?? 0) + (numero(v('DOG')) ?? 0) || undefined, bonificacoes: bonus || undefined, custoOpcao: numero(v('Custo Opção')) || undefined,
        descricao: texto(v('Descrição da Operação')), pedido: texto(v('Pedido de Compra')), lote: texto(v('Lote de finalidade')), fazenda: fazenda(texto(v('Unidade'))),
        sexoRaca: texto(v('Sexo')), numeroContrato: texto(v('Contrato')), assinado: /assinado/i.test(texto(v('Assinado')) ?? '') || undefined, cabecas: numero(v('Cab.')),
        arrobasEntregues: numero(v('Qtd. @ entregues')) || undefined, cabecasEntregues: numero(v('Qtd. Cab. Entregues')) || undefined,
        liquidacoes, observacao: [texto(v('Observação')), texto(v('Obs'))].filter(Boolean).join(' · ') || undefined,
      });
    }
  }

  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Lote Finalidade', 'Data entrada (EN)', 'Data de embarque']);
    if (!c) continue;
    for (const l of c.corpo) {
      const v = (t: string, n = 0) => l[c.col(t, n)];
      const nome = texto(v('Lote Finalidade'));
      if (!l || total(l) || !nome) continue;
      const engordaData = dataISO(v('Data entrada (EN)'));
      const recriaData = dataISO(v('Data Entrada (REC)'));
      const peso = numero(v('Peso (EN)'));
      const cabecas = numero(v('Qtd Cab. (EN)')) ?? numero(v('Qtd Cab. (REC)'));
      const rc = numero(v('RC%'));
      if (!cabecas || !engordaData || !peso || !rc) { r.ignoradas.push({ aba: aba.nome, linha: nome, motivo: 'sem cabeças, peso, data de entrada ou RC' }); continue; }
      const embarque = dataISO(v('Data de embarque'));
      const pesoRec = numero(v('Peso (REC)'));
      const embarcou = !!numero(v('Embarcado'));
      r.lotes.push({
        id: codigo('pl-lote-', [v('Unidade'), normalizarLote(nome), v('Baia'), engordaData]), nome, fazenda: fazenda(texto(v('Unidade'))),
        sexo: texto(v('Sexo')) ?? '', raca: texto(v('Raça')) ?? '', cabecas, mortes: numero(v('Morte')) || undefined, enfermos: numero(v('Enfermo')) || undefined,
        recria: recriaData && pesoRec ? { pasto: texto(v('Pasto (REC)')), data: recriaData, pesoKg: pesoRec, gmd: numero(v('GMD (REC)')) ?? 0, dias: numero(v('Dias (REC)')) ?? 0 } : undefined,
        baia: texto(v('Baia')), engordaData, engordaPesoKg: peso, engordaGmd: numero(v('GMD (EN)')) ?? 0,
        engordaDias: numero(v('Dias (EN)')) ?? (embarque ? Math.round((Date.parse(embarque) - Date.parse(engordaData)) / 864e5) : 0), rc,
        frigorifico: texto(v('Frigorifico')), balcao: norm(v('TER/DER/BAL')) === 'bal' || undefined,
        precoVenda: numero(v('Preço @ Vendida')) || undefined, dataSisbov: dataISO(v('Data Entrada SISBOV')),
        custoDiaRecria: numero(v('Custo Diario (REC)')) || undefined, custoDiaEngorda: numero(v('Custo Diario (EN)')) || undefined,
        valorCompraCab: numero(v('Valor de compra (cab)')) || undefined, ov: texto(v('OV')), acerto: numero(v('Acerto do Frigorifico')) || undefined,
        embarcadoEm: embarcou ? embarque : undefined, recebimentoEm: embarcou ? dataISO(v('Vencimento OV - Data Recebimento')) : undefined,
      });
    }
  }
  return r;
}
