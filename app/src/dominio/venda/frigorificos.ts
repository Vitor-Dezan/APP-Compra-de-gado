/** Carga dos BPs de frigorífico e cliente: lê a planilha do SAP (Excel ou CSV) pelo cabeçalho. */
import type { ParceiroBP } from '../compra/tipos';
import type { Aba, Celula } from './planilha';

export interface FrigorificoLido { numeroBP: string; nome: string; cpfCnpj?: string; municipio?: string; uf?: string }
export interface LeituraFrigorificos {
  registros: FrigorificoLido[];
  /** linhas que ficaram de fora, com o motivo */
  erros: string[];
  /** linhas de fornecedor, corretor ou transportador, quando a planilha tem a coluna Tipo */
  outrosTipos: number;
}

export const COLUNAS_FRIGORIFICO = ['Nº BP', 'Nome', 'CNPJ', 'Município', 'UF'];

const chave = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const texto = (c: Celula) => (c == null || c instanceof Date ? '' : String(c).replace(/\s+/g, ' ').trim());
const soNumero = (s: string) => /^\d+$/.test(s);

const NOMES = {
  bp: ['n bp', 'no bp', 'numero bp', 'numero do bp', 'cod bp', 'codigo bp', 'codigo do bp', 'bp', 'n do bp', 'parceiro de negocios', 'parceiro de negocio', 'n parceiro', 'parceiro', 'business partner', 'codigo cliente', 'codigo do cliente', 'cod cliente', 'n cliente', 'n do cliente', 'cliente', 'customer', 'kunnr', 'codigo sap', 'codigo'],
  nome: ['nome', 'razao social', 'nome 1', 'nome1', 'name 1', 'name', 'nome do parceiro', 'nome parceiro', 'nome do cliente', 'nome cliente', 'nome da organizacao', 'nome do frigorifico', 'frigorifico', 'denominacao', 'descricao', 'cliente', 'parceiro', 'parceiro de negocios'],
  doc: ['cnpj', 'cpf cnpj', 'cnpj cpf', 'documento', 'n id fiscal', 'cpf'],
  municipio: ['municipio', 'cidade', 'local', 'city'],
  uf: ['uf', 'estado', 'regiao', 'region'],
  tipo: ['tipo', 'tipos', 'funcao', 'papel'],
};

/** Coluna pelo cabeçalho. `serve` desempata: "Cliente" pode ser o número ou o nome. */
function coluna(cab: string[], linhas: string[][], nomes: string[], serve?: (v: string) => boolean): number {
  for (const n of nomes) for (let k = 0; k < cab.length; k++) {
    if (cab[k] !== n) continue;
    const v = linhas.map((l) => l[k] ?? '').filter(Boolean);
    if (!serve || v.filter(serve).length * 2 > v.length) return k;
  }
  return -1;
}

const OUTRO = /fornec|vendedor|produtor|corret|comission|transport/;
const ABATE = /frigorif|abate|client|comprador|customer/;

export function lerFrigorificos(abas: Aba[]): LeituraFrigorificos {
  for (const aba of abas) {
    const linhas = aba.linhas.map((l) => l.map(texto));
    for (let i = 0; i < Math.min(linhas.length, 20); i++) {
      const cab = linhas[i].map(chave);
      const dados = linhas.slice(i + 1);
      const bp = coluna(cab, dados, NOMES.bp, soNumero);
      const nome = coluna(cab, dados, NOMES.nome, (v) => !soNumero(v));
      if (bp < 0 || nome < 0) continue;
      return montar(dados, i + 2, { bp, nome, doc: coluna(cab, dados, NOMES.doc), municipio: coluna(cab, dados, NOMES.municipio), uf: coluna(cab, dados, NOMES.uf), tipo: coluna(cab, dados, NOMES.tipo) });
    }
  }
  throw new Error('Não achei as colunas Nº BP e Nome neste arquivo. Confira o cabeçalho ou use o modelo.');
}

function montar(dados: string[][], primeira: number, c: Record<keyof typeof NOMES, number>): LeituraFrigorificos {
  const lidos = new Map<string, FrigorificoLido>();
  const erros: string[] = [];
  let outrosTipos = 0;
  dados.forEach((l, k) => {
    const v = (i: number) => (i < 0 ? '' : l[i] ?? '');
    if (!l.some(Boolean)) return;
    const tipo = chave(v(c.tipo));
    if (OUTRO.test(tipo) && !ABATE.test(tipo)) return void outrosTipos++;
    const n = primeira + k;
    const numeroBP = v(c.bp).replace(/^0+(?=\d)/, '');
    const nome = v(c.nome).toUpperCase();
    if (!numeroBP || !nome) return void erros.push(`Linha ${n}: falta o nº do BP ou o nome.`);
    if (!/^\d{1,10}$/.test(numeroBP)) return void erros.push(`Linha ${n}: o nº do BP “${numeroBP}” não é só número.`);
    const antes = lidos.get(numeroBP);
    if (antes) {
      if (antes.nome !== nome) erros.push(`Linha ${n}: o BP ${numeroBP} aparece com dois nomes. Fiquei com ${antes.nome}.`);
      return;
    }
    // o Excel tira os zeros do começo do CNPJ; o CNPJ novo pode ter letras
    let cpfCnpj = v(c.doc).toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (/^\d{12,13}$/.test(cpfCnpj)) cpfCnpj = cpfCnpj.padStart(14, '0');
    if (cpfCnpj && !/^(\d{11}|[0-9A-Z]{12}\d{2})$/.test(cpfCnpj)) { erros.push(`Linha ${n} (BP ${numeroBP}): CNPJ incompleto. O BP entra sem ele.`); cpfCnpj = ''; }
    const uf = v(c.uf).toUpperCase();
    lidos.set(numeroBP, { numeroBP, nome, ...(cpfCnpj && { cpfCnpj }), ...(v(c.municipio) && { municipio: v(c.municipio) }), ...(/^[A-Z]{2}$/.test(uf) && { uf }) });
  });
  return { registros: [...lidos.values()], erros, outrosTipos };
}

/** O mesmo frigorífico tem várias unidades: a cidade diz qual é, se o nome não disser. */
export function nomeFrigorifico(p: Pick<ParceiroBP, 'nome' | 'municipio' | 'uf'>): string {
  const cidade = p.municipio && !chave(p.nome).includes(chave(p.municipio)) ? ` · ${p.municipio}${p.uf ? '/' + p.uf : ''}` : '';
  return p.nome + cidade;
}
export const rotuloFrigorifico = (p: Pick<ParceiroBP, 'numeroBP' | 'nome' | 'municipio' | 'uf'>) => `${p.numeroBP} – ${nomeFrigorifico(p)}`;
