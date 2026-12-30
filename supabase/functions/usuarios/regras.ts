/**
 * Administração de usuários: gestor e administrador criam pessoas, mudam o
 * cargo, bloqueiam e definem senha. Só um administrador mexe em administrador
 * ou dá esse acesso (senão um gestor poderia tomar a conta dele). Sem dependência do Supabase, para poder testar.
 */
export const PERFIS = ['originador', 'balanceiro', 'recepcao', 'gestor', 'financeiro', 'gestor_fazenda', 'administrativo_fazenda'];
/** abas com acesso ajustável por pessoa (as mesmas de app/src/dominio/acessos.ts) */
export const PROCESSOS = ['calculadora', 'oportunidade', 'pesagem', 'negociacao', 'financeiro', 'gta', 'pedido', 'desembarque', 'baias', 'cadastros', 'lotes', 'travas', 'caixa'];

export interface Pedido {
  acao: 'criar' | 'alterar' | 'redefinir_senha';
  id?: string;
  nome?: string;
  email?: string;
  perfis?: string[];
  /** 0 = não vê, 1 = só vê, 2 = vê e mexe */
  acessos?: Record<string, number>;
  administrador?: boolean;
  ativo?: boolean;
  /** senha escolhida por quem administra; vazia = o servidor sorteia uma */
  senha?: string;
  /** false = a pessoa pode continuar com a senha escolhida */
  exigirTroca?: boolean;
}

export interface Ficha {
  nome: string;
  email: string;
  perfis: string[];
  acessos: Record<string, number>;
  administrador: boolean;
  ativo: boolean;
  trocar_senha: boolean;
  alterado_por: string;
}

/** O que a função precisa do Supabase (com a chave de serviço). */
export interface Servico {
  /** a ficha é de um administrador? null = não existe */
  ehAdministrador(id: string): Promise<boolean | null>;
  criarLogin(email: string, senha: string): Promise<string>;
  apagarLogin(id: string): Promise<void>;
  mudarSenha(id: string, senha: string): Promise<void>;
  /** bloqueia/libera o login (derruba a renovação da sessão) */
  bloquear(id: string, bloqueado: boolean): Promise<void>;
  inserirFicha(id: string, f: Ficha): Promise<void>;
  alterarFicha(id: string, f: Partial<Ficha>): Promise<void>;
}

export class ErroPedido extends Error {
  status: number;
  constructor(mensagem: string, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

/** Senha provisória sem letras que se confundem (0/O, 1/l/I). */
export function senhaProvisoria(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  const todos = letras + '23456789';
  const sorteia = (s: string) => {
    const b = new Uint32Array(1);
    const limite = Math.floor(2 ** 32 / s.length) * s.length;
    do crypto.getRandomValues(b); while (b[0] >= limite);
    return s[b[0] % s.length];
  };
  return sorteia(letras) + Array.from({ length: 10 }, () => sorteia(todos)).join('') + sorteia('23456789');
}

function limpar(p: Pedido) {
  const nome = p.nome?.trim() ?? '';
  const email = p.email?.trim().toLowerCase() ?? '';
  const perfis = [...new Set(p.perfis ?? [])];
  if (!nome) throw new ErroPedido('Informe o nome.');
  if (!perfis.length) throw new ErroPedido('Escolha pelo menos um perfil.');
  if (perfis.some((x) => !PERFIS.includes(x))) throw new ErroPedido('Perfil desconhecido.');
  const acessos = p.acessos ?? {};
  if (typeof acessos !== 'object' || Array.isArray(acessos) || Object.entries(acessos).some(([k, n]) => !PROCESSOS.includes(k) || ![0, 1, 2].includes(n))) throw new ErroPedido('Acesso desconhecido.');
  return { nome, email, perfis, acessos };
}

/** Senha digitada: mesma regra do aplicativo. */
function senhaEscolhida(p: Pedido): { senha: string; sorteada: boolean; trocar: boolean } {
  if (!p.senha) return { senha: senhaProvisoria(), sorteada: true, trocar: true };
  if (p.senha.length < 10 || p.senha.length > 72) throw new ErroPedido('A senha precisa ter de 10 a 72 caracteres.');
  if (!/[a-z]/i.test(p.senha) || !/\d/.test(p.senha)) throw new ErroPedido('A senha precisa ter letras e números.');
  return { senha: p.senha, sorteada: false, trocar: p.exigirTroca !== false };
}

export async function atender(p: Pedido, quem: { id: string; administrador: boolean; ativo: boolean; perfis: string[] } | null, s: Servico): Promise<{ id: string; senha?: string }> {
  if (!quem?.ativo || !(quem.administrador || quem.perfis.includes('gestor'))) throw new ErroPedido('Só o gestor e o administrador criam e alteram usuários.', 403);
  if (p.administrador === true && !quem.administrador) throw new ErroPedido('Só um administrador dá acesso de administrador.', 403);

  if (p.acao === 'criar') {
    const d = limpar(p);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new ErroPedido('E-mail inválido.');
    const { senha, sorteada, trocar } = senhaEscolhida(p);
    const id = await s.criarLogin(d.email, senha);
    try {
      await s.inserirFicha(id, { ...d, administrador: p.administrador === true, ativo: true, trocar_senha: trocar, alterado_por: quem.id });
    } catch (e) {
      await s.apagarLogin(id); // não deixa login sem ficha
      throw e;
    }
    return sorteada ? { id, senha } : { id };
  }

  if (!p.id) throw new ErroPedido('Informe o usuário.');
  const alvoAdm = await s.ehAdministrador(p.id);
  if (alvoAdm === null) throw new ErroPedido('Usuário não encontrado.', 404);
  if (alvoAdm && !quem.administrador) throw new ErroPedido('Só um administrador altera outro administrador.', 403);
  if (p.acao === 'alterar') {
    const { nome, perfis, acessos } = limpar(p);
    const ativo = p.ativo !== false;
    const administrador = p.administrador === true;
    if (p.id === quem.id && (!ativo || administrador !== quem.administrador)) throw new ErroPedido('Você não pode bloquear nem tirar o seu próprio acesso de administrador.');
    if (p.id === quem.id && !administrador && !perfis.includes('gestor')) throw new ErroPedido('Você não pode tirar o seu próprio cargo de gestor.');
    await s.alterarFicha(p.id, { nome, perfis, acessos, administrador, ativo, alterado_por: quem.id });
    await s.bloquear(p.id, !ativo);
    return { id: p.id };
  }
  if (p.acao === 'redefinir_senha') {
    const { senha, sorteada, trocar } = senhaEscolhida(p);
    // primeiro a ficha, depois vale a senha nova
    await s.alterarFicha(p.id, { trocar_senha: trocar, alterado_por: quem.id });
    await s.mudarSenha(p.id, senha);
    return sorteada ? { id: p.id, senha } : { id: p.id };
  }
  throw new ErroPedido('Ação desconhecida.');
}
