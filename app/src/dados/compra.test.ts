import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { carregarCompra, finalizarCompra, excluirGTA, reabrirCompra, salvarDesembarque, salvarGTA, salvarPedidoSAP, type DadosDesembarque } from './compra';
import { criarLocais, usarLocal } from './cadastros';
import { abrirNegociacao, aprovarNegociacao, reabrirNegociacao } from './negociacoes';
import { oportunidade1044, PARCEIROS_EXEMPLO } from './semente';
import { montarFechamento, type Celula } from '../dominio/compra/fechamento';
import { avisosGTA, linhasPendentesGTA } from '../dominio/compra/gta';
import { CATEGORIAS_GTA } from '../dominio/compra/cadastros-padrao';
import type { AnimalPesado, GTA, Usuario } from '../dominio/compra/tipos';
import { exportarMultbovinos } from '../integracoes/multbovinos';
import { csvPedidoSAP, linhasPedidoSAP } from '../integracoes/pedido-sap';
import { excelFechamento, pdfFechamento } from '../integracoes/relatorio';

const gestor: Usuario = { id: 'g', nome: 'G', email: '', perfis: ['gestor'], ativo: true };
const recepcao: Usuario = { ...gestor, id: 'r', perfis: ['recepcao'] };
const nomes = { bp: (n?: string) => n ?? '—', fazenda: () => 'VERDE', categoria: (c: string) => c, raca: (c: string) => c };

/** 1044 negociada, com 100 machos e 50 fêmeas pesados */
async function preparar(nome: string) {
  const db = new BancoLocal(nome);
  const op = { ...oportunidade1044(), compraNegociada: true, status: 'compra_negociada' as const };
  await db.oportunidades.put(op);
  await db.mapas.put({ id: 'm', oportunidadeId: op.id, criadoEm: '2027-01-08T12:00:00Z', criadoPor: 'g', concluidoEm: '2027-01-08T15:00:00Z' });
  await db.animais.bulkPut(Array.from({ length: 150 }, (_, k): AnimalPesado => ({
    id: 'a' + k, mapaId: 'm', idUsual: String(1000 + k), categoriaGTA: k < 100 ? 'M13-24' : 'F05-12', pesoVivoKg: 331.68, carga: 1,
    pesadoEm: new Date(Date.UTC(2027, 0, 8, 12, 0, k)).toISOString(), pesadoPor: 'g',
  })));
  const neg = await aprovarNegociacao(db, gestor, { ...(await abrirNegociacao(db, gestor, op)), dataEmbarque: '2027-01-10' }, op);
  const status = async () => (await db.oportunidades.get(op.id))!.status;
  return { db, op, neg, status };
}
const gta = (negociacaoId: string, p: Partial<GTA> = {}): GTA => ({
  id: 'gta1', negociacaoId, fazendaId: 'Verde', fornecedorBP: '114', uf: 'MT', numeroGTA: '123456', serie: 'A', especie: 'BOVINO',
  meioTransporte: 'Rodoviário', finalidade: 'Engorda', dataEmissao: '2027-01-09', dataValidade: '2027-01-14',
  linhas: [{ categoriaGTA: 'M13-24', machos: 100, femeas: 0 }, { categoriaGTA: 'F05-12', machos: 0, femeas: 50 }], criadoEm: '', criadoPor: '', ...p,
});
const chegada = (p: Partial<DadosDesembarque> = {}): DadosDesembarque => ({
  gtaId: 'gta1', tipoDestino: 'Curral', destino: 'RCP1-12', excedentes: [], ocorrencias: [],
  linhas: [{ categoriaGTA: 'M13-24', vivos: 98, mortos: 1, faltantes: 1 }, { categoriaGTA: 'F05-12', vivos: 50, mortos: 0, faltantes: 0 }], ...p,
});

describe('GTA de compra', () => {
  it('recusa machos em categoria de fêmeas e vice-versa, e número repetido', async () => {
    const { db, neg, status } = await preparar('c-1');
    await expect(salvarGTA(db, gestor, gta(neg.id, { linhas: [{ categoriaGTA: 'F05-12', machos: 50, femeas: 0 }] }))).rejects.toThrow('só aceita fêmeas');
    await expect(salvarGTA(db, gestor, gta(neg.id, { linhas: [{ categoriaGTA: 'M13-24', machos: 0, femeas: 1 }] }))).rejects.toThrow('só aceita machos');
    expect(await status()).toBe('negociacao_aprovada');
    await salvarGTA(db, gestor, gta(neg.id));
    expect(await status()).toBe('gta_vinculada');
    await expect(salvarGTA(db, gestor, gta(neg.id, { id: 'gta2' }))).rejects.toThrow('Já existe uma GTA');
    await excluirGTA(db, gestor, 'gta1');
    expect(await status()).toBe('negociacao_aprovada');
    db.close();
  });
  it('sugere o que falta pôr em GTA e avisa a diferença', () => {
    const itens = oportunidade1044().itens;
    const parcial = { linhas: [{ categoriaGTA: 'M13-24', machos: 60, femeas: 0 }] };
    expect(linhasPendentesGTA(itens, [parcial], CATEGORIAS_GTA)).toEqual([{ categoriaGTA: 'M13-24', machos: 40, femeas: 0 }, { categoriaGTA: 'F05-12', machos: 0, femeas: 50 }]);
    expect(avisosGTA(itens, [parcial], CATEGORIAS_GTA)).toHaveLength(2);
  });
});

describe('pedido → finalização → chegada na fazenda', () => {
  it('percorre o fluxo inteiro com os bloqueios', async () => {
    const { db, op, neg, status } = await preparar('c-2');
    await expect(finalizarCompra(db, gestor, op.id)).rejects.toThrow('Lançar a GTA');
    await salvarGTA(db, gestor, gta(neg.id));
    await expect(finalizarCompra(db, gestor, op.id)).rejects.toThrow('pedido SAP');
    await expect(salvarPedidoSAP(db, gestor, op.id, '123')).rejects.toThrow('10 dígitos');
    await salvarPedidoSAP(db, gestor, op.id, '4500099983');
    expect(await status()).toBe('pedido_sap_informado');
    // finaliza sem desembarque: a chegada é conferida depois
    await finalizarCompra(db, gestor, op.id);
    expect(await status()).toBe('compra_finalizada');
    await expect(salvarDesembarque(db, recepcao, chegada({ linhas: [{ categoriaGTA: 'M13-24', vivos: 99, mortos: 0, faltantes: 0 }, { categoriaGTA: 'F05-12', vivos: 50, mortos: 0, faltantes: 0 }] })))
      .rejects.toThrow('vivos + mortos + faltantes = 99');
    await expect(salvarDesembarque(db, recepcao, chegada({ ocorrencias: [{ categoriaGTA: 'M25-36', tipo: 'sinistro', descricao: 'x', quantidade: 1 }] }))).rejects.toThrow('desta GTA');
    await expect(salvarDesembarque(db, recepcao, chegada({ idsNaoRecebidos: ['1000', '1001', '1002'] }))).rejects.toThrow('são 2 mortos');
    await expect(salvarDesembarque(db, recepcao, chegada({ idsNaoRecebidos: ['9999'] }))).rejects.toThrow('9999');
    const antes = await db.oportunidades.get(op.id);
    await salvarDesembarque(db, recepcao, chegada());
    expect(await db.oportunidades.get(op.id)).toEqual(antes); // a recepção não mexe na compra finalizada
    await expect(salvarDesembarque(db, recepcao, chegada())).rejects.toThrow('Só o Gestor');
    await expect(salvarPedidoSAP(db, gestor, op.id, '4500099984')).rejects.toThrow('finalizada');
    await expect(reabrirCompra(db, recepcao, op.id)).rejects.toThrow('Gestor');
    await reabrirCompra(db, gestor, op.id);
    expect(await status()).toBe('pedido_sap_informado');
    await expect(salvarGTA(db, gestor, gta(neg.id, { serie: 'B' }))).rejects.toThrow('já foi desembarcada');
    db.close();
  });
  it('GTA entra antes de finalizar a negociação e o status acompanha', async () => {
    const { db, op, neg, status } = await preparar('c-4');
    await reabrirNegociacao(db, gestor, neg, (await db.oportunidades.get(op.id))!);
    await salvarGTA(db, gestor, gta(neg.id));
    expect(await status()).toBe('compra_negociada');
    await aprovarNegociacao(db, gestor, (await db.negociacoes.get(neg.id))!, (await db.oportunidades.get(op.id))!);
    expect(await status()).toBe('gta_vinculada');
    db.close();
  });
  it('cadastro de baias: várias de uma vez, sem repetir, e volta a usar', async () => {
    const db = new BancoLocal('c-5');
    const d = { fazendaId: 'Verde' as const, uso: 'destino' as const, tipoDestino: 'Curral' as const };
    expect((await criarLocais(db, recepcao, { ...d, nome: 'rcp1-12, RCP1-13' })).map((x) => x.nome)).toEqual(['RCP1-12', 'RCP1-13']);
    await expect(criarLocais(db, recepcao, { ...d, nome: 'rcp1-12' })).rejects.toThrow('Já cadastrado');
    await expect(criarLocais(db, { ...gestor, perfis: ['balanceiro'] }, { ...d, nome: 'X' })).rejects.toThrow('cargo');
    const id = (await db.locaisRecepcao.toCollection().first())!.id;
    await usarLocal(db, recepcao, id, false);
    expect((await db.locaisRecepcao.get(id))!.inativo).toBe(true);
    await criarLocais(db, recepcao, { ...d, nome: 'RCP1-12' });
    expect((await db.locaisRecepcao.get(id))!.inativo).toBeUndefined();
    db.close();
  });

  it('pedido SAP, Multbovinos e relatório saem com os dados da compra', async () => {
    const { db, op, neg } = await preparar('c-3');
    await salvarGTA(db, gestor, gta(neg.id));
    await salvarDesembarque(db, recepcao, chegada({ loteRecepcao: 'L-7' }));
    await salvarPedidoSAP(db, gestor, op.id, '4500099983');
    const forn = { ...PARCEIROS_EXEMPLO[0], cpfCnpj: '000.000.000-00' };

    let c = (await carregarCompra(db, op.id))!;
    // SENAR 0,20% em cada linha
    const sap = linhasPedidoSAP(c.op, c.animais);
    for (const l of sap) expect(l.senar).toBeCloseTo(l.valor * 0.002, 2);
    expect(csvPedidoSAP(sap, { oportunidade: 1044, fornecedorBP: '114', centro: 'FAZVMXC012', condicao: '30 DIAS' }, nomes)).toHaveLength(4);

    // 1 morto + 1 faltante: precisa dizer quais IDs não entraram
    expect(exportarMultbovinos(c, forn).bloqueios.join()).toContain('2 mortos/faltantes');
    await salvarDesembarque(db, gestor, chegada({ loteRecepcao: 'L-7', idsNaoRecebidos: ['1003', '1004'] }));
    c = (await carregarCompra(db, op.id))!;
    const mb = exportarMultbovinos(c, forn);
    expect(mb.bloqueios).toEqual([]);
    expect(mb.linhas).toHaveLength(148);
    expect(mb.linhas[0].slice(0, 2)).toEqual(['COMPRA', '4500099983']);
    expect(mb.linhas[0].slice(3)).toEqual(['1000', 'M', 'CO', 'NI', '331,68', forn.nome, '000.000.000-00', 'L-7', 'RCP1-12']);
    expect(mb.linhas.some((l) => l[3] === '1003')).toBe(false);

    const f = montarFechamento(c, nomes);
    expect(f.previa).toBe(true);
    const valor = (s: string, k: string) => f.secoes.find((x) => x.titulo === s)!.pares!.find((p) => p[0] === k)![1] as Exclude<Celula, string>;
    expect(valor('Valores', 'Comissão por cabeça').n).toBeCloseTo(210.67, 2);
    expect(valor('Pesagem na origem', 'Peso Médio Arrobas').n).toBeCloseTo(11.056, 3);
    expect(f.secoes.find((x) => x.titulo === 'Desembarque')!.tabela!.total!.slice(1).map((x) => (x as { n: number }).n)).toEqual([150, 148, 1, 1, 0]);
    expect(f.secoes.at(-1)!.tabela!.linhas).toHaveLength(150);

    const pdf = new Uint8Array(await pdfFechamento(f));
    expect(new TextDecoder('latin1').decode(pdf.slice(0, 5))).toBe('%PDF-');
    const xlsx = new Uint8Array(await (await excelFechamento(f)).arrayBuffer());
    expect([xlsx[0], xlsx[1]]).toEqual([0x50, 0x4b]);
    db.close();
  });
});
