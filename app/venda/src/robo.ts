/** Pede o relatório ao robô do Multbovinos e acompanha o andamento. */
import { useSyncExternalStore } from 'react';
import { nuvem } from '../../src/dados/nuvem';
import { sincronizarAgora } from '../../src/dados/nuvem-sync';
import { trabalhando, type EstadoRobo } from '../../src/dominio/venda/relatorio-robo';

let estado: EstadoRobo | undefined;
let falha = '';
let foto: { estado?: EstadoRobo; falha: string } = { falha };
const ouvintes = new Set<() => void>();
const mudar = (e: EstadoRobo | undefined, f = '') => {
  if (e?.situacao === 'pronto' && trabalhando(estado)) void sincronizarAgora();
  estado = e; falha = f; foto = { estado, falha };
  ouvintes.forEach((x) => x());
};
export const useRobo = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => foto);

// modo de teste, sem nuvem: um robô de mentira percorre as etapas
const ETAPAS: EstadoRobo['situacao'][] = ['pedido', 'buscando', 'enviando', 'pronto'];
let inicio = 0;
function ensaio(pedir: boolean): EstadoRobo {
  if (pedir) inicio = Date.now();
  if (!inicio) return { situacao: 'parado', ligado: true };
  const i = Math.min(3, Math.floor((Date.now() - inicio) / 2000));
  return { situacao: ETAPAS[i], ligado: true, terminouEm: i === 3 ? new Date(inicio + 6000).toISOString() : null };
}

async function chamar(funcao: 'situacao_robo' | 'pedir_relatorio'): Promise<EstadoRobo> {
  if (!nuvem) return ensaio(funcao === 'pedir_relatorio');
  const { data, error } = await nuvem.rpc(funcao);
  if (error) throw error;
  return data as EstadoRobo;
}

async function olhar() {
  try { mudar(await chamar('situacao_robo'), falha); } catch { /* sem internet: mantém o que já sabia */ }
}

export async function pedirRelatorio(): Promise<void> {
  try { mudar(await chamar('pedir_relatorio')); } catch (e) {
    console.warn('robô', e);
    mudar(estado, (e as { code?: string }).code === '42501' ? 'Seu perfil não pode atualizar os lotes.' : 'Não consegui falar com o robô. Confira a internet e tente de novo.');
  }
}

/** Olha de perto enquanto o robô trabalha e de longe no resto do tempo. */
export function vigiarRobo(): () => void {
  let ultimo = 0;
  const ver = () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - ultimo < (trabalhando(estado) ? 0 : 30_000)) return;
    ultimo = Date.now();
    void olhar();
  };
  const relogio = setInterval(ver, nuvem ? 5000 : 500);
  document.addEventListener('visibilitychange', ver);
  ver();
  return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', ver); };
}
