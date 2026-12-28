/**
 * Lotes finalidade do Multbovinos. A plataforma só conhece `FonteMultbovinos`:
 * hoje a fonte é o Excel do Gerador de Relatórios (uma linha por animal);
 * quando o fornecedor liberar um acesso de API, entra outra fonte aqui e nada
 * mais muda.
 */
import { comCabecalho, dataISO, type Aba, type Celula } from '../dominio/venda/planilha';
import { normalizarLote, type RetratoMultbovinos } from '../dominio/venda/plataforma';

export interface AnimalMultbovinos {
  lote: string; propriedade?: string; local?: string; sexo?: string; raca?: string; fornecedor?: string; sisbov?: string;
  dataEntrada?: string; dataSisbov?: string; pesoInicialKg?: number; ultimoPesoKg?: number; dataUltimoPeso?: string;
}
export interface FonteMultbovinos { buscarAnimais(): Promise<AnimalMultbovinos[]> }

/** Títulos exatos dos campos do Gerador de Relatórios. */
export const CAMPOS_MULTBOVINOS = [
  'Propriedade', 'Sexo', 'Raça', 'SISBOV', 'Data Identificação SISBOV', 'Data Certificação SISBOV', 'Fornecedor', 'Data Aquisição', 'Data Cadastro',
  'Localidade Atual', 'Lote Finalidade', 'Data Peso Inicial', 'Peso Inicial', 'Data Último Peso', 'Último Peso',
] as const;

export type CampoSisbov = 'Data Identificação SISBOV' | 'Data Certificação SISBOV';

const n = (c: Celula) => {
  const x = typeof c === 'number' ? c : Number(String(c ?? '').replace(/\s*kg$/i, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(x) && x > 0 ? x : undefined;
};
const t = (c: Celula) => String(c ?? '').trim() || undefined;

export function animaisDoRelatorio(abas: Aba[], sisbov: CampoSisbov = 'Data Identificação SISBOV'): AnimalMultbovinos[] {
  for (const aba of abas) {
    const c = comCabecalho(aba.linhas, ['Lote Finalidade']);
    if (!c) continue;
    if (c.tem('Data de embarque')) throw new Error('Este arquivo é a planilha de planejamento. Use a Carga inicial, mais abaixo.');
    return c.corpo.flatMap((l) => {
      const v = (k: (typeof CAMPOS_MULTBOVINOS)[number]) => l?.[c.col(k)];
      const lote = t(v('Lote Finalidade'));
      return lote ? [{
        lote, propriedade: t(v('Propriedade')), local: t(v('Localidade Atual')), sexo: t(v('Sexo')), raca: t(v('Raça')), fornecedor: t(v('Fornecedor')), sisbov: t(v('SISBOV')),
        dataEntrada: dataISO(v('Data Aquisição')) ?? dataISO(v('Data Cadastro')), dataSisbov: dataISO(v(sisbov)),
        pesoInicialKg: n(v('Peso Inicial')), ultimoPesoKg: n(v('Último Peso')), dataUltimoPeso: dataISO(v('Data Último Peso')),
      }] : [];
    });
  }
  throw new Error('Não achei a coluna "Lote Finalidade". Marque os campos indicados no Gerador de Relatórios e gere o XLSX de novo.');
}

export interface LoteMultbovinos { nome: string; propriedade?: string; sexo: string; raca: string; retrato: RetratoMultbovinos }

const media = (v: (number | undefined)[]) => {
  const x = v.filter((i): i is number => i != null);
  return x.length ? x.reduce((s, i) => s + i, 0) / x.length : undefined;
};
/** valor que mais aparece */
const comum = (v: (string | undefined)[]) => {
  const m = new Map<string, number>();
  for (const i of v) if (i) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
};
const maior = (v: (string | undefined)[]) => v.filter(Boolean).sort().at(-1);
const nomeSexo = (s?: string) => (/^f/i.test(s ?? '') ? 'Fêmea' : /^m/i.test(s ?? '') ? 'Macho' : (s ?? ''));

/** Uma linha por animal → um retrato por lote. */
export function resumirLotes(animais: AnimalMultbovinos[], em: string): LoteMultbovinos[] {
  const g = new Map<string, AnimalMultbovinos[]>();
  for (const a of animais) {
    const k = normalizarLote(a.lote);
    g.set(k, [...(g.get(k) ?? []), a]);
  }
  return [...g].map(([nome, as]) => ({
    nome, propriedade: comum(as.map((a) => a.propriedade)), sexo: nomeSexo(comum(as.map((a) => a.sexo))), raca: comum(as.map((a) => a.raca)) ?? '',
    retrato: {
      em, cabecas: as.length, local: comum(as.map((a) => a.local)), dataEntrada: maior(as.map((a) => a.dataEntrada)),
      pesoInicialKg: media(as.map((a) => a.pesoInicialKg)), ultimoPesoKg: media(as.map((a) => a.ultimoPesoKg)), dataUltimoPeso: maior(as.map((a) => a.dataUltimoPeso)),
      dataSisbov: maior(as.map((a) => a.dataSisbov)), semSisbov: as.filter((a) => !a.dataSisbov).length,
      fornecedores: [...new Set(as.flatMap((a) => a.fornecedor ?? []))].sort(),
    },
  })).sort((a, b) => a.nome.localeCompare(b.nome));
}
