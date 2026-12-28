/** Colunas escolhidas em cada tabela, guardadas neste navegador até a pessoa mudar. */
interface Escolha { ligadas: string[]; desligadas: string[] }
type Col = { id: string; visivel?: boolean };

// o nome da tabela pode ter o número do registro (mapa de cada oportunidade): a escolha vale para todos
const chave = (tabela: string) => `colunas.${tabela.replace(/[\s_-]*\d+/g, '')}`;

export function colunasVisiveis(tabela: string, colunas: Col[]): Set<string> {
  let e: Partial<Escolha> = {};
  try { e = JSON.parse(localStorage.getItem(chave(tabela)) ?? '{}') ?? {}; } catch { /* sem escolha guardada */ }
  const ids = colunas.filter((c) => (c.visivel === false ? e.ligadas?.includes(c.id) : !e.desligadas?.includes(c.id))).map((c) => c.id);
  return new Set(ids.length ? ids : colunas.filter((c) => c.visivel !== false).map((c) => c.id));
}

/** Guarda só o que difere do padrão: coluna nova no app continua aparecendo para quem já escolheu. */
export function guardarColunas(tabela: string, colunas: Col[], visiveis: Set<string>): void {
  const e: Escolha = {
    ligadas: colunas.filter((c) => c.visivel === false && visiveis.has(c.id)).map((c) => c.id),
    desligadas: colunas.filter((c) => c.visivel !== false && !visiveis.has(c.id)).map((c) => c.id),
  };
  try {
    if (e.ligadas.length || e.desligadas.length) localStorage.setItem(chave(tabela), JSON.stringify(e));
    else localStorage.removeItem(chave(tabela));
  } catch { /* navegador sem espaço ou bloqueado: vale só enquanto a tela está aberta */ }
}
