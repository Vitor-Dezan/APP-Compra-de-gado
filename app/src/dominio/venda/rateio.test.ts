import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from '../../dados/banco-local';
import { desfazerLiquidacao, liquidarTrava, rolarTrava } from '../../dados/venda';
import type { Usuario } from '../compra/tipos';
import { contaLote, contratosDoLote, textoLotes, type Lote, type Trava } from './plataforma';
import { comLotes, dividirPorIgual, excessoDoLote, linhasDaTrava } from './rateio';

const u = { id: 'u', nome: 'U', perfis: ['financeiro'] } as unknown as Usuario;
const trava: Trava = { id: 't', data: '2026-12-28', mesVencimento: '2027-06', ferramenta: 'ndf', contraparte: 'Banco', contratos: 10, valorTravado: 400, liquidacoes: [] };
const dividida = comLotes(trava, [{ lote: 'roo-1', contratos: 6 }, { lote: 'ROO-2', contratos: 4 }]).trava;
const lote = (nome: string): Lote => ({ id: nome, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1.5, engordaDias: 120, rc: 0.55 });
const abertos = (t: Trava) => [contratosDoLote(t, 'ROO-1'), contratosDoLote(t, 'ROO-2')];
let k = 0;
const comTrava = async (t: Trava) => { const db = new BancoLocal(`rateio-${k++}`); await db.travas.add(t); return db; };
const nova = { mesVencimento: '2027-08', valorTravado: 410, ferramenta: 'ndf' as const, contraparte: 'Banco' };

describe('contratos por lote', () => {
  it('confere as linhas antes de gravar', () => {
    const erros = (l: Parameters<typeof comLotes>[1]) => comLotes(trava, l).erros;
    expect(erros([{ lote: 'A', contratos: 6 }, { lote: 'B', contratos: 4 }])).toEqual([]);
    expect(erros([{ lote: 'A', contratos: 6 }, { lote: 'B', contratos: 3 }])).toEqual(['Os lotes somam 9 contratos e a trava tem 10.']);
    expect(erros([{ lote: 'A', contratos: 10 }, { lote: 'B' }])[0]).toContain('quantos contratos');
    expect(erros([{ lote: 'A', contratos: 5 }, { lote: 'a', contratos: 5 }])[0]).toContain('repetido');
    expect(erros([{ lote: 'A / B' }])[0]).toContain('um lote');
    expect(erros([{ lote: '' }])).toEqual([]);
    expect(comLotes(trava, [{ lote: 'A' }])).toMatchObject({ erros: [], trava: { lote: 'A', porLote: undefined } });
    expect(erros([{ lote: 'A', contratos: 7 }])[0]).toContain('somam 7');
  });
  it('grava e volta para a tela igual', () => {
    expect(dividida).toMatchObject({ lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 6, 'ROO-2': 4 } });
    expect(linhasDaTrava(dividida)).toEqual([{ lote: 'ROO-1', contratos: 6 }, { lote: 'ROO-2', contratos: 4 }]);
    expect(textoLotes(dividida)).toBe('ROO-1 (6) / ROO-2 (4)');
    expect(dividirPorIgual([{ lote: 'A' }, { lote: 'B' }, { lote: 'C' }], 10).map((l) => l.contratos)).toEqual([4, 3, 3]);
  });
  it('cada lote conta só os seus contratos, e o preço médio pesa por eles', () => {
    const outra: Trava = { ...trava, id: 'o', contratos: 4, valorTravado: 300, lote: 'ROO-2' };
    expect(contaLote(lote('ROO-1'), [dividida, outra])).toMatchObject({ contratosTravados: 6, precoTravado: 400 });
    expect(contaLote(lote('ROO-2'), [dividida, outra])).toMatchObject({ contratosTravados: 8, precoTravado: 350 });
    // trava antiga, sem a divisão, continua por igual
    expect(contaLote(lote('ROO-1'), [{ ...dividida, porLote: undefined }]).contratosTravados).toBe(5);
  });
  it('acumulador divide o que fixou até hoje, e a divisão acompanha os próximos pregões', () => {
    const a: Trava = { ...trava, ferramenta: 'acumulador', contratos: 9, acumulado: 4730 / 330, acumulando: true, lote: 'ROO-1' };
    expect(comLotes(a, [{ lote: 'ROO-1', contratos: 5 }, { lote: 'ROO-2', contratos: 4 }]).erros).toEqual(['Os lotes somam 9 contratos e a trava tem 14,3 fixados até hoje.']);
    const r = comLotes(a, [{ lote: 'ROO-1', contratos: 9 }, { lote: 'ROO-2', contratos: 5.3 }]);
    expect(r.erros).toEqual([]);
    expect(linhasDaTrava(r.trava).map((l) => l.contratos)).toEqual([9, 5.3]);
    expect(textoLotes(r.trava)).toBe('ROO-1 (9) / ROO-2 (5,3)');
    // nada se perde no arredondamento
    expect(abertos(r.trava)[0] + abertos(r.trava)[1]).toBeCloseTo(4730 / 330, 6);
    // fixou mais: os dois sobem na mesma proporção, e a soma continua fechando na tela
    const depois = { ...r.trava, acumulado: 16.6 };
    expect(linhasDaTrava(depois).map((l) => l.contratos)).toEqual([10.4, 6.2]);
    expect(comLotes(depois, linhasDaTrava(depois)).erros).toEqual([]);
    expect(dividirPorIgual([{ lote: 'A' }, { lote: 'B' }], 14.3, 1).map((l) => l.contratos)).toEqual([7.2, 7.1]);
    // o que passa do que o lote vende pode ir para outro
    const l = lote('ROO-1'), precisa = Math.round(contaLote(l).contratos * 10) / 10;
    const x = excessoDoLote(a, [l], [])!;
    expect(x.precisa).toBe(precisa);
    expect(x.precisa + x.sobra).toBeCloseTo(14.3, 6);
    expect(excessoDoLote({ ...a, acumulado: 1 }, [l], [])).toBeUndefined();
    expect(excessoDoLote({ ...a, acumulado: undefined }, [l], [])).toBeUndefined();
  });
  it('liquidar um lote não mexe no outro nem passa da parte dele', async () => {
    const db = await comTrava(dividida);
    const l = { data: '2027-06-01', preco: 390, tipo: 'liquidacao' as const, lote: 'ROO-2' };
    await expect(liquidarTrava(db, u, 't', { ...l, contratos: 5 })).rejects.toThrow('só 4');
    await liquidarTrava(db, u, 't', { ...l, contratos: 3 });
    expect(abertos((await db.travas.get('t'))!)).toEqual([6, 1]);
  });
  it('rolar um lote em duas vezes e desfazer devolve a divisão', async () => {
    const db = await comTrava(dividida);
    const p = { data: '2027-06-01', precoSaida: 390, soLote: 'ROO-1', nova };
    const a = await rolarTrava(db, u, 't', { ...p, contratos: 2 });
    expect(abertos((await db.travas.get('t'))!)).toEqual([4, 4]);
    const b = await rolarTrava(db, u, 't', { ...p, contratos: 4 });
    let t = (await db.travas.get('t'))!;
    expect(t.lote).toBe('ROO-2');
    expect(contratosDoLote(t, 'ROO-2')).toBe(4);
    expect(contaLote(lote('ROO-2'), [t]).contratosTravados).toBe(4);
    // salvar a trava no meio não perde a parte de quem saiu
    t = comLotes(t, linhasDaTrava(t)).trava;
    expect(comLotes(t, [{ lote: 'ROO-2', contratos: 3 }, { lote: 'ROO-3', contratos: 1 }]).erros).toEqual([]);
    await db.travas.put(t);
    await db.travas.bulkDelete([a, b]);
    for (const x of t.liquidacoes) await desfazerLiquidacao(db, u, 't', x.id);
    t = (await db.travas.get('t'))!;
    expect([...abertos(t), textoLotes(t)]).toEqual([6, 4, 'ROO-1 (6) / ROO-2 (4)']);
  });
  it('rolar a trava toda leva a divisão para a nova', async () => {
    const db = await comTrava(dividida);
    const n = (await db.travas.get(await rolarTrava(db, u, 't', { data: '2027-06-01', precoSaida: 390, contratos: 5, nova })))!;
    expect(n.porLote).toEqual({ 'ROO-1': 3, 'ROO-2': 2 });
    expect(abertos((await db.travas.get('t'))!)).toEqual([3, 2]);
  });
});
