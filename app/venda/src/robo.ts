import Dexie, { type Table } from 'dexie';
import { banco } from '../../src/dados/banco-local';
import { errosDe } from '../../src/dados/compra';
import { aplicarMultbovinos } from '../../src/dados/venda';
import type { Usuario } from '../../src/dominio/compra/tipos';
import { motivoParaNaoAplicar } from '../../src/dominio/venda/relatorio-robo';
import { lerExcel } from '../../src/integracoes/ler-excel';
import { animaisDoRelatorio, resumirLotes, type CampoSisbov } from '../../src/integracoes/multbovinos-lotes';

/** O navegador guarda o acesso ao arquivo escolhido (Chrome e Edge no computador). */
export interface ArquivoLigado {
  name: string;
  getFile(): Promise<File>;
  queryPermission?(o: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'read' }): Promise<PermissionState>;
}
export interface Ligacao {
  id: 'multbovinos'; arquivo: ArquivoLigado; sisbov: CampoSisbov;
  /** data de modificação do último arquivo lido com sucesso */
  lido?: number;
  lotes?: number; animais?: number; atualizados?: number; novos?: number;
  /** data de modificação do arquivo visto na última conferência */
  visto?: number;
  semPermissao?: boolean; problema?: string; podeForcar?: boolean;
}

// só deste computador: não vai para a nuvem
class BancoRobo extends Dexie {
  ligacao!: Table<Ligacao, string>;
  constructor() { super('venda-robo'); this.version(1).stores({ ligacao: 'id' }); }
}
export const bancoRobo = new BancoRobo();

type Seletor = (o: object) => Promise<ArquivoLigado[]>;
const seletor = () => (window as unknown as { showOpenFilePicker?: Seletor }).showOpenFilePicker;
export const podeLigarArquivo = () => !!seletor();

export async function ligarArquivo(u: Usuario, sisbov: CampoSisbov): Promise<void> {
  let arquivo: ArquivoLigado;
  try { [arquivo] = await seletor()!({ types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); }
  catch (x) { if ((x as Error).name === 'AbortError') return; throw x; }
  await bancoRobo.ligacao.put({ id: 'multbovinos', arquivo, sisbov });
  await conferirArquivo(u);
}
export const desligarArquivo = () => bancoRobo.ligacao.delete('multbovinos');

export async function permitirArquivo(u: Usuario): Promise<void> {
  const l = await bancoRobo.ligacao.get('multbovinos');
  if (await l?.arquivo.requestPermission?.({ mode: 'read' }) === 'granted') await conferirArquivo(u);
}

const diaDe = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** reler = lê de novo o mesmo arquivo, com as conferências; aceitar = a pessoa viu o aviso e quer usar assim mesmo */
type Modo = 'reler' | 'aceitar';
let andando: Promise<void> | undefined;
/** Lê o arquivo do robô se ele mudou desde a última vez. */
export function conferirArquivo(u: Usuario, modo?: Modo): Promise<void> {
  andando ??= conferir(u, modo).finally(() => { andando = undefined; });
  return andando;
}
async function conferir(u: Usuario, modo?: Modo): Promise<void> {
  const l = await bancoRobo.ligacao.get('multbovinos');
  if (!l) return;
  const anotar = (x: Partial<Ligacao>) => bancoRobo.ligacao.update('multbovinos', { semPermissao: false, problema: undefined, podeForcar: false, ...x });
  if (l.arquivo.queryPermission && await l.arquivo.queryPermission({ mode: 'read' }) !== 'granted') { await anotar({ semPermissao: true }); return; }
  let f: File;
  try { f = await l.arquivo.getFile(); } catch { await anotar({ problema: `Não achei o arquivo ${l.arquivo.name}. Veja se ele mudou de pasta.` }); return; }
  const visto = f.lastModified;
  if (!modo && visto === l.lido) { await anotar({ visto }); return; }
  // o mesmo arquivo já recusado: espera o próximo
  if (!modo && visto === l.visto && l.problema && !l.semPermissao) return;
  try {
    const em = diaDe(visto);
    const lotes = resumirLotes(animaisDoRelatorio(await lerExcel(f), l.sisbov), em);
    const motivo = modo === 'aceitar' && lotes.length ? undefined : motivoParaNaoAplicar(lotes, await banco.lotesMultbovinos.toArray(), em);
    if (motivo) { await anotar({ visto, problema: motivo, podeForcar: lotes.length > 0 }); return; }
    const r = await aplicarMultbovinos(banco, u, lotes);
    await anotar({ visto, lido: visto, lotes: lotes.length, animais: lotes.reduce((s, x) => s + x.retrato.cabecas, 0), atualizados: r.atualizados.length, novos: r.novos.length });
  } catch (x) { await anotar({ visto, problema: errosDe(x).join(' ') }); }
}

/** Confere ao abrir, ao voltar para a aba e a cada 5 minutos. */
export function vigiarArquivo(u: Usuario): () => void {
  const ver = () => { if (document.visibilityState === 'visible') void conferirArquivo(u); };
  void conferirArquivo(u);
  const t = setInterval(() => void conferirArquivo(u), 5 * 60_000);
  document.addEventListener('visibilitychange', ver);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', ver); };
}
/** passou de 2 dias sem arquivo novo */
export const roboParado = (l: Ligacao) => !!l.visto && Date.now() - l.visto > 2 * 86_400_000;
