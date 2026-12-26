/**
 * Dados da empresa no app publicado. O endereço do app abre para qualquer um
 * (só aparece o login), então premissas de custo, margens e parceiros NÃO vão
 * dentro dele (ver `semDadosDaEmpresa` no vite.config.ts): ficam no banco e
 * descem depois do login. Uma cópia fica no aparelho para usar sem internet.
 */
import { usarPremissas, type BasePremissas } from '../dominio/precificacao/motor';
import { nuvem } from './nuvem';

const CHAVE = 'compra-gado.premissas';

function aplicar(base: unknown): boolean {
  const b = base as BasePremissas | null;
  if (!b?.geral || !b.fazendas || !b.desempenho || !b.faixas || !b.margens || !b.regras || !b.racas) return false;
  usarPremissas(b);
  return true;
}

function doAparelho(): boolean {
  try {
    return aplicar(JSON.parse(localStorage.getItem(CHAVE) ?? 'null'));
  } catch {
    return false;
  }
}

// sem Supabase (modo de teste) as premissas já estão no app
let prontas = !nuvem || doAparelho();
export const premissasProntas = () => prontas;

/** Busca as premissas mais novas (cadastros e compras vêm pela sincronização). */
export async function baixarDadosDaEmpresa(): Promise<void> {
  if (!nuvem) return;
  const { data, error } = await nuvem.from('premissas_versao').select('base').order('id', { ascending: false }).limit(1).maybeSingle();
  if (error || !aplicar(data?.base)) {
    if (prontas) return; // segue com as que estão no aparelho
    throw new Error(error ? 'Não foi possível buscar as premissas. Confira a internet e tente de novo.' : 'As premissas da calculadora ainda não foram cadastradas no banco.');
  }
  localStorage.setItem(CHAVE, JSON.stringify(data!.base));
  prontas = true;
}
