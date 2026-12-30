/**
 * Etapa concluída congela os campos dela: quem vem depois só continua o
 * processo. A tela (campo travado) e a gravação (recusa) usam a mesma regra.
 */
export interface CampoCongelado {
  /** nome do campo na tela */
  rotulo: string;
  /** o que já aconteceu, ex.: "a trava já foi salva" */
  motivo: string;
}
export type Congelados = Record<string, CampoCongelado>;

export const ler = (r: unknown, caminho: string) => caminho.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], r);
/** zero e "não" contam como campo em branco */
export const vazio = (v: unknown) => v == null || v === '' || v === 0 || v === false;
export const mesmo = (a: unknown, b: unknown) => (vazio(a) && vazio(b)) || JSON.stringify(a) === JSON.stringify(b);

/**
 * Junta os campos (caminho → nome na tela) aos já congelados. `sempre` = também
 * os que estão em branco; sem ele, o que faltou preencher ainda pode ser completado.
 */
export function congelar(c: Congelados, gravado: unknown, campos: Record<string, string>, motivo: string, sempre = false): Congelados {
  for (const [campo, rotulo] of Object.entries(campos))
    if (!c[campo] && (sempre || !vazio(ler(gravado, campo)))) c[campo] = { rotulo, motivo };
  return c;
}

/** Mensagens do que a gravação tentou mudar em campo congelado. */
export function mudancasCongeladas(c: Congelados, antes: unknown, depois: unknown): string[] {
  const porMotivo = new Map<string, string[]>();
  for (const [campo, x] of Object.entries(c))
    if (!mesmo(ler(antes, campo), ler(depois, campo))) porMotivo.set(x.motivo, [...(porMotivo.get(x.motivo) ?? []), x.rotulo]);
  return [...porMotivo].map(([motivo, r]) => `${[...new Set(r)].join(', ')}: não pode mais mudar, porque ${motivo}. Só o Gestor corrige.`);
}
