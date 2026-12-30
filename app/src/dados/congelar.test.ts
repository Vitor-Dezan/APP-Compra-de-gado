import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { abrirNegociacao, aprovarNegociacao, reabrirNegociacao, salvarNegociacao } from './negociacoes';
import { criarOportunidade, salvarOportunidade } from './oportunidades';
import { concluirPesagem, corrigirAnimal, registrarAnimais } from './pesagem';
import { aplicarMultbovinos, criarLote, excluirVenda, liquidarTrava, salvarVenda, trocarFrigorifico } from './venda';
import { congeladosLote, congeladosPosicao, congeladosTrava } from '../dominio/venda/congelar';
import { planoDaCalculadora } from '../dominio/venda/lote-calculado';
import type { Oportunidade, Usuario } from '../dominio/compra/tipos';
import type { Lote, Posicao, Trava } from '../dominio/venda/plataforma';

const comprador: Usuario = { id: 'c', nome: 'C', email: '', perfis: ['originador', 'balanceiro'], ativo: true };
const financeiro: Usuario = { ...comprador, id: 'f', perfis: ['financeiro'] };
const gestor: Usuario = { ...comprador, id: 'g', perfis: ['gestor'] };
let n = 0;
const novo = () => new BancoLocal('congelar-' + n++);

async function negociada(db: BancoLocal): Promise<Oportunidade> {
  const op = await criarOportunidade(db, comprador, {
    fornecedorBP: '1', fazendaId: 'Verde', responsavelTecnicoId: 'r', tipoCompra: 'normal', freteTotal: 5000, comissaoTotal: 1000, anexos: [],
    itens: [{ id: 'i', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 2, rc: 0.5, valorArrobaNegociado: 470 }],
  } as unknown as Parameters<typeof criarOportunidade>[2]);
  return salvarOportunidade(db, comprador, { ...op, compraNegociada: true, status: 'compra_negociada' });
}

describe('compra: etapa concluída congela', () => {
  it('negociada: preço, custos e partes não mudam; o que faltou ainda se completa', async () => {
    const db = novo();
    const op = await negociada(db);
    await expect(salvarOportunidade(db, comprador, { ...op, freteTotal: 9000 })).rejects.toThrow('Frete total');
    await expect(salvarOportunidade(db, comprador, { ...op, comissaoTipo: 'cabeca', comissaoPorCabeca: 10 })).rejects.toThrow('Comissão');
    await expect(salvarOportunidade(db, comprador, { ...op, compraNegociada: null, status: 'oportunidade_aberta' })).rejects.toThrow('Compra Negociada');
    await expect(salvarOportunidade(db, comprador, { ...op, itens: [{ ...op.itens[0], valorArrobaNegociado: 480 }] })).rejects.toThrow('R$/@ negociado');
    const s = await salvarOportunidade(db, comprador, { ...op, condicaoPagamento: '30', itens: [{ ...op.itens[0], quantidade: 3 }] });
    await expect(salvarOportunidade(db, comprador, { ...s, condicaoPagamento: '60' })).rejects.toThrow('Condição');
    // correção é só do Gestor
    await expect(salvarOportunidade(db, comprador, { ...s, freteTotal: 1 }, undefined, true)).rejects.toThrow('Gestor');
    expect((await salvarOportunidade(db, gestor, { ...s, freteTotal: 6000 }, undefined, true)).freteTotal).toBe(6000);
  });
  it('a pesagem continua ajustando as linhas e congela quando concluída', async () => {
    const db = novo();
    const op = await negociada(db);
    const [a] = await registrarAnimais(db, comprador, op.id, [1, 2, 3].map((k) => ({ idUsual: String(k), categoriaGTA: 'M13-24', pesoVivoKg: 300 + k, carga: 1 })));
    await corrigirAnimal(db, comprador, a.id, { pesoVivoKg: 305 });
    await concluirPesagem(db, comprador, op.id);
    expect((await db.oportunidades.get(op.id))!.itens).toMatchObject([{ quantidade: 3, valorArrobaNegociado: 470 }]);
    await expect(corrigirAnimal(db, comprador, a.id, { pesoVivoKg: 400 })).rejects.toThrow('Gestor');
    await corrigirAnimal(db, gestor, a.id, { pesoVivoKg: 310 });
    expect((await db.animais.get(a.id))!.pesoVivoKg).toBe(310);
  });
  it('finalizada: tudo congela, nem o Gestor muda sem reabrir', async () => {
    const db = novo();
    const op = await negociada(db);
    const neg = await salvarNegociacao(db, comprador, { ...(await abrirNegociacao(db, comprador, op)), dataEmbarque: '2027-01-10' });
    const fechada = await aprovarNegociacao(db, comprador, neg, op);
    const o = (await db.oportunidades.get(op.id))!;
    await expect(salvarOportunidade(db, gestor, { ...o, freteTotal: 1 }, undefined, true)).rejects.toThrow('finalizada');
    await expect(salvarOportunidade(db, gestor, { ...o, itens: [] }, undefined, true)).rejects.toThrow('Itens');
    await expect(salvarNegociacao(db, comprador, { ...fechada, dataEmbarque: '2027-02-01' })).rejects.toThrow('Data de embarque');
    // a etapa seguinte continua
    await salvarNegociacao(db, comprador, { ...fechada, dataPagamento: '2027-02-10' });
    await reabrirNegociacao(db, gestor, fechada, o);
    await salvarOportunidade(db, gestor, { ...(await db.oportunidades.get(op.id))!, freteTotal: 1 }, undefined, true);
  });
});

const trava: Trava = { id: 't', data: '2026-12-08', mesVencimento: '2027-06', ferramenta: 'ndf', contraparte: 'X', contratos: 9, valorTravado: 402, lote: 'ROO-1', posicaoId: 'p', liquidacoes: [] };
const lote: Lote = { id: 'l', nome: 'ROO-1', fazenda: 'Verde', sexo: 'Macho', raca: 'Nelore', cabecas: 100, recria: { data: '2026-11-01', pesoKg: 250, gmd: 0.8, dias: 150 }, engordaGmd: 1.5, engordaDias: 100, rc: 0.55 };
const posicao: Posicao = { id: 'p', origem: 'planilha', fazenda: 'Verde', dataLancada: '2026-12-08', sexo: 'Macho', raca: 'Nelore', cabecas: 100, arrobasAbate: 20, dias: 200, percentual: 0.8 };

describe('venda: etapa concluída congela', () => {
  it('trava salva: a negociação não muda, o contrato e a divisão dos lotes seguem abertos', async () => {
    const db = novo();
    await salvarVenda(db, financeiro, 'travas', trava);
    await expect(salvarVenda(db, financeiro, 'travas', { ...trava, valorTravado: 410 })).rejects.toThrow('Valor travado');
    await expect(salvarVenda(db, financeiro, 'travas', { ...trava, angus: 0.1 })).rejects.toThrow('Angus');
    await salvarVenda(db, financeiro, 'travas', { ...trava, numeroContrato: '9', assinado: true, lote: 'ROO-1 / ROO-2', porLote: { 'ROO-1': 5, 'ROO-2': 4 } });
    await liquidarTrava(db, financeiro, 't', { data: '2027-06-01', contratos: 1, preco: 400, tipo: 'liquidacao', lote: 'ROO-1' });
    const t = (await db.travas.get('t'))!;
    await expect(salvarVenda(db, financeiro, 'travas', { ...t, porLote: { 'ROO-1': 4, 'ROO-2': 5 } })).rejects.toThrow('Contratos por lote');
    await expect(excluirVenda(db, gestor, 'travas', 't')).rejects.toThrow('Desfaça');
    await expect(salvarVenda(db, financeiro, 'travas', { ...t, contratos: 10 }, undefined, true)).rejects.toThrow('Gestor');
    await salvarVenda(db, gestor, 'travas', { ...t, valorTravado: 410 }, undefined, true);
    expect((await db.travas.get('t'))!.valorTravado).toBe(410);
  });
  it('trava antiga de vários lotes ainda aceita a divisão depois de liquidar', () => {
    expect(congeladosTrava({ ...trava, lote: 'A / B', liquidacoes: [{ id: '1', data: '', contratos: 1, tipo: 'liquidacao' }] })).not.toHaveProperty('lote');
  });
  it('compra com trava: planejamento congela, inclusive a compra do app sem nada gravado', async () => {
    const db = novo();
    await db.travas.add(trava);
    expect(Object.keys(congeladosPosicao(posicao, [trava], []))).toEqual(expect.arrayContaining(['cabecas', 'percentual', 'ferramenta', 'nivel']));
    expect(congeladosPosicao(posicao, [], [])).toEqual({});
    await expect(salvarVenda(db, financeiro, 'posicoes', { id: 'p', origem: 'compra', nivel: 390 })).rejects.toThrow('Nível');
    await salvarVenda(db, financeiro, 'posicoes', { id: 'p', origem: 'compra', observacao: 'ok' });
    await expect(excluirVenda(db, gestor, 'posicoes', 'p')).rejects.toThrow('travas');
  });
  it('lote com trava: base congela, programação e frigorífico continuam', async () => {
    const db = novo();
    await db.travas.add(trava);
    await criarLote(db, financeiro, { ...lote, posicaoId: 'p' });
    const l = (await db.lotes.get('l'))!;
    for (const x of [{ cabecas: 90 }, { rc: 0.5 }, { engordaDias: 90 }, { fazenda: 'JB' }, { recria: undefined }] as Partial<Lote>[])
      await expect(salvarVenda(db, financeiro, 'lotes', { ...l, ...x })).rejects.toThrow('não pode mais mudar');
    await salvarVenda(db, financeiro, 'lotes', { ...l, frigorifico: 'F', mortes: 2, recria: { ...l.recria!, dias: 140, gmd: 0.857 } });
    await salvarVenda(db, financeiro, 'lotes', { ...(await db.lotes.get('l'))!, engordaData: '2027-03-21', engordaPesoKg: 370, terminacaoConfirmada: true });
    const e = (await db.lotes.get('l'))!;
    await expect(salvarVenda(db, financeiro, 'lotes', { ...e, engordaData: '2027-04-01' })).rejects.toThrow('confirmada');
    await salvarVenda(db, financeiro, 'lotes', { ...e, embarqueNegociado: '2027-06-20' });
    await expect(excluirVenda(db, financeiro, 'lotes', 'l')).rejects.toThrow('Gestor');
  });
  it('Multbovinos continua atualizando o lote congelado', async () => {
    const db = novo();
    await db.travas.add(trava);
    await db.lotes.add(lote);
    await aplicarMultbovinos(db, financeiro, [{ nome: 'ROO-1', sexo: 'Macho', raca: 'Nelore', retrato: { em: '2027-03-01', cabecas: 98, semSisbov: 0, fornecedores: [] } }]);
    const l = (await db.lotes.get('l'))!;
    expect(l.multbovinos!.cabecas).toBe(98);
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l, cabecas: 97 })).rejects.toThrow('Cabeças');
    await salvarVenda(db, financeiro, 'lotes', { ...l, cabecas: 98 });
  });
  it('embarcado: só o recebimento segue, e o nome antigo do frigorífico ainda ganha o BP', async () => {
    const db = novo();
    await db.lotes.add({ ...lote, frigorifico: 'VELHO', precoVenda: 350 });
    await db.embarques.add({ id: 'e', lote: 'ROO-1', data: '2027-06-20', sexo: 'Macho', raca: 'Nelore', cabecas: 100, pesoKg: 550 });
    const l = (await db.lotes.get('l'))!;
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l, precoVenda: 360 })).rejects.toThrow('embarcou');
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l, mortes: 1 })).rejects.toThrow('Mortes');
    expect(await trocarFrigorifico(db, financeiro, 'VELHO', { numeroBP: '7', nome: 'FRIGO' })).toBe(1);
    await expect(salvarVenda(db, financeiro, 'lotes', { ...(await db.lotes.get('l'))!, frigorifico: 'OUTRO', frigorificoBP: '8' })).rejects.toThrow('Frigorífico');
    await salvarVenda(db, financeiro, 'lotes', { ...(await db.lotes.get('l'))!, ov: '123', recebimentoEm: '2027-07-20' });
  });
  it('entrada na engorda que bate com uma pesagem já está confirmada', () => {
    const retrato = { em: '2027-04-01', cabecas: 100, semSisbov: 0, fornecedores: [], pesagens: [{ data: '2026-11-01', pesoKg: 250, animais: 100 }, { data: '2027-03-31', pesoKg: 370, animais: 100 }] };
    expect(congeladosLote({ ...lote, multbovinos: retrato, engordaData: '2027-03-31', engordaPesoKg: 370 }, [])).toHaveProperty('engordaData');
    expect(congeladosLote({ ...lote, multbovinos: retrato, engordaData: '2027-03-20', engordaPesoKg: 370 }, [])).not.toHaveProperty('engordaData');
  });
  it('com trava, o plano só muda para o da calculadora, e só antes de entrar na engorda', async () => {
    const db = novo();
    const mb = { nome: 'ROO-1', sexo: 'Macho', raca: 'NELORE', retrato: { em: '2027-03-01', cabecas: 100, dataEntrada: '2026-11-05', pesoInicialKg: 260, ultimoPesoKg: 300, dataUltimoPeso: '2027-01-10', semSisbov: 0, fornecedores: [] } };
    await db.travas.add(trava);
    await db.lotesMultbovinos.add({ ...mb, id: 'ROO-1' } as never);
    const l0: Lote = { ...lote, custoDiaEngorda: 10, engordaData: '2027-04-10', engordaPesoKg: 380 };
    await db.lotes.add(l0);
    const plano = planoDaCalculadora(mb, 'Verde')!;
    expect(plano.recria).toBeTruthy();
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l0, ...plano, engordaGmd: 1.9 })).rejects.toThrow('GMD');
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l0, ...plano, cabecas: 90 })).rejects.toThrow('Cabeças');
    await db.lotes.update('l', { terminacaoConfirmada: true });
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l0, ...plano })).rejects.toThrow('confirmada');
    await db.lotes.put(l0);
    await salvarVenda(db, financeiro, 'lotes', { ...l0, ...plano });
    expect((await db.lotes.get('l'))!).toMatchObject({ engordaGmd: plano.engordaGmd, recria: { data: '2026-11-05', pesoKg: 260 } });
    expect((await db.lotes.get('l'))!.engordaData).toBeUndefined();
  });
  it('com trava, informar a castração é livre e o plano segue a conta do castrado', async () => {
    const db = novo();
    const mb = { nome: 'ROO-1', sexo: 'Macho', raca: 'ABERDEEN ANGUS', retrato: { em: '2027-03-01', cabecas: 100, dataEntrada: '2026-11-05', pesoInicialKg: 260, ultimoPesoKg: 300, dataUltimoPeso: '2027-01-10', semSisbov: 0, fornecedores: [] } };
    await db.travas.add(trava);
    await db.lotesMultbovinos.add({ ...mb, id: 'ROO-1' } as never);
    const l0: Lote = { ...lote, raca: 'ABERDEEN ANGUS', custoDiaEngorda: 10, engordaData: '2027-04-10', engordaPesoKg: 380 };
    await db.lotes.add(l0);
    await salvarVenda(db, financeiro, 'lotes', { ...l0, castrado: true });
    const castrado = planoDaCalculadora(mb, 'Verde', true)!, inteiro = planoDaCalculadora(mb, 'Verde', false)!;
    expect(castrado).not.toEqual(inteiro);
    await expect(salvarVenda(db, financeiro, 'lotes', { ...l0, castrado: true, ...inteiro })).rejects.toThrow('trava');
    await salvarVenda(db, financeiro, 'lotes', { ...l0, castrado: true, ...castrado });
    expect((await db.lotes.get('l'))!).toMatchObject({ castrado: true, engordaDias: castrado.engordaDias });
  });
  it('trava antiga de outro lote com o mesmo nome não congela o novo', () => {
    expect(congeladosLote(lote, [{ ...trava, mesVencimento: '2026-06' }])).toEqual({});
  });
});
