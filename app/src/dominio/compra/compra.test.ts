import { describe, expect, it } from 'vitest';
import { BASE_PADRAO } from '../precificacao/motor';
import {
  arrobas,
  calcularLinha,
  calcularOportunidade,
  gerarParcelas,
  indicadores,
  proximoIdUsual,
  totaisMapa,
} from './calculos';
import { CATEGORIAS_GTA, RACAS } from './cadastros-padrao';
import { cotarLinha } from './ponte-calculadora';
import { pesoMedioDaCategoria } from './pesagem';
import { bloqueiosPara, relatorioEhPrevia, type SituacaoCompra } from './status';
import type { AnimalPesado, ItemOportunidade, Oportunidade } from './tipos';
import {
  validarAnimal,
  validarDesembarque,
  validarLinhasContraPesagem,
  validarLinhasGTA,
  validarNumeroPedidoSAP,
} from './validacoes';

const animal = (id: string, peso: number, cat = 'M13-24', carga = 1, idUsual = id): AnimalPesado => ({
  id, mapaId: 'm', idUsual, categoriaGTA: cat, pesoVivoKg: peso, carga, pesadoEm: '', pesadoPor: 'u',
});
const item = (p: Partial<ItemOportunidade>): ItemOportunidade => ({
  id: 'i', categoriaGTA: 'M13-24', raca: 'NE', quantidade: 0, rc: 0.5, ...p,
});

describe('regra das arrobas', () => {
  it('mapa da homologação: 12.046 kg × RC 50% = 6.023 kg → 401,53 @', () => {
    expect(arrobas(12046, 0.5)).toBeCloseTo(401.5333, 4);
    expect(arrobas(12046, 0.5).toFixed(2)).toBe('401.53');
  });
  it('com RC 50% equivale a peso vivo ÷ 30 (mesma base da calculadora)', () => {
    expect(arrobas(360, 0.5)).toBeCloseTo(360 / 30, 12);
  });
  it('totais do mapa ignoram animais excluídos', () => {
    const t = totaisMapa([animal('a', 300), animal('b', 320, 'F05-12', 2), { ...animal('c', 999), excluido: true }], 0.5);
    expect(t.cabecas).toBe(2);
    expect(t.pesoMedio).toBe(310);
    expect(t.totalArrobas).toBeCloseTo(620 * 0.5 / 15, 10);
    expect(t.porCarga.get(2)).toBe(1);
    expect(t.porCategoria.get('M13-24')).toBe(1);
  });
});

describe('oportunidade 1044 (homologação)', () => {
  // números do AgriX: custo total sem SENAR (o AgriX não calculava SENAR)
  const ind = indicadores({
    senarNoCusto: false,
    cabecas: 150,
    totalArrobas: 1658.4,
    valorAnimais: 789996.84,
    comissaoTotal: 31600,
    freteTotal: 826875.13 - 789996.84 - 31600, // 5.278,29: restante = frete (a confirmar)
  });
  it('Peso Médio Arrobas 11,056', () => expect(ind.pesoMedioArrobas.toFixed(3)).toBe('11.056'));
  it('Valor Total da Arroba R$ 498,60', () => expect(ind.valorTotalArroba.toFixed(2)).toBe('498.60'));
  it('custo total real R$ 826.875,13', () => expect(ind.custoTotalReal).toBe(826875.13));
  it('comissão R$ 210,67/cab', () => expect(ind.comissaoPorCabeca.toFixed(2)).toBe('210.67'));
  it('valor por animal R$ 5.266,65', () => expect(ind.valorPorAnimal.toFixed(2)).toBe('5266.65'));
  it('com o SENAR (custo nosso) somado, o custo sobe R$ 1.579,99', () => {
    const c = indicadores({
      cabecas: 150, totalArrobas: 1658.4, valorAnimais: 789996.84, comissaoTotal: 31600,
      freteTotal: 5278.29, senarTotal: 1579.99,
    });
    expect(c.custoTotalReal).toBe(828455.12);
    expect(c.valorTotalArroba.toFixed(2)).toBe('499.55');
  });
  it('Média Valor Negociado pelo total = R$ 476,36', () => expect(ind.mediaValorNegociado.toFixed(2)).toBe('476.36'));
});

describe('linhas, SENAR e recálculo', () => {
  const animais = [animal('a', 300), animal('b', 330), animal('c', 280, 'F05-12')];
  const op: Oportunidade = {
    id: 'o', numero: 1, controle: 'X', fornecedorBP: '114', fazendaId: 'Verde', responsavelTecnicoId: 'r',
    tipoCompra: 'normal', compraNegociada: null, status: 'pesagem_concluida', anexos: [], criadoEm: '', criadoPor: 'u',
    itens: [
      item({ id: '1', quantidade: 2, valorArrobaNegociado: 400 }),
      item({ id: '2', categoriaGTA: 'F05-12', quantidade: 1, valorArrobaNegociado: 380 }),
    ],
  };
  it('usa o peso real do mapa e calcula SENAR 0,20% por linha', () => {
    const l = calcularLinha(op.itens[0], animais);
    expect(l.pesado).toBe(true);
    expect(l.arrobas).toBeCloseTo(630 * 0.5 / 15, 10); // 21 @
    expect(l.valor).toBe(8400);
    expect(l.senar).toBe(16.8);
  });
  it('alterar o valor da @ depois da pesagem recalcula tudo', () => {
    const antes = calcularOportunidade(op, animais).indicadores;
    const depois = calcularOportunidade(
      { ...op, itens: [{ ...op.itens[0], valorArrobaNegociado: 410 }, op.itens[1]] }, animais,
    ).indicadores;
    expect(depois.valorAnimais).toBeGreaterThan(antes.valorAnimais);
    expect(depois.mediaValorNegociado).not.toBe(antes.mediaValorNegociado);
    expect(depois.senarTotal).not.toBe(antes.senarTotal);
  });
  it('valor informado só depois da pesagem também calcula', () => {
    const semValor = calcularOportunidade({ ...op, itens: op.itens.map((i) => ({ ...i, valorArrobaNegociado: undefined })) }, animais);
    expect(semValor.indicadores.valorAnimais).toBe(0);
    expect(calcularOportunidade(op, animais).indicadores.valorAnimais).toBeGreaterThan(0);
  });
  it('antes da pesagem usa o peso estimado', () => {
    const l = calcularLinha(item({ quantidade: 100, pesoMedioEstimadoKg: 330, valorArrobaNegociado: 400 }), []);
    expect(l.pesado).toBe(false);
    expect(l.arrobas).toBeCloseTo(1100, 10);
  });
  it('comissão em R$/@ vira total pela @ da compra', () => {
    expect(indicadores({ cabecas: 10, totalArrobas: 120, valorAnimais: 48000, comissaoPorArroba: 3 }).comissaoTotal).toBe(360);
  });
  it('comissão por cabeça e em % do valor dos animais calculam o total sozinhas', () => {
    expect(indicadores({ cabecas: 150, totalArrobas: 1658.4, valorAnimais: 789996.84, comissaoPorCabeca: 210 }).comissaoTotal).toBe(31500);
    const pct = indicadores({ cabecas: 150, totalArrobas: 1658.4, valorAnimais: 789996.84, comissaoPercentual: 0.02 });
    expect(pct.comissaoTotal).toBe(15799.94);
    expect(pct.comissaoPorCabeca).toBeCloseTo(105.33, 2);
  });
});

describe('ajuste das linhas por carga', () => {
  const pesados = [animal('a', 300, 'M13-24', 1), animal('b', 300, 'M13-24', 1), animal('c', 300, 'M13-24', 2)];
  it('aceita quando a soma bate com os pesados', () => {
    expect(validarLinhasContraPesagem([item({ quantidade: 2, carga: 1 }), item({ quantidade: 1, carga: 2 })], pesados)).toEqual([]);
  });
  it('recusa soma diferente dos pesados', () => {
    expect(validarLinhasContraPesagem([item({ quantidade: 2, carga: 1 })], pesados)).toHaveLength(1);
  });
  it('recusa carga com mais animais que os pesados', () => {
    const e = validarLinhasContraPesagem([item({ quantidade: 3, carga: 1 })], pesados);
    expect(e.some((x) => x.mensagem.includes('só 2 foram pesados'))).toBe(true);
  });
});

describe('mapa de pesagem', () => {
  const existentes = Array.from({ length: 10 }, (_, k) => animal(String(k), 300, 'M13-24', 1, String(100 + k)));
  it('recusa ID usual duplicado', () => {
    expect(validarAnimal({ idUsual: '105', pesoVivoKg: 300, categoriaGTA: 'M13-24' }, existentes, CATEGORIAS_GTA)
      .some((a) => a.tipo === 'id_duplicado' && a.bloqueia)).toBe(true);
  });
  it('alerta peso fora de 100–700 kg e a mais de 25% da média', () => {
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 750, categoriaGTA: 'M13-24' }, existentes, CATEGORIAS_GTA)[0].tipo).toBe('peso_fora_faixa');
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 400, categoriaGTA: 'M13-24' }, existentes, CATEGORIAS_GTA)[0].tipo).toBe('peso_fora_media');
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 360, categoriaGTA: 'M13-24' }, existentes, CATEGORIAS_GTA)).toEqual([]);
  });
  it('a referência é o peso médio da categoria na oportunidade, não a média dos machos', () => {
    // 10 machos de 300 kg pesados; fêmea de 233 kg não alerta pela média deles
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 233, categoriaGTA: 'F05-12' }, existentes, CATEGORIAS_GTA)).toEqual([]);
    // com peso médio de 240 kg informado para a categoria: 233 ok, 320 alerta
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 233, categoriaGTA: 'F05-12' }, existentes, CATEGORIAS_GTA, undefined, 240)).toEqual([]);
    const a = validarAnimal({ idUsual: 'x', pesoVivoKg: 320, categoriaGTA: 'F05-12' }, existentes, CATEGORIAS_GTA, undefined, 240);
    expect(a[0].tipo).toBe('peso_fora_media');
    expect(a[0].mensagem).toContain('peso médio da categoria na oportunidade (240 kg)');
  });
  it('peso médio da categoria vem das linhas, ponderado pela quantidade', () => {
    const op = { itens: [
      item({ categoriaGTA: 'F05-12', quantidade: 30, pesoMedioEstimadoKg: 230 }),
      item({ categoriaGTA: 'F05-12', quantidade: 10, pesoMedioEstimadoKg: 270 }),
      item({ categoriaGTA: 'M13-24', quantidade: 50, pesoMedioEstimadoKg: 390 }),
    ] };
    expect(pesoMedioDaCategoria(op, 'F05-12')).toBe(240);
    expect(pesoMedioDaCategoria(op, 'M00-04')).toBeUndefined();
  });
  it('alerta sexo diferente da categoria', () => {
    expect(validarAnimal({ idUsual: 'x', pesoVivoKg: 300, categoriaGTA: 'F05-12', sexoObservado: 'M' }, existentes, CATEGORIAS_GTA)[0].tipo).toBe('sexo_diferente');
  });
  it('sugere o próximo ID usual', () => {
    expect(proximoIdUsual(existentes)).toBe('110');
    expect(proximoIdUsual([animal('a', 300, 'M13-24', 1, '0099')])).toBe('0100');
  });
});

describe('GTA: sexo × categoria', () => {
  it('recusa 50 machos em FEMEAS 05-12 (erro do AgriX)', () => {
    const e = validarLinhasGTA([{ categoriaGTA: 'F05-12', machos: 50, femeas: 20 }], CATEGORIAS_GTA);
    expect(e.map((x) => x.mensagem)).toContain('A categoria FEMEAS 05-12 só aceita fêmeas.');
  });
  it('recusa fêmeas em MACHOS 13-24', () => {
    expect(validarLinhasGTA([{ categoriaGTA: 'M13-24', machos: 10, femeas: 1 }], CATEGORIAS_GTA)).toHaveLength(1);
  });
  it('aceita a GTA correta', () => {
    expect(validarLinhasGTA([{ categoriaGTA: 'M13-24', machos: 50, femeas: 0 }, { categoriaGTA: 'F05-12', machos: 0, femeas: 20 }], CATEGORIAS_GTA)).toEqual([]);
  });
});

describe('desembarque por categoria da GTA', () => {
  const gta = [{ categoriaGTA: 'M13-24', machos: 50, femeas: 0 }, { categoriaGTA: 'F05-12', machos: 0, femeas: 20 }];
  it('aceita vivos + mortos + faltantes = GTA', () => {
    expect(validarDesembarque([
      { categoriaGTA: 'M13-24', vivos: 49, mortos: 1, faltantes: 0 },
      { categoriaGTA: 'F05-12', vivos: 20, mortos: 0, faltantes: 0 },
    ], gta, CATEGORIAS_GTA)).toEqual([]);
  });
  it('recusa quando a soma não bate', () => {
    const e = validarDesembarque([
      { categoriaGTA: 'M13-24', vivos: 50, mortos: 1, faltantes: 0 },
      { categoriaGTA: 'F05-12', vivos: 20, mortos: 0, faltantes: 0 },
    ], gta, CATEGORIAS_GTA);
    expect(e).toHaveLength(1);
    expect(e[0].mensagem).toContain('a GTA tem 50');
  });
  it('recusa categoria que não está na GTA', () => {
    expect(validarDesembarque([
      { categoriaGTA: 'M13-24', vivos: 50, mortos: 0, faltantes: 0 },
      { categoriaGTA: 'F05-12', vivos: 20, mortos: 0, faltantes: 0 },
      { categoriaGTA: 'M25-36', vivos: 1, mortos: 0, faltantes: 0 },
    ], gta, CATEGORIAS_GTA)).toHaveLength(1);
  });
});

describe('pedido SAP e status', () => {
  it('nº do pedido SAP: 10 dígitos começando com 45', () => {
    expect(validarNumeroPedidoSAP('4500099983')).toEqual([]);
    expect(validarNumeroPedidoSAP('450009998')).toHaveLength(1);
    expect(validarNumeroPedidoSAP('5500099983')).toHaveLength(1);
  });
  const ok: SituacaoCompra = {
    temAnimaisPesados: true, pesagemConcluida: true, linhasConferemComPesagem: true, todasLinhasComValor: true,
    acimaDoMaximo: false, aprovadoPeloGestor: false, temGTAVinculada: true, numeroPedidoSAP: '4500099983', desembarqueConcluido: true,
  };
  it('não marca Compra Negociada com linhas ≠ pesados', () => {
    expect(bloqueiosPara('linhas_ajustadas', 'compra_negociada', { ...ok, linhasConferemComPesagem: false })).toHaveLength(1);
  });
  it('valor acima do máximo exige o Gestor', () => {
    expect(bloqueiosPara('compra_negociada', 'negociacao_aprovada', { ...ok, acimaDoMaximo: true })).toHaveLength(1);
    expect(bloqueiosPara('compra_negociada', 'negociacao_aprovada', { ...ok, acimaDoMaximo: true, aprovadoPeloGestor: true })).toEqual([]);
  });
  it('não finaliza sem nº SAP e sem desembarque', () => {
    expect(bloqueiosPara('desembarque_concluido', 'compra_finalizada', { ...ok, numeroPedidoSAP: undefined, desembarqueConcluido: false })).toHaveLength(2);
    expect(bloqueiosPara('desembarque_concluido', 'compra_finalizada', ok)).toEqual([]);
  });
  it('não pula etapas', () => {
    expect(bloqueiosPara('oportunidade_aberta', 'compra_negociada', ok).length).toBeGreaterThan(0);
  });
  it('relatório é prévia até finalizar', () => {
    expect(relatorioEhPrevia('desembarque_concluido')).toBe(true);
    expect(relatorioEhPrevia('compra_finalizada')).toBe(false);
  });
});

describe('ligação com a calculadora', () => {
  const cat = CATEGORIAS_GTA.find((c) => c.codigo === 'M13-24')!;
  const nelore = RACAS.find((r) => r.codigo === 'NE')!;
  const angus = RACAS.find((r) => r.codigo === 'AN')!;
  const p = { fazendaId: 'Verde', precoB3: 345.5, comissaoPorArroba: 3, distanciaKm: 480, cabecasPorCarreta: 22 };
  it('MACHOS + NELORE → Macho Nelore com o mesmo valor máximo da calculadora', () => {
    const c = cotarLinha(BASE_PADRAO, item({ valorArrobaNegociado: 300 }), 12, cat, nelore, p);
    expect(c.categoria).toBe('Macho Nelore');
    expect(c.valorMaximo).toBe(c.resultado!.valorMax);
  });
  it('Angus usa o ágio de 15% da premissa; castrado vira categoria "Angus"', () => {
    const c = cotarLinha(BASE_PADRAO, item({ castrado: true }), 12, cat, angus, p);
    expect(c.categoria).toBe('Angus');
    expect(c.resultado!.agio).toBe(0.15);
  });
  it('pagando exatamente o máximo, a margem (sem juros) fica na meta', () => {
    const base = cotarLinha(BASE_PADRAO, item({}), 12, cat, nelore, p);
    const c = cotarLinha(BASE_PADRAO, item({ valorArrobaNegociado: base.valorMaximo! }), 12, cat, nelore, p);
    expect(c.acimaDoMaximo).toBe(false);
    // só difere da meta pelo arredondamento do valor máximo (R$ 1/@)
    expect(Math.abs(c.margemComNegociado! - base.resultado!.margem)).toBeLessThan(0.005);
    // sem juros: maior que a margem líquida do simulador (que desconta os juros)
    expect(c.margemComNegociado!).toBeGreaterThan(base.resultado!.margemLiq);
  });
  it('margem também pelo R$/@ de referência; menor preço → margem maior', () => {
    const c = cotarLinha(BASE_PADRAO, item({ valorArrobaReferencia: 280, valorArrobaNegociado: 300 }), 12, cat, nelore, p);
    expect(c.margemComReferencia!).toBeGreaterThan(c.margemComNegociado!);
    expect(cotarLinha(BASE_PADRAO, item({}), 12, cat, nelore, p).margemComReferencia).toBeNull();
  });
  it('acima do máximo sinaliza para o Gestor', () => {
    const base = cotarLinha(BASE_PADRAO, item({}), 12, cat, nelore, p);
    expect(cotarLinha(BASE_PADRAO, item({ valorArrobaNegociado: base.valorMaximo! + 1 }), 12, cat, nelore, p).acimaDoMaximo).toBe(true);
  });
});

describe('parcelas pela condição de pagamento', () => {
  it('30/60/90 dias, centavos na última', () => {
    const p = gerarParcelas(1000, [30, 60, 90], '2026-12-13');
    expect(p.map((x) => x.vencimento)).toEqual(['2027-01-12', '2027-02-11', '2027-03-13']);
    expect(p.map((x) => x.valor)).toEqual([333.33, 333.33, 333.34]);
  });
});
