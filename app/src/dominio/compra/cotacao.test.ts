import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from '../../dados/banco-local';
import { salvarCotacao } from '../../dados/cotacoes';
import { criarOportunidade } from '../../dados/oportunidades';
import { calcularCotacao, oportunidadeDaCotacao, previstoXRealizado, somarDias } from './cotacao';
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

  it('calcula valor máximo e data prevista de abate (compra + dias na fazenda)', () => {
    const c = calcularCotacao(entrada)!.cotacao;
    expect(c.valorMaximo).toBe(445);
    expect(c.dias).toBe(165);
    expect(c.dataAbatePrevista).toBe('2027-06-24');
    expect(c.categoria).toBe('Macho Nelore');
  });

  it('sem @ ou B3 não calcula', () => {
    expect(calcularCotacao({ ...entrada, precoB3: NaN })).toBeNull();
  });

  it('oportunidade nasce com fazenda, B3, distância, comissão e uma linha da cotação', () => {
    const p = oportunidadeDaCotacao(cotacaoSalva(), 'item-1');
    expect(p).toMatchObject({ fazendaId: 'Verde', precoB3: 400, distanciaKm: 200, comissaoPorArroba: 5, cotacaoId: 'cot-1' });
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
