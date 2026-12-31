import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { criarParceiro, importarBPs } from './cadastros';
import { aplicarMultbovinos, criarLote, gravarEmbarques, desfazerLiquidacao, escolherApartes, importarPlanilha, liquidarTrava, rolarTrava, salvarVenda, trocarFrigorifico } from './venda';
import type { Usuario } from '../dominio/compra/tipos';
import { contaLote, contratosAbertos, contratosDoLote, rotaEncerrar, type CompraDoApp, type Lote, type Trava } from '../dominio/venda/plataforma';

const u: Usuario = { id: 'u', nome: 'U', email: '', perfis: ['financeiro'], ativo: true };
const gestor: Usuario = { ...u, id: 'g', perfis: ['gestor'] };
let n = 0;
const novo = () => new BancoLocal('venda-' + n++);
const trava: Trava = { id: 't', data: '2026-12-08', mesVencimento: '2027-06', ferramenta: 'ndf', contraparte: 'X', contratos: 9, valorTravado: 402, lote: 'ROO-1', posicaoId: 'p', liquidacoes: [] };
const lote = (id: string, nome: string): Lote => ({ id, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 100, rc: 0.55 });
const nova = { mesVencimento: '2027-08', valorTravado: 405, ferramenta: 'ndf' as const, contraparte: 'Y' };

describe('gravação da venda', () => {
  it('escolha de apartes: não some linha com trava nem reconta cabeças', async () => {
    const db = novo();
    const animais = Array.from({ length: 90 }, (_, k) => ({ id: 'a' + k, idUsual: String(k), categoriaGTA: 'M13-24', pesoVivoKg: 280 + k }));
    const compra = { op: { id: 'z', fazendaId: 'Verde', precoB3: 400, criadoEm: '2026-12-01T12:00:00Z', itens: [{ id: '1', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 90, rc: 0.5, valorArrobaNegociado: 470 }] }, animais, gtas: [], desembarques: [], fornecedor: 'F' } as unknown as CompraDoApp;
    await escolherApartes(db, u, compra, 3);
    await escolherApartes(db, u, compra, 2);
    await escolherApartes(db, u, compra, 3);
    expect(await db.posicoes.count()).toBe(1);
    await salvarVenda(db, u, 'travas', { ...trava, posicaoId: 'op-z-Macho-NE-3' });
    await expect(escolherApartes(db, u, compra, 2)).rejects.toThrow('trava');
    await expect(escolherApartes(db, u, compra, 4)).rejects.toThrow('Gestor');
    await expect(escolherApartes(db, gestor, compra, 2, true)).rejects.toThrow('outro aparte');
    await escolherApartes(db, gestor, compra, 4, true);
  });
  it('trava dividida: rola só um lote, mantém a bonificação e dá para desfazer', async () => {
    const db = novo();
    await db.travas.add({ id: 'd', data: '2026-10-01', mesVencimento: '2026-12', ferramenta: 'ndf', contraparte: 'X', contratos: 16, valorTravado: 351, angus: 0.13, liquidacoes: [], lote: 'JTB-1 / JTB-2' });
    const rolar = { data: '2026-12-26', precoSaida: 340, contratos: 8, soLote: 'JTB-1', nova: { mesVencimento: '2027-02', ferramenta: 'ndf' as const, contraparte: 'X', valorTravado: 345, angus: 0.13 } };
    const id = await rolarTrava(db, u, 'd', rolar);
    expect(await db.travas.get(id)).toMatchObject({ lote: 'JTB-1', contratos: 8, angus: 0.13, rolagemDe: 'd' });
    expect((await db.travas.get('d'))!.lote).toBe('JTB-2');
    const travas = await db.travas.toArray();
    for (const n of ['JTB-1', 'JTB-2']) expect(contaLote(lote('x', n) as Lote, travas).contratosTravados).toBe(8);
    expect(contaLote(lote('x', 'JTB-1') as Lote, travas).preco).toBeCloseTo(345 * 1.13, 6);
    await db.travas.delete(id);
    await desfazerLiquidacao(db, u, 'd', (await db.travas.get('d'))!.liquidacoes[0].id);
    expect((await db.travas.get('d'))!).toMatchObject({ lote: 'JTB-1 / JTB-2', liquidacoes: [] });
  });
  it('lote criado do aparte fica ligado a ele', async () => {
    const db = novo();
    await db.travas.add({ id: 't', data: '2027-01-01', mesVencimento: '2027-07', ferramenta: 'ndf', contraparte: 'X', contratos: 2, valorTravado: 350, liquidacoes: [], posicaoId: 'op-z-Macho-NE' });
    await criarLote(db, u, { ...lote('a', 'ROO-1'), posicaoId: 'op-z-Macho-NE' });
    expect((await db.travas.get('t'))!.lote).toBe('ROO-1');
    expect(await db.posicoes.get('op-z-Macho-NE')).toMatchObject({ origem: 'compra', lote: 'ROO-1' });
    await criarLote(db, u, { ...lote('b', 'ROO-2'), posicaoId: 'op-z-Macho-NE' });
    expect((await db.posicoes.get('op-z-Macho-NE'))!.lote).toBe('ROO-1 / ROO-2');
  });
  it('o valor da trava vai para o lote criado, mesmo com outro nome, e não sai do lote que já é dono dela', async () => {
    const db = novo();
    await db.travas.bulkAdd([{ ...trava, id: 'x', lote: 'NOME VELHO', valorTravado: 395 }, { ...trava, id: 'y', posicaoId: 'outra', lote: undefined }]);
    await criarLote(db, u, { ...lote('a', 'ROO-9'), posicaoId: 'p' });
    expect((await db.travas.get('x'))!.lote).toBe('ROO-9');
    expect((await db.travas.get('y'))!.lote).toBeUndefined();
    expect(contaLote((await db.lotes.get('a'))!, await db.travas.toArray())).toMatchObject({ preco: 395, contratosTravados: 9 });
  });
  it('fornecedor novo: exige nº BP, não troca o de outro e respeita o cargo', async () => {
    const db = novo();
    expect(await criarParceiro(db, u, { numeroBP: ' 1113 ', nome: 'joão  da silva' })).toMatchObject({ numeroBP: '1113', nome: 'JOÃO DA SILVA', origem: 'pendente_sap', tipos: ['fornecedor'] });
    await expect(criarParceiro(db, u, { numeroBP: '1113', nome: 'OUTRO' })).rejects.toThrow('JOÃO');
    await expect(criarParceiro(db, u, { numeroBP: '', nome: 'OUTRO' })).rejects.toThrow('BP');
    await expect(criarParceiro(db, u, { numeroBP: '2', nome: 'OUTRO', cpfCnpj: '123' })).rejects.toThrow('CPF');
    await expect(criarParceiro(db, { ...u, perfis: ['balanceiro'] }, { numeroBP: '2', nome: 'OUTRO' })).rejects.toThrow('cargo');
    expect(await db.parceiros.count()).toBe(1);
  });
  it('frigorífico: cadastro com BP, mesmo BP do fornecedor e nome antigo trocado', async () => {
    const db = novo();
    await criarParceiro(db, u, { numeroBP: '10', nome: 'FRIGO A' });
    await expect(criarParceiro(db, u, { numeroBP: '10', nome: 'FRIGO B' }, 'frigorifico')).rejects.toThrow('FRIGO A');
    expect((await criarParceiro(db, u, { numeroBP: '10', nome: 'frigo a' }, 'frigorifico')).tipos).toEqual(['fornecedor', 'frigorifico']);
    await expect(criarParceiro(db, u, { numeroBP: '10', nome: 'FRIGO A' }, 'frigorifico')).rejects.toThrow('lista');
    await importarBPs(db, [{ numeroBP: '10', nome: 'FRIGO A SA', tipos: ['fornecedor'], origem: 'sap', atualizadoEm: '' }]);
    expect(await db.parceiros.get('10')).toMatchObject({ nome: 'FRIGO A SA', tipos: ['fornecedor', 'frigorifico'] });
    await db.lotes.bulkAdd([{ ...lote('a', 'L1'), frigorifico: 'Velho' }, { ...lote('b', 'L2'), frigorifico: 'Velho' }, { ...lote('c', 'L3'), frigorifico: 'Outro' }]);
    expect(await trocarFrigorifico(db, u, 'Velho', { numeroBP: '10', nome: 'FRIGO A SA' }, 'a')).toBe(1);
    expect((await db.lotes.toArray()).map((l) => l.frigorificoBP)).toEqual([undefined, '10', undefined]);
  });
  it('trava dividida: liquidar a parte de um lote não tira da parte do outro', async () => {
    const db = novo();
    await db.travas.add({ ...trava, contratos: 16, lote: 'A / B' });
    await liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 8, preco: 400, tipo: 'liquidacao', lote: 'A' });
    const t = (await db.travas.get('t'))!;
    expect([contratosDoLote(t, 'A'), contratosDoLote(t, 'B')]).toEqual([0, 8]);
    expect(rotaEncerrar(t, [lote('b', 'B')])).toBe('/lotes/b?trava=t');
    expect(rotaEncerrar(t, [])).toBe('/travas/t');
  });
  it('data negociada com o frigorífico vale no lugar da projetada, e a projetada continua à vista', () => {
    const l: Lote = { ...lote('a', 'ROO-1'), engordaData: undefined, engordaPesoKg: undefined, recria: { data: '2027-01-05', pesoKg: 283.7, gmd: 0.971, dias: 161 }, dataSisbov: '2027-06-20' };
    expect(contaLote(l)).toMatchObject({ dataEmbarque: '2027-09-23', embarqueProjetado: '2027-09-23', engordaProjetada: { data: '2027-06-15' } });
    const c = contaLote({ ...l, embarqueNegociado: '2027-09-10' }, [trava]);
    expect(c).toMatchObject({ dataEmbarque: '2027-09-10', embarqueProjetado: '2027-09-23', precoDerivativo: 402, preco: 402 });
    expect(c.noventena!.atende).toBe(false);
    expect(contaLote({ ...l, embarqueNegociado: '2027-09-10', embarcadoEm: '2027-09-12', precoVenda: 410 }, [trava])).toMatchObject({ dataEmbarque: '2027-09-12', preco: 410, precoDerivativo: 402 });
    expect(contaLote({ ...l, engordaData: '2027-06-20', engordaPesoKg: 430 }).engordaProjetada!.pesoKg).toBeCloseTo(440.03, 2);
  });
  it('não liquida mais do que está aberto', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    await liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 5, preco: 400, tipo: 'liquidacao' });
    await expect(liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 5, preco: 400, tipo: 'liquidacao' })).rejects.toThrow();
    await expect(liquidarTrava(db, u, 't', { data: '2027-06-01', contratos: 1, tipo: 'liquidacao' })).rejects.toThrow();
    expect(contratosAbertos((await db.travas.get('t'))!)).toBe(4);
  });
  it('rola parte da trava, mantém os vínculos e protege o desfazer', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    const id = await rolarTrava(db, u, 't', { data: '2027-06-01', contratos: 4, precoSaida: 400, nova });
    expect(await db.travas.get(id)).toMatchObject({ rolagemDe: 't', contratos: 4, lote: 'ROO-1', posicaoId: 'p', mesVencimento: '2027-08' });
    const antiga = (await db.travas.get('t'))!;
    expect(contratosAbertos(antiga)).toBe(5);
    await expect(desfazerLiquidacao(db, u, 't', antiga.liquidacoes[0].id)).rejects.toThrow();
  });
  it('depois da rolagem, o lote conta só os contratos da última trava', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', { ...trava, contratos: 28, lote: 'ROO-1 / ROO-2 / ROO-3', porLote: { 'ROO-1': 10, 'ROO-2': 9, 'ROO-3': 9 } });
    const travados = async (nome: string) => contaLote({ id: nome, nome, fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 159, engordaData: '2027-01-01', engordaPesoKg: 400, engordaGmd: 1, engordaDias: 90, rc: 0.55 } as Lote, await db.travas.toArray()).contratosTravados;
    const id = await rolarTrava(db, u, 't', { data: '2027-06-01', contratos: 10, precoSaida: 400, soLote: 'ROO-1', nova });
    expect([await travados('ROO-1'), await travados('ROO-2'), await travados('ROO-3')]).toEqual([10, 9, 9]);
    // a segunda rolagem do mesmo lote também não soma com a primeira
    await rolarTrava(db, u, id, { data: '2027-07-01', contratos: 10, precoSaida: 400, nova: { ...nova, mesVencimento: '2027-09' } });
    expect(await travados('ROO-1')).toBe(10);
  });
  it('rolagem inválida não deixa nada pela metade', async () => {
    const db = novo();
    await salvarVenda(db, u, 'travas', trava);
    await expect(rolarTrava(db, u, 't', { data: '2027-06-01', contratos: 4, precoSaida: 400, nova: { ...nova, mesVencimento: '2027-05' } })).rejects.toThrow();
    expect(contratosAbertos((await db.travas.get('t'))!)).toBe(9);
    expect(await db.travas.count()).toBe(1);
  });
  it('importar de novo não duplica nem apaga o que foi alterado aqui', async () => {
    const db = novo();
    const imp = { posicoes: [], travas: [trava], lotes: [lote('a', 'ROO-1'), lote('b', 'ROO-2')], ignoradas: [] };
    expect(await importarPlanilha(db, u, imp)).toEqual({ novos: 3, atualizados: 0, mantidos: 0 });
    await salvarVenda(db, u, 'lotes', { ...lote('a', 'ROO-1'), frigorifico: 'F' });
    expect(await importarPlanilha(db, u, imp)).toEqual({ novos: 0, atualizados: 2, mantidos: 1 });
    expect((await db.lotes.get('a'))?.frigorifico).toBe('F');
  });
  it('compra de gado não se lança aqui; só se divide uma que já existe', async () => {
    const db = novo();
    const compra = { id: 'pl-pos-1', origem: 'planilha' as const, fazenda: 'Verde', dataLancada: '2026-12-08', sexo: 'Macho', raca: 'Nelore', cabecas: 100, arrobasAbate: 20, dias: 200, percentual: 0.8 };
    const parte = { ...compra, id: 'x', origem: 'manual' as const, cabecas: 40, separadaDe: 'pl-pos-1' };
    await expect(salvarVenda(db, u, 'posicoes', { ...parte, separadaDe: undefined })).rejects.toThrow('aplicativo de compra');
    await expect(salvarVenda(db, u, 'posicoes', parte)).rejects.toThrow('aplicativo de compra');
    await importarPlanilha(db, u, { posicoes: [compra], travas: [], lotes: [] });
    await salvarVenda(db, u, 'posicoes', { ...compra, cabecas: 60 });
    await salvarVenda(db, u, 'posicoes', parte);
    expect((await db.posicoes.toArray()).map((p) => p.cabecas).sort()).toEqual([40, 60]);
  });
  it('embarque repetido não grava de novo; o que mudou vai para a nuvem', async () => {
    const db = novo();
    const e = { id: '2026-12-10-ROO-1', lote: 'ROO-1', data: '2026-12-10', sexo: 'Macho', raca: 'NELORE', cabecas: 100, pesoKg: 560, dias: undefined };
    expect(await gravarEmbarques(db, u, [e])).toBe(1);
    expect(await gravarEmbarques(db, u, [{ ...e }])).toBe(0);
    expect(await gravarEmbarques(db, u, [{ ...e, cabecas: 120 }])).toBe(1);
    expect(await db.embarques.get(e.id)).toMatchObject({ cabecas: 120, sincronizado: 0 });
    // o relatório sem valores não apaga o acerto; a venda desfeita no Multbovinos some daqui
    const acerto = { animais: 120, liquido: 10, bruto: 10, desconto: 0, bonificacao: 0, arrobas: 1, carcacaKg: 15, pesoVivoKg: 30 };
    const outro = { ...e, id: '2026-12-15-ROO-2', lote: 'ROO-2', data: '2026-12-15' };
    expect(await gravarEmbarques(db, u, [{ ...e, cabecas: 120, acerto }, outro])).toBe(2);
    expect(await gravarEmbarques(db, u, [{ ...e, cabecas: 120 }])).toBe(1);
    expect((await db.embarques.get(e.id))!.acerto).toEqual(acerto);
    expect((await db.embarques.get(outro.id))!.cabecas).toBe(0);
  });
  it('embarque e acerto não ficam gravados no lote', async () => {
    const db = novo();
    await salvarVenda(db, u, 'lotes', { ...lote('a', 'ROO-1'), embarcadoEm: '2027-04-07', acerto: 5 });
    expect(await db.lotes.get('a')).not.toHaveProperty('embarcadoEm');
    expect(await db.lotes.get('a')).not.toHaveProperty('acerto');
  });
  it('Multbovinos atualiza o lote ativo e devolve o que falta cadastrar', async () => {
    const db = novo();
    await salvarVenda(db, u, 'lotes', lote('a', 'ROO-1*'));
    const m = (nome: string) => ({ nome, sexo: 'Macho', raca: 'Nelore', retrato: { em: '2027-03-01', cabecas: 98, dataSisbov: '2027-01-05', semSisbov: 0, fornecedores: [] } });
    const r = await aplicarMultbovinos(db, u, [m('ROO-1'), m('ROO-9')]);
    expect(r.atualizados).toEqual(['ROO-1*']);
    expect(r.novos.map((x) => x.nome)).toEqual(['ROO-9']);
    expect((await db.lotesMultbovinos.toArray()).map((x) => x.nome)).toEqual(['ROO-1', 'ROO-9']);
    expect(await db.lotes.get('a')).toMatchObject({ dataSisbov: '2027-01-05', cabecas: 100, multbovinos: { cabecas: 98 } });
  });
});
