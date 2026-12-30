import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from '../../dados/banco-local';
import { salvarCotacao } from '../../dados/cotacoes';
import { criarOportunidade } from '../../dados/oportunidades';
import { acharFornecedor, buscarCotacoes, calcularCotacao, impedeJuntar, oportunidadeDaCotacao, oportunidadeDasCotacoes, previstoXRealizado } from './cotacao';
import { contratoB3, somarDias } from './datas';
import type { Cotacao, Oportunidade, Usuario } from './tipos';

const u: Usuario = { id: 'orig', nome: 'Originador', email: '', perfis: ['originador'], ativo: true };

// mesmo caso da tela da calculadora: Verde, Nelore macho inteiro, 13 @, B3 400 → R$ 445,00/@ e 165 dias
const entrada = {
  fazendaId: 'Verde' as const,
  raca: 'Nelore' as const,
  sexo: 'Macho inteiro' as const,
  categoriaGTA: 'M13-24',
  quantidade: 100,
  arroba: 13,
  precoB3: 400,
  comissaoPorArroba: 5,
  distanciaKm: 200,
  cabecasPorCarreta: 70,
  dataCompra: '2027-01-10',
};

function cotacaoSalva(): Cotacao {
  return { ...calcularCotacao(entrada)!.cotacao, id: 'cot-1', criadoEm: '2027-01-10T12:00:00Z', criadoPor: 'orig' };
}

describe('cotação da calculadora', () => {
  it('soma dias atravessando meses e anos', () => {
    expect(somarDias('2027-01-10', 165)).toBe('2027-06-24');
    expect(somarDias('2026-12-20', 15)).toBe('2027-01-04');
  });

  it('calcula valor máximo e data prevista de abate (embarque + 7 dias até a entrada + dias na fazenda)', () => {
    const c = calcularCotacao(entrada)!.cotacao;
    expect(c.valorMaximo).toBe(445);
    expect(c.dias).toBe(165);
    expect(c.dataAbatePrevista).toBe('2027-07-01');
    expect(c.categoria).toBe('Macho Nelore');
  });

  it('sem @ ou B3 não calcula', () => {
    expect(calcularCotacao({ ...entrada, precoB3: NaN })).toBeNull();
  });

  it('oportunidade nasce com fazenda, B3, distância, comissão e uma linha da cotação', () => {
    const p = oportunidadeDaCotacao(cotacaoSalva(), 'item-1');
    expect(p).toMatchObject({ fazendaId: 'Verde', precoB3: 400, distanciaKm: 200, comissaoTipo: 'arroba', comissaoPorArroba: 5, cotacaoId: 'cot-1' });
    expect(p.itens![0]).toMatchObject({
      categoriaGTA: 'M13-24', raca: 'NE', castrado: false, quantidade: 100, pesoMedioEstimadoKg: 390, valorArrobaReferencia: 400, rc: 0.5,
    });
  });

  it('previsto × realizado compara o máximo da calculadora com a média negociada', () => {
    const c = cotacaoSalva();
    const base = oportunidadeDaCotacao(c, 'item-1');
    const op = {
      id: 'op', numero: 1, controle: '', fornecedorBP: '', responsavelTecnicoId: '', tipoCompra: 'normal',
      compraNegociada: null, status: 'oportunidade_aberta', anexos: [], criadoEm: '', criadoPor: '',
      ...base,
      itens: base.itens!.map((i) => ({ ...i, valorArrobaNegociado: 430 })),
    } as Oportunidade;
    const pr = previstoXRealizado(c, op);
    expect(pr.valorArroba.previsto).toBe(445);
    expect(pr.valorArroba.realizado).toBeCloseTo(430, 6);
    expect(pr.valorArroba.diferenca).toBeCloseTo(-15, 6);
    expect(pr.cabecas).toEqual({ previsto: 100, realizado: 100 });
    expect(pr.arroba.realizado).toBeCloseTo(13, 6);
    expect(pr.valorMaximoAtual).toBe(445);
    expect(pr.pesado).toBe(false);
  });

  it('salvar a cotação e criar a oportunidade com ela liga as duas', async () => {
    const db = new BancoLocal('cotacao-1');
    const c = await salvarCotacao(db, u, calcularCotacao(entrada)!.cotacao);
    const base = oportunidadeDaCotacao(c, 'item-1');
    const op = await criarOportunidade(db, u, {
      controle: 'DA CALCULADORA', fornecedorBP: '2202', responsavelTecnicoId: 'rt-2', tipoCompra: 'normal',
      fazendaId: 'Verde', itens: base.itens!, ...base,
    });
    expect(op.cotacaoId).toBe(c.id);
    expect((await db.cotacoes.get(c.id))?.oportunidadeId).toBe(op.id);
    expect(await db.auditoria.where('entidade').equals('cotacao').count()).toBe(1);
    db.close();
  });
});

describe('conferência com a tela da calculadora original (Verde, Macho Nelore, 11 @, B3 405)', () => {
  const c = calcularCotacao({
    fazendaId: 'Verde', raca: 'Nelore', sexo: 'Macho inteiro', categoriaGTA: 'M13-24', quantidade: 200, arroba: 11,
    precoB3: 405, comissaoPorArroba: 4, distanciaKm: 600, cabecasPorCarreta: 75, dataCompra: '2026-12-24',
  })!;
  const r = c.resultado;
  const d2 = (n: number) => Math.round(n * 100) / 100;

  it('ciclo, custos, preço e margem iguais', () => {
    expect([r.diasRecria, r.diasEngorda, r.dias]).toEqual([116, 100, 216]);
    expect([d2(r.pesoChegada), d2(r.pesoAbate), d2(r.arrobaAbate), d2(r.arrobaProduzida)]).toEqual([310.2, 595.06, 22.54, 12.2]);
    expect([r.custoRecria, r.custoEngorda, r.custoIndireto, r.custoSanit, r.custoMort, r.custoManejo, r.custoProducao].map(d2))
      .toEqual([783.38, 1029.38, 335.73, 82.5, 30.84, 9.2, 2271.02]);
    expect([r.receita, r.imposto, r.metaLucro].map(d2)).toEqual([9127.45, 296.64, 1148]);
    expect(r.valorMax).toBe(476);
    expect([r.jurosCab, r.custoTotalCab, r.lucroAntes, r.lucroLiq].map(d2)).toEqual([625.13, 8309.99, 1145.94, 520.82]);
  });

  it('abate em 04/08/2027, contrato BGIQ27', () => {
    expect(c.cotacao.dataAbatePrevista).toBe('2027-08-04');
    expect(contratoB3(c.cotacao.dataAbatePrevista)).toEqual({ mes: '2027-08', codigo: 'BGIQ27', rotulo: 'agosto/2027' });
  });
});

describe('busca do cálculo pelo fornecedor', () => {
  const c = (id: string, x: Partial<Cotacao>) => ({ id, fazendaId: 'Verde', categoria: 'Macho Nelore', criadoEm: '2026-12-0' + id, ...x }) as Cotacao;
  const cs = [c('1', { fornecedorNome: 'JOÃO DA SILVA' }), c('2', { fornecedorNome: 'JOÃO DA SILVA', fornecedorBP: '1113' }), c('3', { fornecedorNome: 'JOÃO DA SILVA', oportunidadeId: 'x' }), c('4', {})];
  it('sem acento, por parte do nome ou BP, só os que não viraram oportunidade', () => {
    expect(buscarCotacoes(cs, 'silva joao').map((x) => x.id)).toEqual(['2', '1']);
    expect(buscarCotacoes(cs, '1113').map((x) => x.id)).toEqual(['2']);
    expect(buscarCotacoes(cs, '').map((x) => x.id)).toEqual(['4', '2', '1']);
  });
  it('liga ao BP pelo nome completo, número ou rótulo; nome repetido não é adivinhado', () => {
    const bps = [{ numeroBP: '1113', nome: 'JOÃO DA SILVA' }, { numeroBP: '2', nome: 'ANA' }, { numeroBP: '3', nome: 'ANA' }];
    for (const t of ['joao da silva', '1113', '1113 – João da Silva']) expect(acharFornecedor(t, bps)?.numeroBP).toBe('1113');
    for (const t of ['joao', 'ana', '', undefined]) expect(acharFornecedor(t, bps)).toBeUndefined();
  });
});

describe('várias categorias do mesmo produtor', () => {
  const macho = { ...cotacaoSalva(), quantidade: 100, arroba: 13 };
  const femea: Cotacao = { ...macho, id: 'cot-2', sexo: 'Fêmea', categoria: 'Fêmea', categoriaGTA: 'F13-24', quantidade: 100, arroba: 10, precoB3: 377, valorMaximo: 400 };
  const juntas = () => { let n = 0; return oportunidadeDasCotacoes([macho, femea], () => `i${++n}`); };
  it('vira uma oportunidade com uma linha por cálculo', () => {
    const p = juntas();
    expect(p.itens!.map((i) => [i.categoriaGTA, i.quantidade, i.valorArrobaReferencia])).toEqual([['M13-24', 100, 400], ['F13-24', 100, 377]]);
    expect(p).toMatchObject({ cotacaoId: 'cot-1', cotacaoIds: ['cot-1', 'cot-2'], precoB3: 390 });
  });
  it('só junta mesmo produtor, mesma fazenda e cálculo livre', () => {
    expect(impedeJuntar([macho, femea])).toBeNull();
    expect(impedeJuntar([macho, { ...femea, fornecedorNome: 'Outro', fornecedorBP: undefined }])).toContain('mesmo fornecedor');
    expect(impedeJuntar([macho, { ...femea, fazendaId: 'JB' }])).toContain('mesma fazenda');
    expect(impedeJuntar([macho, { ...femea, oportunidadeId: 'x' }])).toContain('já virou');
  });
  it('cada cálculo é comparado só com a linha dele, com a B3 dela', () => {
    const p = juntas();
    const op = { id: 'op', numero: 1, controle: '', fornecedorBP: '', responsavelTecnicoId: '', tipoCompra: 'normal', compraNegociada: null, status: 'oportunidade_aberta', anexos: [], criadoEm: '', criadoPor: '',
      ...p, itens: p.itens!.map((i, k) => ({ ...i, valorArrobaNegociado: k ? 390 : 430 })) } as Oportunidade;
    const m = previstoXRealizado(macho, op, [], [macho, femea]);
    const f = previstoXRealizado(femea, op, [], [macho, femea]);
    expect([m.cabecas.realizado, f.cabecas.realizado]).toEqual([100, 100]);
    expect([m.valorArroba.realizado, f.valorArroba.realizado].map((x) => Math.round(x!))).toEqual([430, 390]);
    expect(m.valorMaximoAtual).toBe(previstoXRealizado(macho, { ...op, itens: [op.itens[0]], cotacaoIds: undefined, precoB3: 400 }).valorMaximoAtual);
  });
});
