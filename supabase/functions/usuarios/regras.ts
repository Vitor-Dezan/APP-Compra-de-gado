/**
 * Administração de usuários: só o administrador cria, altera, bloqueia e
 * redefine senha. Sem dependência do Supabase, para poder testar.
 */
export const PERFIS = ['originador', 'balanceiro', 'recepcao', 'gestor', 'financeiro'];

export interface Pedido {
  acao: 'criar' | 'alterar' | 'redefinir_senha';
  id?: string;
  nome?: string;
  email?: string;
  perfis?: string[];
  administrador?: boolean;
  ativo?: boolean;
}

export interface Ficha {
  nome: string;
  email: string;
  perfis: string[];
  administrador: boolean;
  ativo: boolean;
  trocar_senha: boolean;
  alterado_por: string;
}

/** O que a função precisa do Supabase (com a chave de serviço). */
export interface Servico {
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
  return { nome, email, perfis };
}

export async function atender(p: Pedido, quem: { id: string; administrador: boolean; ativo: boolean } | null, s: Servico): Promise<{ id: string; senha?: string }> {
  if (!quem?.ativo || !quem.administrador) throw new ErroPedido('Só o administrador cria e altera usuários.', 403);

  if (p.acao === 'criar') {
    const d = limpar(p);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new ErroPedido('E-mail inválido.');
    const senha = senhaProvisoria();
    const id = await s.criarLogin(d.email, senha);
    try {
      await s.inserirFicha(id, { ...d, administrador: p.administrador === true, ativo: true, trocar_senha: true, alterado_por: quem.id });
    } catch (e) {
      await s.apagarLogin(id); // não deixa login sem ficha
      throw e;
    }
    return { id, senha };
  }

  if (!p.id) throw new ErroPedido('Informe o usuário.');
  if (p.acao === 'alterar') {
    const { nome, perfis } = limpar(p);
    const ativo = p.ativo !== false;
    const administrador = p.administrador === true;
    if (p.id === quem.id && (!ativo || !administrador)) throw new ErroPedido('Você não pode bloquear nem tirar o seu próprio acesso de administrador.');
    await s.alterarFicha(p.id, { nome, perfis, administrador, ativo, alterado_por: quem.id });
    await s.bloquear(p.id, !ativo);
    return { id: p.id };
  }
  if (p.acao === 'redefinir_senha') {
    const senha = senhaProvisoria();
    // primeiro obriga a troca, depois vale a senha nova
    await s.alterarFicha(p.id, { trocar_senha: true, alterado_por: quem.id });
    await s.mudarSenha(p.id, senha);
    return { id: p.id, senha };
  }
  throw new ErroPedido('Ação desconhecida.');
}
