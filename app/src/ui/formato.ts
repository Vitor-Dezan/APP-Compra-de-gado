/** Formatos brasileiros: 1.234,56 · dd/mm/aaaa · R$ */
const fBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fCache = new Map<number, Intl.NumberFormat>();

export function num(n: number | null | undefined, casas = 2): string {
  if (n == null || !Number.isFinite(n)) return '—';
  let f = fCache.get(casas);
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
    fCache.set(casas, f);
  }
  return f.format(n);
}

export function brl(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? '—' : fBRL.format(n);
}

export function pct(n: number | null | undefined, casas = 2): string {
  return n == null || !Number.isFinite(n) ? '—' : num(n * 100, casas) + '%';
}

/** ISO (aaaa-mm-dd ou data/hora) → dd/mm/aaaa */
export function dataBR(iso?: string | null): string {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

export function dataHoraBR(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Aceita "1.234,56", "345,5", "345.50", "R$ 400" e "50%". Vazio → undefined. */
export function lerNumero(s: string): number | undefined {
  let t = s.trim().replace(/\s/g, '').replace(/^R\$/i, '').replace(/%$/, '');
  if (!t) return undefined;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** número → texto para editar ("1234.5" → "1.234,50") */
export function paraEdicao(n: number | undefined | null, casas = 2): string {
  return n == null ? '' : num(n, casas);
}

export function tamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return num(bytes / 1024, 0) + ' KB';
  return num(bytes / 1024 / 1024, 1) + ' MB';
}
