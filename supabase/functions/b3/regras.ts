/**
 * Fechamento do boi gordo pelo arquivo público e leve da B3, o "Boletim de
 * Negociação simplificado" (SPRDAAMMDD.zip). Sem senha e sem depender de computador.
 */
export interface Preco { ultimo?: number; ajuste?: number; minimo?: number; maximo?: number }
export interface Fechamento { data: string; contratos: Record<string, Preco> }
export interface ServicoB3 {
  /** guarda e devolve desde quando precisa e os dias que já tem */
  gravar(f: Fechamento[]): Promise<{ desde: string; tem: string[] }>;
  baixar(nome: string): Promise<Uint8Array>;
}

/** antes disso o arquivo do dia ainda não saiu */
const HORA_FECHAMENTO = 19;
/** os últimos dias são conferidos de novo: a B3 corrige o arquivo durante a noite */
const CONFERIR_DE_NOVO = 1;
/** a nuvem dá pouco tempo por chamada: o resto fica para a próxima, meia hora depois */
const POR_VEZ = 5;
const TENTATIVAS = 20;
const CAMPOS = { ultimo: 'LastPric', ajuste: 'AdjstdQt', minimo: 'MinPric', maximo: 'MaxPric' } as const;

export async function abrirZip(b: Uint8Array): Promise<{ nome: string; bytes: () => Promise<Uint8Array> }[]> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fim = b.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) return [];
  const itens = [];
  let p = v.getUint32(fim + 16, true);
  for (let n = v.getUint16(fim + 10, true); n > 0; n--) {
    const metodo = v.getUint16(p + 10, true), tamanho = v.getUint32(p + 20, true), nomeTam = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nomeTam));
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const dados = b.slice(inicio, inicio + tamanho);
    itens.push({ nome, bytes: async () => (metodo === 0 ? dados : new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())) });
    p += 46 + nomeTam + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return itens;
}

/** O arquivo traz várias versões do mesmo dia, uma dentro da outra: vale a última. */
export async function ultimoXml(b: Uint8Array): Promise<string> {
  const itens = (await abrirZip(b)).sort((x, y) => (x.nome < y.nome ? -1 : 1));
  const dentro = itens.filter((x) => /\.zip$/i.test(x.nome)).at(-1);
  if (dentro) return ultimoXml(await dentro.bytes());
  const xml = itens.filter((x) => /\.xml$/i.test(x.nome)).at(-1);
  return xml ? new TextDecoder().decode(await xml.bytes()) : '';
}

/** Contratos de boi gordo (BGI) do dia. Linha de outro pregão fica de fora. */
export function lerContratos(xml: string, dia: string): Record<string, Preco> {
  const r: Record<string, Preco> = {};
  for (const [b] of xml.matchAll(/<PricRpt>[\s\S]*?<\/PricRpt>/g)) {
    const papel = /<TckrSymb>(BGI[FGHJKMNQUVXZ]\d\d)<\/TckrSymb>/.exec(b)?.[1];
    if (!papel || /<TradDt>\s*<Dt>([\d-]+)<\/Dt>/.exec(b)?.[1] !== dia) continue;
    const precos: Preco = {};
    for (const [nome, marca] of Object.entries(CAMPOS) as [keyof Preco, string][]) {
      const n = Number(new RegExp(`<${marca}\\b[^>]*>([\\d.]+)<`).exec(b)?.[1]);
      if (n > 0) precos[nome] = n;
    }
    if (Object.keys(precos).length) r[papel] = precos;
  }
  return r;
}

const mais = (dia: string, n: number) => new Date(Date.parse(dia) + n * 864e5).toISOString().slice(0, 10);

/** Busca os dias que faltam, do mais novo para o mais antigo. Devolve o que gravou. */
export async function atualizar(s: ServicoB3, agora = new Date()): Promise<string[]> {
  // a nuvem roda em UTC; a B3 segue Brasília, UTC−3 o ano todo
  const brasilia = new Date(agora.getTime() - 3 * 36e5);
  const hoje = brasilia.toISOString().slice(0, 10);
  const ate = brasilia.getUTCHours() >= HORA_FECHAMENTO ? hoje : mais(hoje, -1);
  const { desde, tem } = await s.gravar([]);
  const gravados: string[] = [];
  let uteis = 0;
  for (let dia = ate, n = 0; dia >= desde && n < TENTATIVAS && gravados.length < POR_VEZ; dia = mais(dia, -1)) {
    if ([0, 6].includes(new Date(dia).getUTCDay())) continue;
    if (tem.includes(dia) && uteis++ >= CONFERIR_DE_NOVO) continue;
    n++;
    const b = await s.baixar(`SPRD${dia.slice(2).replaceAll('-', '')}.zip`);
    // feriado ou arquivo que ainda não saiu: vem um zip vazio
    const contratos = b.length > 100 ? lerContratos(await ultimoXml(b), dia) : {};
    if (!Object.keys(contratos).length) continue;
    await s.gravar([{ data: dia, contratos }]);
    gravados.push(dia);
  }
  return gravados;
}
