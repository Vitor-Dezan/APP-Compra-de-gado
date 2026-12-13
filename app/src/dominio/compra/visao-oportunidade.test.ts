import { describe, expect, it } from 'vitest';
import { oportunidade1044 } from '../../dados/semente';
import { visaoOportunidade, validarOportunidade } from './visao-oportunidade';

describe('tela da oportunidade', () => {
  it('1044 recriada: 150 cab, 1.658,40 @, Peso Médio Arrobas 11,056, R$ 210,67/cab de comissão', () => {
    const v = visaoOportunidade(oportunidade1044());
    expect(v.indicadores.cabecas).toBe(150);
    expect(v.indicadores.totalArrobas.toFixed(2)).toBe('1658.40');
    expect(v.indicadores.pesoMedioArrobas.toFixed(3)).toBe('11.056');
    expect(v.indicadores.comissaoPorCabeca.toFixed(2)).toBe('210.67');
    expect(v.indicadores.mediaValorNegociado.toFixed(2)).toBe('476.36');
  });

  it('cada linha tem SENAR e o valor máximo da calculadora', () => {
    const v = visaoOportunidade(oportunidade1044());
    for (const l of v.linhas) {
      expect(l.calculo.senar).toBeCloseTo(l.calculo.valor * 0.002, 2);
      expect(l.cotacao.valorMaximo).not.toBeNull();
    }
    expect(v.linhas[0].cotacao.categoria).toBe('Macho Composto');
    expect(v.linhas[1].cotacao.categoria).toBe('Angus');
  });

  it('mudar o valor da @ recalcula valor, SENAR, cards e margem', () => {
    const op = oportunidade1044();
    const a = visaoOportunidade(op);
    op.itens[0].valorArrobaNegociado = 300;
    const b = visaoOportunidade(op);
    expect(b.indicadores.valorAnimais).toBeLessThan(a.indicadores.valorAnimais);
    expect(b.indicadores.senarTotal).toBeLessThan(a.indicadores.senarTotal);
    expect(b.linhas[0].cotacao.margemComNegociado!).toBeGreaterThan(a.linhas[0].cotacao.margemComNegociado!);
  });

  it('sem B3 não calcula o máximo, mas o resto funciona', () => {
    const v = visaoOportunidade({ ...oportunidade1044(), precoB3: undefined });
    expect(v.linhas[0].cotacao.valorMaximo).toBeNull();
    expect(v.indicadores.valorAnimais).toBeGreaterThan(0);
  });

  it('validação: fornecedor, quantidade e motivo quando "Não"', () => {
    const op = { ...oportunidade1044(), fornecedorBP: '', compraNegociada: false as const };
    op.itens = [{ ...op.itens[0], quantidade: 0 }];
    const campos = validarOportunidade(op).map((e) => e.campo);
    expect(campos).toEqual(['fornecedorBP', 'itens.0.quantidade', 'motivoReprovacao']);
  });
});

describe('Compra Negociada = Sim', () => {
  it('bloqueia acima do máximo sem o Gestor e libera com a aprovação', async () => {
    const { bloqueiosCompraNegociada } = await import('./visao-oportunidade');
    const op = oportunidade1044();
    op.itens[0].valorArrobaNegociado = 9999;
    const v = visaoOportunidade(op);
    expect(v.acimaDoMaximo).toBe(true);
    expect(bloqueiosCompraNegociada(op, v)).toHaveLength(1);
    op.aprovacaoGestor = { em: '', por: 'g', valores: { 'ex-1': 9999, 'ex-2': 476.36, 'ex-3': 476.36 } };
    expect(bloqueiosCompraNegociada(op, visaoOportunidade(op))).toEqual([]);
    op.itens[0].valorArrobaNegociado = 10000; // subiu depois da aprovação
    expect(bloqueiosCompraNegociada(op, visaoOportunidade(op))).toHaveLength(1);
  });
  it('com mapa de pesagem, a soma das linhas tem que bater', async () => {
    const { bloqueiosCompraNegociada } = await import('./visao-oportunidade');
    const op = oportunidade1044();
    const animais = [{ id: 'a', mapaId: 'm', idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 330, carga: 1, pesadoEm: '', pesadoPor: 'u' }];
    expect(bloqueiosCompraNegociada(op, visaoOportunidade(op, animais), animais).length).toBeGreaterThan(0);
  });
});
