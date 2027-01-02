/**
 * O que cada cargo vê e mexe, aba por aba. O cargo dá o nível de partida e o
 * Gestor ajusta por pessoa (`usuario.acessos`). A mesma tabela está no banco
 * (migração 0010), que é quem de fato recusa; um teste confere se são iguais.
 */
import type { Perfil, Usuario } from './compra/tipos';

/** 0 = não vê, 1 = só vê, 2 = vê e mexe */
export type Nivel = 0 | 1 | 2;
export const NOME_NIVEL = ['Não vê', 'Só vê', 'Vê e mexe'] as const;

const PROCESSOS_BASE = [
  { id: 'calculadora', app: 'Compra', nome: 'Calculadora', faz: 'Salvar cálculos do valor máximo da @', niveis: [0, 1, 2] },
  { id: 'oportunidade', app: 'Compra', nome: 'Oportunidades', faz: 'Criar a oportunidade, itens, preços e decidir a compra', niveis: [1, 2] },
  { id: 'pesagem', app: 'Compra', nome: 'Mapa de pesagem', faz: 'Pesar, corrigir e excluir animais', niveis: [1, 2] },
  { id: 'negociacao', app: 'Compra', nome: 'Negociação', faz: 'Embarque, frete, carretas, aparte e finalizar a negociação', niveis: [1, 2] },
  { id: 'financeiro', app: 'Compra', nome: 'Dados bancários e pagamentos', faz: 'Datas de pagamento, comissão e observações', niveis: [0, 1, 2] },
  { id: 'gta', app: 'Compra', nome: 'GTAs', faz: 'Lançar, corrigir e excluir GTA', niveis: [1, 2] },
  { id: 'pedido', app: 'Compra', nome: 'Pedido SAP e fechamento', faz: 'Informar o nº do pedido e finalizar a compra', niveis: [1, 2] },
  { id: 'desembarque', app: 'Compra', nome: 'Desembarque', faz: 'Lançar vivos, mortos e faltantes', niveis: [1, 2] },
  { id: 'baias', app: 'Compra', nome: 'Baias e lotes de recepção', faz: 'Cadastrar e desativar baias', niveis: [1, 2] },
  { id: 'cadastros', app: 'Compra', nome: 'Cadastros do SAP', faz: 'Parceiros e condições de pagamento', niveis: [1, 2] },
  { id: 'lotes', app: 'Venda', nome: 'Lotes, engorda e avisos', faz: 'Lotes, embarques, preço de venda e avisos', niveis: [0, 1, 2] },
  { id: 'travas', app: 'Venda', nome: 'Compras a travar e travas', faz: 'Lançar, liquidar e rolar derivativos', niveis: [0, 1, 2] },
  { id: 'caixa', app: 'Venda', nome: 'Caixa e orçamento', faz: 'Recebimentos por mês e orçamento do rebanho', niveis: [0, 1] },
] as const;
export type Processo = (typeof PROCESSOS_BASE)[number]['id'];
export const PROCESSOS: readonly { id: Processo; app: 'Compra' | 'Venda'; nome: string; faz: string; niveis: readonly Nivel[] }[] = PROCESSOS_BASE;
export type Acessos = Partial<Record<Processo, Nivel>>;

/** na ordem de PROCESSOS: 10 da compra e 3 da venda */
const tabela = (s: string) => Object.fromEntries(PROCESSOS.map((p, i) => [p.id, Number(s.replace(' ', '')[i]) as Nivel])) as Record<Processo, Nivel>;
export const NIVEL_DO_CARGO: Record<Perfil, Record<Processo, Nivel>> = {
  originador: tabela('2212211112 000'),
  balanceiro: tabela('2121011111 000'),
  recepcao: tabela('2111011221 000'),
  financeiro: tabela('2111222122 221'),
  gestor_fazenda: tabela('1121021221 000'),
  administrativo_fazenda: tabela('1111021221 000'),
  gestor: tabela('2222222222 221'),
};

type Quem = Pick<Usuario, 'perfis' | 'acessos'>;
export const ehGestor = (u: Pick<Usuario, 'perfis'>) => u.perfis.includes('gestor');
const proprio = (u: Quem, p: Processo): Nivel => u.acessos?.[p] ?? (Math.max(0, ...u.perfis.map((c) => NIVEL_DO_CARGO[c]?.[p] ?? 0)) as Nivel);

/** Nível da pessoa no processo. O Gestor sempre vê e mexe em tudo. */
export function nivel(u: Quem, p: Processo): Nivel {
  if (ehGestor(u)) return 2;
  const n = proprio(u, p);
  // uma tela que usa os dados da outra leva junto o "só vê" dela
  if (p === 'financeiro' && proprio(u, 'cadastros') === 2) return Math.max(n, 1) as Nivel;
  if (p === 'travas' && proprio(u, 'caixa')) return Math.max(n, 1) as Nivel;
  if (p === 'lotes' && (proprio(u, 'caixa') || proprio(u, 'travas'))) return Math.max(n, 1) as Nivel;
  return n;
}
export const podeVer = (u: Quem, p: Processo) => nivel(u, p) > 0;
export const podeMexer = (u: Quem, p: Processo) => nivel(u, p) === 2;
export const veVenda = (u: Quem) => podeVer(u, 'lotes');
