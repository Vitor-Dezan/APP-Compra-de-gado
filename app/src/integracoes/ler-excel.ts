import { linhasCSV } from '../dominio/compra/importar-cadastros';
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

/** Excel ou CSV. O CSV salvo pelo Excel no Windows não vem em UTF-8. */
export async function lerTabelas(arquivo: File): Promise<Aba[]> {
  if (!/\.(csv|txt|xlsx)$/i.test(arquivo.name)) throw new Error('Escolha um arquivo do Excel (.xlsx) ou CSV.');
  if (/\.xlsx$/i.test(arquivo.name)) return lerExcel(arquivo);
  const bytes = await arquivo.arrayBuffer();
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  return [{ nome: arquivo.name, linhas: linhasCSV(texto) }];
}
