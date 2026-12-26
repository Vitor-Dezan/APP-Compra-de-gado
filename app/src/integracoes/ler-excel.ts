import type { Aba, Celula } from '../dominio/venda/planilha';

/** Lê todas as abas de um .xlsx no próprio navegador: o arquivo não sai do computador. */
export async function lerExcel(arquivo: File): Promise<Aba[]> {
  if (!/\.xlsx$/i.test(arquivo.name)) throw new Error('Escolha um arquivo do Excel (.xlsx).');
  const { default: ler } = await import('read-excel-file/browser');
  try {
    return (await ler(arquivo)).map((a) => ({ nome: a.sheet, linhas: a.data as Celula[][] }));
  } catch {
    throw new Error('Não consegui abrir este arquivo. Salve de novo pelo Excel como .xlsx e tente outra vez.');
  }
}
