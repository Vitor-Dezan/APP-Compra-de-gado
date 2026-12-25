/** Relatório de fechamento em PDF e em Excel (as bibliotecas só carregam ao gerar). */
import type { Celula, Fechamento, Formato } from '../dominio/compra/fechamento';
import { brl, num, pct } from '../ui/formato';

export function textoCelula(c: Celula): string {
  if (typeof c === 'string') return c;
  switch (c.f) {
    case 'brl': return brl(c.n);
    case 'pct': return pct(c.n);
    case 'int': return num(c.n, 0);
    case 'num1': return num(c.n, 1);
    case 'num3': return num(c.n, 3);
    default: return num(c.n);
  }
}

const MARROM: [number, number, number] = [59, 38, 16];
const CARAMELO: [number, number, number] = [132, 84, 27];
const CREME: [number, number, number] = [251, 244, 225];

export async function pdfFechamento(f: Fechamento): Promise<ArrayBuffer> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = 12;
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  doc.setFillColor(...MARROM).rect(0, 0, largura, 20, 'F');
  doc.setTextColor(...CREME).setFont('helvetica', 'bold').setFontSize(14).text(f.titulo, L, 10);
  doc.setFont('helvetica', 'normal').setFontSize(9).text('Pecuária Jotabasso · Compra de Gado' + (f.previa ? ' · PRÉVIA (compra ainda não finalizada)' : ''), L, 16);
  let y = 27;
  for (const s of f.secoes) {
    if (y > altura - 30) { doc.addPage(); y = 16; }
    doc.setTextColor(...CARAMELO).setFont('helvetica', 'bold').setFontSize(10.5).text(s.titulo, L, y);
    if (s.pares) {
      // duas colunas de rótulo/valor
      const meio = Math.ceil(s.pares.length / 2);
      const corpo = Array.from({ length: meio }, (_, k) =>
        [s.pares![k], s.pares![k + meio]].flatMap((p) => (p ? [p[0], textoCelula(p[1])] : ['', ''])));
      autoTable(doc, {
        startY: y + 2, margin: { left: L, right: L }, body: corpo, theme: 'plain',
        styles: { fontSize: 8.5, cellPadding: 1, textColor: MARROM },
        columnStyles: { 0: { cellWidth: 40, textColor: CARAMELO }, 1: { cellWidth: 53, fontStyle: 'bold' }, 2: { cellWidth: 40, textColor: CARAMELO }, 3: { fontStyle: 'bold' } },
      });
    } else if (s.tabela) {
      const direita = s.tabela.cabecalho.map((_, k) => s.tabela!.linhas.some((l) => typeof l[k] === 'object'));
      autoTable(doc, {
        startY: y + 2, margin: { left: L, right: L, bottom: 14 },
        head: [s.tabela.cabecalho],
        body: s.tabela.linhas.map((l) => l.map(textoCelula)),
        foot: s.tabela.total ? [s.tabela.total.map(textoCelula)] : undefined,
        showFoot: 'lastPage',
        styles: { fontSize: 8, cellPadding: 1.3, textColor: MARROM },
        headStyles: { fillColor: MARROM, textColor: CREME },
        footStyles: { fillColor: CREME, textColor: MARROM },
        didParseCell: (h) => { if (direita[h.column.index]) h.cell.styles.halign = 'right'; },
      });
    }
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p).setFont('helvetica', 'normal').setFontSize(8).setTextColor(...CARAMELO);
    doc.text(`${f.previa ? 'PRÉVIA · ' : ''}${p} / ${paginas}`, largura - L, altura - 6, { align: 'right' });
  }
  return doc.output('arraybuffer');
}

const FORMATO_EXCEL: Record<Formato, string> = {
  int: '#,##0', num1: '#,##0.0', num2: '#,##0.00', num3: '#,##0.000', brl: '"R$" #,##0.00', pct: '0.00%',
};

export async function excelFechamento(f: Fechamento): Promise<Blob> {
  const { default: escrever } = await import('write-excel-file/universal');
  const cel = (c: Celula, negrito = false) =>
    typeof c === 'string' ? { value: c, type: String, ...(negrito ? { fontWeight: 'bold' as const } : {}) }
      : c.n == null || !Number.isFinite(c.n) ? null
        : { value: c.n, type: Number, format: FORMATO_EXCEL[c.f], ...(negrito ? { fontWeight: 'bold' as const } : {}) };
  const cab = (t: string) => ({ value: t, type: String, fontWeight: 'bold' as const, backgroundColor: '#3B2610', textColor: '#FBF4E1' });
  const secao = (s: Fechamento['secoes'][number]) => [
    ...(s.pares ?? []).map(([r, v]) => [cel(r), cel(v)]),
    ...(s.tabela ? [s.tabela.cabecalho.map(cab), ...s.tabela.linhas.map((l) => l.map((x) => cel(x))), ...(s.tabela.total ? [s.tabela.total.map((x) => cel(x, true))] : [])] : []),
  ];
  const principal = [
    [cel(f.titulo, true)],
    [cel(f.previa ? 'PRÉVIA: compra ainda não finalizada' : 'Compra finalizada')],
    ...f.secoes.filter((s) => !s.anexo).flatMap((s) => [[], [cel(s.titulo, true)], ...secao(s)]),
  ];
  const folhas = [
    { sheet: 'Fechamento', data: principal, columns: [{ width: 30 }, { width: 34 }, ...Array.from({ length: 8 }, () => ({ width: 17 }))] },
    ...f.secoes.filter((s) => s.anexo).map((s) => ({ sheet: s.titulo, data: secao(s), columns: s.tabela!.cabecalho.map(() => ({ width: 18 })) })),
  ];
  return escrever(folhas).toBlob();
}
