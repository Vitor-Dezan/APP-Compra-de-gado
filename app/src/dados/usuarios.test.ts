import { describe, expect, it } from 'vitest';
import { atender, senhaProvisoria, type Ficha, type Pedido, type Servico } from '../../../supabase/functions/usuarios/regras';
import { erroSenha } from './sessao';

function servico(falhaFicha = false) {
  const log: string[] = [];
  const s: Servico = {
    criarLogin: async (e) => { log.push('login ' + e); return 'novo'; },
    apagarLogin: async (i) => { log.push('apaga ' + i); },
    mudarSenha: async (i) => { log.push('senha ' + i); },
    bloquear: async (i, b) => { log.push(`bloqueio ${i} ${b}`); },
    inserirFicha: async (i, f: Ficha) => { if (falhaFicha) throw new Error('banco'); log.push(`ficha ${i} ${f.perfis} adm=${f.administrador} troca=${f.trocar_senha} por=${f.alterado_por}`); },
    alterarFicha: async (i, f) => { log.push(`altera ${i} ${JSON.stringify(f)}`); },
  };
  return { s, log };
}
const adm = { id: 'adm', administrador: true, ativo: true };
const criar: Pedido = { acao: 'criar', nome: ' Ana ', email: ' ANA@x.com ', perfis: ['balanceiro'] };

describe('administração de usuários', () => {
  it('só administrador ativo passa, em qualquer ação', async () => {
    const { s, log } = servico();
    for (const quem of [null, { ...adm, administrador: false }, { ...adm, ativo: false }])
      for (const acao of ['criar', 'alterar', 'redefinir_senha'] as const)
        await expect(atender({ ...criar, acao, id: 'x' }, quem, s)).rejects.toMatchObject({ status: 403 });
    expect(log).toEqual([]);
  });
  it('cria com senha provisória e troca obrigatória; desfaz se a ficha falhar', async () => {
    const a = servico();
    const r = await atender(criar, adm, a.s);
    expect(erroSenha(r.senha!, r.senha!)).toBeNull();
    expect(a.log).toEqual(['login ana@x.com', 'ficha novo balanceiro adm=false troca=true por=adm']);
    const b = servico(true);
    await expect(atender(criar, adm, b.s)).rejects.toThrow('banco');
    expect(b.log.at(-1)).toBe('apaga novo');
  });
  it('valida os dados e não deixa o administrador se bloquear', async () => {
    const { s, log } = servico();
    await expect(atender({ ...criar, email: 'ana' }, adm, s)).rejects.toThrow('E-mail');
    await expect(atender({ ...criar, perfis: [] }, adm, s)).rejects.toThrow('perfil');
    await expect(atender({ ...criar, perfis: ['dono'] }, adm, s)).rejects.toThrow('desconhecido');
    await expect(atender({ ...criar, acao: 'alterar', id: 'adm', administrador: true, ativo: false }, adm, s)).rejects.toThrow('próprio');
    expect(log).toEqual([]);
    await atender({ ...criar, acao: 'alterar', id: 'u', ativo: false }, adm, s);
    expect(log.at(-1)).toBe('bloqueio u true');
  });
  it('senhas provisórias não se repetem', () => {
    expect(new Set(Array.from({ length: 500 }, senhaProvisoria)).size).toBe(500);
  });
});
