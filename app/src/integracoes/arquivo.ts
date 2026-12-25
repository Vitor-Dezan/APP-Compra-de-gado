/** Geração de arquivos para baixar no navegador. */

export function baixar(nome: string, conteudo: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(conteudo);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** CSV com ";" e BOM: abre direto no Excel em português. */
export function paraCSV(linhas: string[][]): string {
  const esc = (s: string) => (/[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  return '\uFEFF' + linhas.map((l) => l.map(esc).join(';')).join('\r\n');
}

export function baixarCSV(nome: string, linhas: string[][]) {
  baixar(nome, new Blob([paraCSV(linhas)], { type: 'text/csv;charset=utf-8' }));
}
