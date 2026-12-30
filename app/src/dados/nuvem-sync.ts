/** Liga a sincronização ao Supabase e mostra a situação no topo do app. */
import { useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { banco } from './banco-local';
import { nuvem } from './nuvem';
import { usuarioAtual } from './sessao';
import { contarPendentes, esquecerOQueNaoVe, recomecarParceiros, sincronizar, type RegistroNuvem, type RespostaEnvio, type Servidor } from './sincronizacao';

const servidor: Servidor = {
  async enviar(itens) {
    const { data, error } = await nuvem!.rpc('enviar_registros', { p_itens: itens });
    if (error) throw error;
    return data as RespostaEnvio[];
  },
  async baixar(desde, limite) {
    const { data, error } = await nuvem!.rpc('baixar_registros', { p_desde: desde, p_limite: limite });
    if (error) throw error;
    return data as RegistroNuvem[];
  },
  async enviarArquivo(id, blob) {
    const { error } = await nuvem!.storage.from('anexos').upload(id, blob, { contentType: blob.type || 'application/octet-stream' });
    if (error && !/exist/i.test(error.message)) throw error;
  },
};

/** Baixa um anexo enviado por outro aparelho. */
export async function baixarArquivo(id: string): Promise<Blob | null> {
  if (!nuvem) return null;
  const { data } = await nuvem.storage.from('anexos').download(id);
  if (!data) return null;
  await banco.arquivos.put({ id, blob: data });
  await banco.versoes.put({ chave: 'arquivos|' + id, rev: 1, base: {} });
  return data;
}

export interface SituacaoNuvem { estado: 'parado' | 'enviando' | 'em_dia' | 'sem_internet' | 'erro'; pendentes: number; negados: number }
let situacao: SituacaoNuvem = { estado: 'parado', pendentes: 0, negados: 0 };
const ouvintes = new Set<() => void>();
const mudar = (p: Partial<SituacaoNuvem>) => { situacao = { ...situacao, ...p }; ouvintes.forEach((f) => f()); };
export const useSituacaoNuvem = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => situacao);

let rodando = false;
let denovo = false;
export async function sincronizarAgora(): Promise<void> {
  if (!nuvem) return;
  if (rodando) { denovo = true; return; }
  rodando = true;
  try {
    if (!navigator.onLine) { mudar({ estado: 'sem_internet' }); return; }
    mudar({ estado: 'enviando' });
    // duas abas abertas não sincronizam ao mesmo tempo
    const rodar = async () => {
      const u = usuarioAtual();
      // só o cargo quando não há ajuste, como já estava guardado nos aparelhos
      const ajustes = Object.entries(u.acessos ?? {}).sort().map((x) => x.join(':')).join();
      const perfis = [...u.perfis].sort().join() + (ajustes && '|' + ajustes);
      const antes = localStorage.getItem('compra-gado.perfis-sync');
      if (antes !== null && antes !== perfis) {
        await recomecarParceiros(banco);
        await esquecerOQueNaoVe(banco, u);
      }
      localStorage.setItem('compra-gado.perfis-sync', perfis);
      return sincronizar(banco, servidor);
    };
    const r = navigator.locks ? await navigator.locks.request('compra-gado-sync', rodar) : await rodar();
    mudar({ estado: 'em_dia', negados: r.negados });
  } catch (e) {
    console.warn('sincronização', e);
    mudar({ estado: navigator.onLine ? 'erro' : 'sem_internet' });
  } finally {
    rodando = false;
    if (denovo) { denovo = false; void sincronizarAgora(); }
  }
}

/** Começa depois do login. Devolve como parar. */
export function iniciarSincronizacao(intervalo = 30_000): () => void {
  if (!nuvem) return () => {};
  const agora = () => { if (document.visibilityState === 'visible') void sincronizarAgora(); };
  let espera: ReturnType<typeof setTimeout> | undefined;
  let antes = 0;
  // gravou algo no aparelho: envia logo depois
  const sub = liveQuery(() => contarPendentes(banco)).subscribe((n) => {
    mudar({ pendentes: n });
    if (n > antes) { clearTimeout(espera); espera = setTimeout(agora, 1500); }
    antes = n;
  });
  const relogio = setInterval(agora, intervalo);
  window.addEventListener('online', agora);
  document.addEventListener('visibilitychange', agora);
  agora();
  return () => {
    sub.unsubscribe();
    clearTimeout(espera);
    clearInterval(relogio);
    window.removeEventListener('online', agora);
    document.removeEventListener('visibilitychange', agora);
  };
}
