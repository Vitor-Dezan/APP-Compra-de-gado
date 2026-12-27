import type { LoteMultbovinos } from '../../integracoes/multbovinos-lotes';

const animais = (v: LoteMultbovinos[]) => v.reduce((s, x) => s + x.retrato.cabecas, 0);
const br = (d: string) => d.split('-').reverse().join('/');

/** Sem ninguém olhando, o relatório só entra se parecer completo e não for mais velho que o guardado. */
export function motivoParaNaoAplicar(novo: LoteMultbovinos[], guardado: LoteMultbovinos[], em: string): string | undefined {
  if (!novo.length) return 'O relatório veio sem nenhum lote.';
  const ultimo = guardado.map((x) => x.retrato.em).sort().at(-1);
  if (!ultimo) return undefined;
  if (em < ultimo) return `O arquivo é de ${br(em)} e já existem dados de ${br(ultimo)}.`;
  // compara só com a última leitura: lote que saiu do rebanho continua guardado
  const antes = animais(guardado.filter((x) => x.retrato.em === ultimo)), agora = animais(novo);
  return agora < antes / 2 ? `O relatório veio com ${agora} animais e o anterior tinha ${antes}. Pode estar incompleto.` : undefined;
}
