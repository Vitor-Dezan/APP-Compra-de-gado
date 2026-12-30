import { describe, expect, it } from 'vitest';
import { atender, senhaProvisoria, type Ficha, type Pedido, type Servico } from '../../../supabase/functions/usuarios/regras';
import { erroSenha } from './sessao';

function servico(falhaFicha = false) {
  const log: string[] = [];
  const s: Servico = {
    ehAdministrador: async (i) => (i === 'nada' ? null : i.startsWith('adm')),
    criarLogin: async (e) => { log.push('login ' + e); return 'novo'; },
    apagarLogin: async (i) => { log.push('apaga ' + i); },
    mudarSenha: async (i) => { log.push('senha ' + i); },
    bloquear: async (i, b) => { log.push(`bloqueio ${i} ${b}`); },
    inserirFicha: async (i, f: Ficha) => { if (falhaFicha) throw new Error('banco'); log.push(`ficha ${i} ${f.perfis} adm=${f.administrador} troca=${f.trocar_senha} por=${f.alterado_por}`); },
    alterarFicha: async (i, f) => { log.push(`altera ${i} ${JSON.stringify(f)}`); },
  };
  return { s, log };
}
const adm = { id: 'adm', administrador: true, ativo: true, perfis: ['gestor'] };
const gestor = { id: 'g', administrador: false, ativo: true, perfis: ['gestor'] };
const criar: Pedido = { acao: 'criar', nome: ' Ana ', email: ' ANA@x.com ', perfis: ['balanceiro'] };

describe('administração de usuários', () => {
  it('só gestor ou administrador ativo passa, em qualquer ação', async () => {
    const { s, log } = servico();
    for (const quem of [null, { ...adm, administrador: false, perfis: ['financeiro', 'originador'] }, { ...gestor, ativo: false }, { ...adm, ativo: false }])
      for (const acao of ['criar', 'alterar', 'redefinir_senha'] as const)
        await expect(atender({ ...criar, acao, id: 'x' }, quem, s)).rejects.toMatchObject({ status: 403 });
    expect(log).toEqual([]);
  });
  it('cria com senha provisória e troca obrigatória; desfaz se a ficha falhar', async () => {
    const a = servico();
    const r = await atender(criar, adm, a.s);
    expect(erroSenha(r.senha!, r.senha!)).toBeNull();
    expect(erroSenha('fazenda12345 ', 'fazenda12345 ')).toContain('espaço');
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
  it('guarda o acesso por aba e recusa aba ou nível que não existe', async () => {
    const { s, log } = servico();
    await atender({ ...criar, acao: 'alterar', id: 'u', perfis: ['gestor_fazenda'], acessos: { gta: 1 } }, gestor, s);
    expect(log.find((x) => x.startsWith('altera u'))).toContain('"acessos":{"gta":1}');
    await expect(atender({ ...criar, acessos: { cofre: 2 } }, gestor, s)).rejects.toThrow('Acesso');
    await expect(atender({ ...criar, acessos: { gta: 3 } }, gestor, s)).rejects.toThrow('Acesso');
  });
  it('gestor cria, muda cargo e senha, mas não mexe em administrador nem vira um', async () => {
    const { s, log } = servico();
    await atender(criar, gestor, s);
    await atender({ ...criar, acao: 'alterar', id: 'u', perfis: ['gestor'] }, gestor, s);
    await atender({ acao: 'redefinir_senha', id: 'u' }, gestor, s);
    expect(log.at(-1)).toBe('senha u');
    const antes = log.length;
    const proibido: Pedido[] = [
      { ...criar, administrador: true }, { ...criar, acao: 'alterar', id: 'u', administrador: true }, { ...criar, acao: 'alterar', id: 'g', administrador: true },
      { ...criar, acao: 'alterar', id: 'adm' }, { acao: 'redefinir_senha', id: 'adm' }, { acao: 'redefinir_senha', id: 'adm2', senha: 'umaSenha12345' },
    ];
    for (const p of proibido) await expect(atender(p, gestor, s)).rejects.toMatchObject({ status: 403 });
    await expect(atender({ ...criar, acao: 'alterar', id: 'g' }, gestor, s)).rejects.toThrow('gestor');
    await expect(atender({ acao: 'redefinir_senha', id: 'nada' }, gestor, s)).rejects.toMatchObject({ status: 404 });
    expect(log).toHaveLength(antes);
  });
  it('senha escolhida: confere a regra, não volta na resposta e a troca é opcional', async () => {
    const { s, log } = servico();
    for (const senha of ['curta1', 'semnumeros', '1234567890', 'a1'.repeat(40)]) await expect(atender({ ...criar, senha }, adm, s)).rejects.toThrow('senha');
    expect(log).toEqual([]);
    expect(await atender({ ...criar, senha: 'fazenda12345' }, adm, s)).toEqual({ id: 'novo' });
    expect(log.at(-1)).toContain('troca=true');
    expect(await atender({ acao: 'redefinir_senha', id: 'u', senha: 'fazenda12345', exigirTroca: false }, adm, s)).toEqual({ id: 'u' });
    expect(log.at(-2)).toContain('"trocar_senha":false');
  });
  it('senhas provisórias não se repetem', () => {
    expect(new Set(Array.from({ length: 500 }, senhaProvisoria)).size).toBe(500);
  });
});
