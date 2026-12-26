import { useLiveQuery } from 'dexie-react-hooks';
import { banco } from '../dados/banco-local';
import { FAZENDAS_CADASTRO, FORMAS_PAGAMENTO, RACAS, CATEGORIAS_GTA, rotuloBP } from '../dominio/compra/cadastros-padrao';
import type { ParceiroBP } from '../dominio/compra/tipos';

/** Cadastros para os campos de seleção (só a descrição aparece; o código fica interno). */
export function useCadastros() {
  const parceiros = useLiveQuery(() => banco.parceiros.orderBy('nome').toArray(), []) ?? [];
  const condicoes = useLiveQuery(() => banco.condicoesPagamento.toArray(), []) ?? [];
  const responsaveis = useLiveQuery(() => banco.responsaveis.orderBy('nome').toArray(), []) ?? [];
  const locais = useLiveQuery(() => banco.locaisRecepcao.toArray(), []) ?? [];
  locais.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const porTipo = (t: ParceiroBP['tipos'][number]) => parceiros.filter((p) => p.tipos.includes(t));
  const nomeBP = (n?: string) => {
    if (!n) return '—';
    const p = parceiros.find((x) => x.numeroBP === n);
    return p ? rotuloBP(p.numeroBP, p.nome) : n;
  };
  return {
    parceiros,
    fornecedores: porTipo('fornecedor'),
    corretores: porTipo('corretor'),
    transportadores: porTipo('transportador'),
    condicoes,
    formas: FORMAS_PAGAMENTO,
    responsaveis,
    locais,
    fazendas: FAZENDAS_CADASTRO,
    racas: RACAS,
    categorias: CATEGORIAS_GTA,
    nomeBP,
    nomeFazenda: (id?: string) => FAZENDAS_CADASTRO.find((f) => f.id === id)?.descricao ?? '—',
  };
}
