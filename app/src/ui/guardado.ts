import { useState } from 'react';

/** useState que lembra a escolha enquanto a aba do navegador está aberta: voltar para a tela não perde onde estava. */
export function useGuardado<T>(chave: string, padrao: T): [T, (v: T | ((antes: T) => T)) => void] {
  const k = 'tela.' + chave;
  const [v, setV] = useState<T>(() => { try { const s = sessionStorage.getItem(k); return s ? (JSON.parse(s) as T) : padrao; } catch { return padrao; } });
  const mudar = (n: T | ((antes: T) => T)) => setV((antes) => {
    const novo = typeof n === 'function' ? (n as (a: T) => T)(antes) : n;
    try { sessionStorage.setItem(k, JSON.stringify(novo)); } catch { /* navegador sem espaço: só não lembra */ }
    return novo;
  });
  return [v, mudar];
}
