import { describe, expect, it } from 'vitest';
import { CONDICOES_EXEMPLO, oportunidade1044 } from '../../dados/semente';
import { lerPlanilhaBP, lerPlanilhaCondicoes } from './importar-cadastros';
import { bloqueiosAprovacao, parcelasDaNegociacao, resumoNegociacao } from './negociacao';
import { quantidadePorCategoria } from './pesagem';
import type { Negociacao } from './tipos';
import { visaoOportunidade } from './visao-oportunidade';

const neg = (p: Partial<Negociacao> = {}): Negociacao => ({
  id: 'n', oportunidadeId: 'exemplo-1044', numeroOportunidade: 1044, parcelas: [], anexos: [], criadoEm: '', criadoPor: 'u', ...p,
});

describe('negociação: tudo vem da oportunidade', () => {
  const op = { ...oportunidade1044(), compraNegociada: true, status: 'compra_negociada' as const };
  const v = visaoOportunidade(op);
  const r = resumoNegociacao(op, v, []);

  it('1044: quantidade, @, valor, preço por @, peso médio inicial', () => {
    expect(r.quantidade).toBe(150);
    expect(r.totalArrobas.toFixed(2)).toBe('1658.40');
    expect(r.valorTotal).toBe(v.indicadores.valorAnimais);
    expect(r.precoArroba.toFixed(2)).toBe('476.36');
    expect(r.pesoMedioInicialKg).toBeCloseTo(331.68, 6);
    expect(r.pesado).toBe(false);
  });
  it('comissão R$ 210,67/cab e frete por cabeça e por @ (1044)', () => {
    expect(r.comissaoTotal).toBe(31600);
    expect(r.comissaoPorCabeca.toFixed(2)).toBe('210.67');
    expect(r.fretePorCabeca).toBeCloseTo(5278.29 / 150, 6);
    expect(r.fretePorArroba).toBeCloseTo(5278.29 / r.totalArrobas, 6);
  });
  it('resumo por linha com SENAR 0,20%, somando o total', () => {
    expect(r.linhas).toHaveLength(3);
    expect(r.linhas.reduce((s, l) => s + l.senar, 0)).toBeCloseTo(r.senarTotal, 2);
    for (const l of r.linhas) expect(l.senar).toBeCloseTo(l.valor * 0.002, 2);
  });
  it('depois da pesagem, peso médio inicial e nº de cargas saem do mapa', () => {
    const animais = [
      { id: 'a', mapaId: 'm', idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 300, carga: 1, pesadoEm: '', pesadoPor: 'u' },
      { id: 'b', mapaId: 'm', idUsual: '2', categoriaGTA: 'M13-24', pesoVivoKg: 320, carga: 2, pesadoEm: '', pesadoPor: 'u' },
    ];
    const op2 = { ...op, itens: [{ ...op.itens[0], quantidade: 2 }] };
    const r2 = resumoNegociacao(op2, visaoOportunidade(op2, animais), animais);
    expect(r2.pesoMedioInicialKg).toBe(310);
    expect(r2.cargas).toBe(2);
    expect(r2.pesado).toBe(true);
  });
});

describe('parcelas pela condição do SAP', () => {
  it('30/60 DIAS a partir da data de embarque; a soma das parcelas fecha o total', () => {
    const p = parcelasDaNegociacao(1000.01, CONDICOES_EXEMPLO[2], '2027-01-10');
    expect(p.map((x) => [x.vencimento, x.valor])).toEqual([['2027-02-09', 500.01], ['2027-03-11', 500]]);
  });
  it('sem data de embarque ou sem condição, não gera', () => {
    expect(parcelasDaNegociacao(1000, CONDICOES_EXEMPLO[1], undefined)).toEqual([]);
    expect(parcelasDaNegociacao(1000, undefined, '2027-01-10')).toEqual([]);
  });
});

describe('finalizar a negociação', () => {
  // a 1044 pagou acima do máximo da calculadora: com a aprovação do Gestor
  const op = {
    ...oportunidade1044(), compraNegociada: true, status: 'compra_negociada' as const, formaPagamento: '2', transportadorBP: '900', precoB3: 345.5,
    aprovacaoGestor: { em: '', por: 'g', valores: { 'ex-1': 476.36, 'ex-2': 476.36, 'ex-3': 476.36 } },
  };
  const cond = CONDICOES_EXEMPLO[1];
  const completa = {
    dataEmbarque: '2027-01-10', dataPagamento: '2027-02-10', dataPagamentoComissao: '2027-02-10',
    carretas: [{ id: 'c', linhas: Object.entries(quantidadePorCategoria(op.itens)).map(([categoriaGTA, quantidade]) => ({ categoriaGTA, quantidade })) }] as unknown as Negociacao['carretas'],
  };
  it('todas as abas preenchidas liberam, sem precisar de GTA', () => {
    expect(bloqueiosAprovacao(neg(completa), op, visaoOportunidade(op), cond)).toEqual([]);
    expect(bloqueiosAprovacao(neg({ ...completa, dataEmbarque: undefined }), op, visaoOportunidade(op), cond))
      .toEqual([{ campo: 'dataEmbarque', aba: 'Geral', mensagem: 'Informe a data de embarque.' }]);
  });
  it('diz em qual aba ou tela está cada pendência', () => {
    const op2 = { ...op, transportadorBP: undefined };
    const b = bloqueiosAprovacao(neg({ dataEmbarque: '2027-01-10' }), op2, visaoOportunidade(op2), cond);
    expect(b.map((x) => x.campo)).toEqual(['transportadorBP', 'carretas', 'dataPagamento', 'dataPagamentoComissao']);
    expect(b[0].rota).toBe('/oportunidades/' + op.id);
    expect(b[1].aba).toBe('Transportadora');
  });
  it('as linhas mudaram depois da pesagem: não finaliza até a soma bater', () => {
    const animais = [{ id: 'a', mapaId: 'm', idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 330, carga: 1, pesadoEm: '', pesadoPor: 'u' }];
    expect(bloqueiosAprovacao(neg(completa), op, visaoOportunidade(op, animais), cond, animais).some((x) => x.campo === 'itens')).toBe(true);
  });
  it('sem "Compra Negociada = Sim", sem condição ou acima do máximo sem Gestor, bloqueia', () => {
    const op2 = { ...op, compraNegociada: null, itens: op.itens.map((i, k) => (k ? i : { ...i, valorArrobaNegociado: 9999 })) };
    const b = bloqueiosAprovacao(neg(completa), op2, visaoOportunidade(op2), undefined);
    expect(b).toHaveLength(3);
  });
  it('já aprovada não aprova de novo', () => {
    expect(bloqueiosAprovacao(neg({ dataEmbarque: '2027-01-10', aprovadaEm: 'x' }), op, visaoOportunidade(op), cond)[0].mensagem)
      .toBe('A negociação já está finalizada.');
  });
});

describe('importação dos cadastros do SAP (planilha)', () => {
  it('lê BPs pelo cabeçalho, com banco, testemunhas e mais de um tipo', () => {
    const csv = [
      'Nº BP;Nome;CPF/CNPJ;Tipo;UF;Banco;Agência;Conta;Titular;CPF/CNPJ titular;Testemunha 1;CPF testemunha 1;Código testemunha 1',
      '0114;Marcelo Garcia de Andrade;123.456.789-00;Fornecedor;mt;BANCO DO BRASIL;1234-5;99999-9;;;JOAO;111.111.111-11;T1',
      '1113;"ROCHA; FERNANDO";;Corretor/Fornecedor;MS;;;;;;;;',
      ';SEM NUMERO;;Fornecedor',
      '999;SEM TIPO;;Cliente',
    ].join('\n');
    const r = lerPlanilhaBP(csv, '2026-12-13T00:00:00Z');
    expect(r.registros.map((b) => [b.numeroBP, b.nome, b.tipos])).toEqual([
      ['114', 'MARCELO GARCIA DE ANDRADE', ['fornecedor']],
      ['1113', 'ROCHA; FERNANDO', ['fornecedor', 'corretor']],
    ]);
    const m = r.registros[0];
    expect(m.uf).toBe('MT');
    expect(m.banco).toEqual({ banco: 'BANCO DO BRASIL', agencia: '1234-5', conta: '99999-9', titular: 'MARCELO GARCIA DE ANDRADE', cpfCnpjTitular: '123.456.789-00' });
    expect(m.testemunha1).toEqual({ nome: 'JOAO', cpf: '111.111.111-11', codigoSAP: 'T1' });
    expect(r.registros[1].banco).toBeUndefined();
    expect(r.erros).toHaveLength(2);
  });
  it('lê condições de pagamento: dias "30/60", à vista sem dias', () => {
    const r = lerPlanilhaCondicoes('Código;Descrição;Dias\n1;À vista;\n3;30/60 dias;30/60\n4;Prazo;');
    expect(r.registros.map((c) => [c.codigo, c.descricao, c.parcelasDias])).toEqual([
      ['1', 'À VISTA', [0]],
      ['3', '30/60 DIAS', [30, 60]],
    ]);
    expect(r.erros).toHaveLength(1);
  });
});
