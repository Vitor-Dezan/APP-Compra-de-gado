/**
 * Relatório de fechamento da compra. Monta as seções uma vez só; a tela, o PDF
 * e o Excel mostram os mesmos dados.
 */
import { animaisAtivos, arrobas } from './calculos';
import { cabecasDaCarreta } from './carretas';
import { dataLocal } from './datas';
import { totaisDesembarque } from './gta';
import { resumoNegociacao } from './negociacao';
import { rcDaCategoria, resumoPesagem } from './pesagem';
import { relatorioEhPrevia, ROTULO_STATUS } from './status';
import type { AnimalPesado, Desembarque, GTA, MapaPesagem, Negociacao, Oportunidade } from './tipos';
import type { ErroValidacao } from './validacoes';
import { visaoOportunidade } from './visao-oportunidade';

export interface DadosCompra {
  op: Oportunidade;
  neg?: Negociacao;
  mapa?: MapaPesagem;
  animais: AnimalPesado[];
  gtas: GTA[];
  desembarques: Desembarque[];
}

/** Descrições dos cadastros (o código nunca aparece). */
export interface Nomes {
  bp: (n?: string) => string;
  fazenda: (id?: string) => string;
  categoria: (c: string) => string;
  raca: (c: string) => string;
  condicao?: string;
  forma?: string;
}

/**
 * O que falta para finalizar. Lista vazia = pode finalizar. O desembarque não
 * entra: é a conferência da chegada, feita depois da compra.
 */
export function pendenciasFechamento(c: DadosCompra): ErroValidacao[] {
  const p: ErroValidacao[] = [];
  const rota = `/oportunidades/${c.op.id}/negociacao`;
  if (!c.neg?.aprovadaEm) p.push({ mensagem: 'Finalizar a negociação.', rota, aba: 'Resumo' });
  if (!c.gtas.length) p.push({ mensagem: 'Lançar a GTA de compra.', rota, aba: 'GTAs' });
  if (!c.op.numeroPedidoSAP) p.push({ mensagem: 'Informar o nº do pedido SAP.', campo: 'numeroPedidoSAP' });
  return p;
}

/** Quantas GTAs da compra já foram conferidas na chegada. */
export function chegada(c: Pick<DadosCompra, 'gtas' | 'desembarques'>): { recebidas: number; total: number } {
  return { recebidas: c.gtas.filter((g) => c.desembarques.some((d) => d.gtaId === g.id)).length, total: c.gtas.length };
}

export type Formato = 'int' | 'num1' | 'num2' | 'num3' | 'brl' | 'pct';
export type Celula = string | { n: number | null | undefined; f: Formato };
const c = (f: Formato) => (n: number | null | undefined): Celula => ({ n, f });
const int = c('int');
const num1 = c('num1');
const num2 = c('num2');
const num3 = c('num3');
const brl = c('brl');
const pct = c('pct');

export interface Secao {
  titulo: string;
  pares?: [string, Celula][];
  tabela?: { cabecalho: string[]; linhas: Celula[][]; total?: Celula[] };
  /** lista longa (animais): na tela aparece paginada/recolhida */
  anexo?: boolean;
}

export interface Fechamento {
  titulo: string;
  previa: boolean;
  secoes: Secao[];
}

const dataBR = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
/** carimbos são UTC: mostra a data local */
const carimboBR = (iso?: string) => (iso ? dataBR(dataLocal(iso)) : '—');
const lista = (v: string[]) => [...new Set(v)].join(', ') || '—';

export function montarFechamento(d: DadosCompra, nomes: Nomes): Fechamento {
  const { op, neg, animais, gtas, desembarques } = d;
  const v = visaoOportunidade(op, animais);
  const r = resumoNegociacao(op, v, animais);
  const ativos = animaisAtivos(animais).sort((a, b) => a.pesadoEm.localeCompare(b.pesadoEm));
  const pes = resumoPesagem(op, animais);
  const carretas = neg?.carretas ?? [];
  const pesagem = d.mapa?.concluidoEm ?? ativos.at(-1)?.pesadoEm;

  const secoes: Secao[] = [
    {
      titulo: 'Compra',
      pares: [
        ['Oportunidade', String(op.numero)],
        ['Status', ROTULO_STATUS[op.status]],
        ['Pedido SAP', op.numeroPedidoSAP ?? '—'],
        ['GTA', lista(gtas.map((g) => `${g.numeroGTA} (série ${g.serie})`))],
        ['Fazenda', nomes.fazenda(op.fazendaId)],
        ['Data da oportunidade', carimboBR(op.criadoEm)],
        ['Data da pesagem', carimboBR(pesagem)],
        ['Data do embarque', dataBR(neg?.dataEmbarque)],
        ['Data do desembarque', lista(desembarques.map((x) => carimboBR(x.criadoEm)))],
      ],
    },
    {
      titulo: 'Partes e condições',
      pares: [
        ['Fornecedor', nomes.bp(op.fornecedorBP)],
        ['Corretor', nomes.bp(op.corretorBP)],
        ['Transportador', nomes.bp(op.transportadorBP)],
        ['Condição de pagamento', nomes.condicao ?? '—'],
        ['Forma de pagamento', nomes.forma ?? '—'],
        ['Tipo da compra', op.tipoCompra === 'boitel' ? 'Boitel' : 'Compra'],
      ],
    },
    {
      titulo: 'Linhas da compra',
      tabela: {
        cabecalho: ['Categoria', 'Raça', 'Carga', 'Cab.', 'RC', 'Peso médio kg', 'Total @', 'R$/@', 'Valor', 'SENAR'],
        linhas: r.linhas.map((l, k) => [
          nomes.categoria(l.categoriaGTA), nomes.raca(l.raca), l.carga == null ? '—' : String(l.carga), int(l.quantidade), pct(op.itens[k].rc),
          num1(l.pesoMedioKg), num2(l.arrobas), brl(l.valorArroba), brl(l.valor), brl(l.senar),
        ]),
        total: ['Total', '', '', int(r.quantidade), '', num1(r.pesoMedioInicialKg), num2(r.totalArrobas), brl(r.precoArroba), brl(r.valorTotal), brl(r.senarTotal)],
      },
    },
    {
      titulo: 'Pesagem na origem',
      pares: [
        ['Cabeças pesadas', int(pes.cabecas)],
        ['Peso vivo total (kg)', num1(pes.pesoVivoTotal)],
        ['Peso vivo médio (kg)', num1(pes.pesoMedio)],
        ['Total de Arrobas', num2(pes.totalArrobas)],
        ['Peso Médio Arrobas', num3(pes.pesoMedioArrobas)],
      ],
    },
    {
      titulo: 'Valores',
      pares: [
        ['Valor dos animais', brl(r.valorTotal)],
        ['SENAR (0,20%)', brl(r.senarTotal)],
        ['Comissão total', brl(r.comissaoTotal)],
        ['Comissão por cabeça', brl(r.comissaoPorCabeca)],
        ['Frete total', brl(r.freteTotal)],
        ['Frete por cabeça', brl(r.fretePorCabeca)],
        ['Frete por @', brl(r.fretePorArroba)],
        ['Nº de cargas', int(carretas.length || r.cargas)],
        ['Outros custos', brl(r.outrosCustos)],
        ['Custo total real', brl(r.custoTotalReal)],
        ['Média Valor Negociado (R$/@)', brl(r.precoArroba)],
        ['Valor Total da Arroba (R$/@)', brl(r.valorTotalArroba)],
      ],
    },
    {
      titulo: 'Cotação × realizado',
      tabela: {
        cabecalho: ['Categoria', 'Raça', '@ média', 'Máx. calculadora', 'Negociado', 'Diferença', 'Meta', 'Margem s/ juros'],
        linhas: v.linhas.map((l, k) => {
          const neg1 = op.itens[k].valorArrobaNegociado;
          const max = l.cotacao.valorMaximo;
          return [
            nomes.categoria(op.itens[k].categoriaGTA), nomes.raca(op.itens[k].raca), num2(l.arrobaCalculadora), brl(max), brl(neg1),
            brl(max != null && neg1 != null ? neg1 - max : null), pct(l.cotacao.resultado?.margem), pct(l.cotacao.margemComNegociado),
          ];
        }),
      },
    },
  ];

  if (gtas.length && !desembarques.length) {
    secoes.push({ titulo: 'Desembarque', pares: [['Situação', 'Aguardando a chegada na fazenda']] });
  } else if (gtas.length) {
    const t = totaisDesembarque(gtas, desembarques);
    const soma = (f: (x: (typeof t)[number]) => number) => int(t.reduce((s, x) => s + f(x), 0));
    secoes.push({
      titulo: 'Desembarque',
      tabela: {
        cabecalho: ['Categoria', 'Na GTA', 'Vivos', 'Mortos', 'Faltantes', 'Excedentes'],
        linhas: t.map((x) => [nomes.categoria(x.categoriaGTA), int(x.naGTA), int(x.vivos), int(x.mortos), int(x.faltantes), int(x.excedentes)]),
        total: ['Total', soma((x) => x.naGTA), soma((x) => x.vivos), soma((x) => x.mortos), soma((x) => x.faltantes), soma((x) => x.excedentes)],
      },
    });
  }
  if (carretas.length) {
    secoes.push({
      titulo: 'Carretas',
      tabela: {
        cabecalho: ['Carreta', 'Placa', 'Motorista', 'Categorias', 'Cab.'],
        linhas: carretas.map((x) => [
          String(x.numero), x.placa ?? '—', x.motorista ?? '—',
          x.linhas.map((l) => `${nomes.categoria(l.categoriaGTA)}: ${l.quantidade}`).join(' · '), int(cabecasDaCarreta(x)),
        ]),
      },
    });
  }
  if (ativos.length) {
    secoes.push({
      titulo: 'Resumo da pesagem por carga',
      tabela: {
        cabecalho: ['Carga', 'Categoria', 'Cab.', 'Peso total kg', 'Peso médio kg', 'Total @'],
        linhas: pes.grupos.map((g) => [String(g.carga), nomes.categoria(g.categoriaGTA), int(g.cabecas), num1(g.pesoVivoTotal), num1(g.pesoMedio), num2(g.arrobas)]),
      },
    }, {
      titulo: 'Animais',
      anexo: true,
      tabela: {
        cabecalho: ['ID usual', 'Categoria', 'Peso kg', '@', 'Carga'],
        linhas: ativos.map((a) => [
          a.idUsual, nomes.categoria(a.categoriaGTA), num1(a.pesoVivoKg), num2(arrobas(a.pesoVivoKg, rcDaCategoria(op, a.categoriaGTA))), String(a.carga),
        ]),
      },
    });
  }
  return { titulo: `Fechamento da compra nº ${op.numero}`, previa: relatorioEhPrevia(op.status), secoes };
}
