import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { diasEntre } from '../../../src/dominio/compra/datas';
import { diaSemana } from '../../../src/dominio/venda/dia-embarque';
import { contaLote, somarAcertos, type Acerto, type ContaLote, type Embarque, type Lote } from '../../../src/dominio/venda/plataforma';
import { desdeOInicio, INICIO } from '../../../src/dominio/venda/inicio';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { fazendaDoMultbovinos, nomeFazenda, type DadosVenda } from '../dados';
import { fFazenda, fDia, fMes, useFiltros, type Filtro } from '../filtros';
import { Duplo, Numeros } from '../ui';

interface Linha { id: string; nome: string; animal: string; fazenda?: string; data: string; cabecas: number; pesoKg?: number; frigorifico?: string; pesoInicialKg?: number; pesoEngordaKg?: number; dias?: number; gpd?: number; gpdEngorda?: number; acerto?: Acerto; l?: Lote; c?: ContaLote }

const sinal = (n: number, casas = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n), casas)}`;
export const textoDiasDe = (n: number) => (n === 0 ? 'No dia planejado' : `${num(Math.abs(n), 0)} ${Math.abs(n) === 1 ? 'dia' : 'dias'} ${n < 0 ? 'antes' : 'depois'}`);
const nada = <span className="apagado">—</span>;

const COLUNAS: Coluna<Linha>[] = [
  { id: 'nome', titulo: 'Lote', texto: (x) => x.nome, celula: (x) => <Duplo forte a={x.l ? <Link to={`/lotes/${x.l.id}`}>{x.nome}</Link> : x.nome} b={x.animal} /> },
  { id: 'fazenda', titulo: 'Fazenda', texto: (x) => nomeFazenda(x.fazenda), visivel: false },
  { id: 'data', titulo: 'Embarque', texto: (x) => x.data, celula: (x) => <Duplo a={dataBR(x.data)} b={diaSemana(x.data)} /> },
  { id: 'plano', titulo: 'Data planejada', texto: (x) => x.c?.plano.data ?? '', celula: (x) => (x.c ? <Duplo a={dataBR(x.c.plano.data)} b={textoDiasDe(diasEntre(x.c.plano.data, x.data))} /> : <span className="apagado">Sem plano no site</span>) },
  { id: 'cab', titulo: 'Cabeças', numero: true, texto: (x) => num(x.cabecas, 0), celula: (x) => <Duplo a={num(x.cabecas, 0)} b={x.c?.plano.cabecas && `plano ${num(x.c.plano.cabecas, 0)}`} /> },
  { id: 'peso', titulo: 'Peso embarque kg', numero: true, texto: (x) => num(x.pesoKg, 1), celula: (x) => <Duplo a={num(x.pesoKg, 1)} b={x.c && x.pesoKg && `plano ${num(x.c.plano.pesoKg, 1)} (${sinal(x.pesoKg - x.c.plano.pesoKg, 1)})`} /> },
  { id: 'gpd', titulo: 'GPD kg/dia', numero: true, texto: (x) => num(x.gpd, 3), celula: (x) => (x.gpd ? <Duplo a={num(x.gpd, 3)} b={x.c?.plano.gpd && `plano ${num(x.c.plano.gpd, 3)}`} /> : nada) },
  { id: 'gpde', titulo: 'GPD engorda', numero: true, texto: (x) => num(x.gpdEngorda, 3), celula: (x) => (x.gpdEngorda ? <Duplo a={num(x.gpdEngorda, 3)} b={x.l && `plano ${num(x.l.engordaGmd, 3)}`} /> : nada) },
  { id: 'acerto', titulo: 'Acerto R$', numero: true, texto: (x) => (x.acerto ? num(x.acerto.liquido, 2) : 'A acertar'), celula: (x) => (x.acerto ? <Duplo a={brl(x.acerto.liquido)} b={`${brl(x.acerto.liquido / x.acerto.arrobas)}/@${x.acerto.animais < x.cabecas ? `, ${num(x.acerto.animais, 0)} de ${num(x.cabecas, 0)} animais` : ''}`} /> : <span className="apagado">A acertar</span>) },
  { id: 'rc', titulo: 'RC %', numero: true, texto: (x) => (x.acerto?.pesoVivoKg ? num((x.acerto.carcacaKg / x.acerto.pesoVivoKg) * 100, 2) : '—'), visivel: false },
  { id: 'bruto', titulo: 'Valor bruto R$', numero: true, texto: (x) => (x.acerto ? num(x.acerto.bruto, 2) : '—'), visivel: false },
  { id: 'desconto', titulo: 'Desconto R$', numero: true, texto: (x) => (x.acerto ? num(x.acerto.desconto, 2) : '—'), visivel: false },
  { id: 'documento', titulo: 'Documento', texto: (x) => x.acerto?.documento ?? '—', visivel: false },
  { id: 'dias', titulo: 'Dias na fazenda', numero: true, texto: (x) => num(x.dias, 0), visivel: false },
  { id: 'inicial', titulo: 'Peso recepção kg', numero: true, texto: (x) => num(x.pesoInicialKg, 1), visivel: false },
  { id: 'engorda', titulo: 'Peso entrada engorda kg', numero: true, texto: (x) => num(x.pesoEngordaKg, 1), visivel: false },
  { id: 'frigorifico', titulo: 'Frigorífico', texto: (x) => x.frigorifico ?? '—', celula: (x) => <Duplo a={x.frigorifico ?? '—'} b={x.l?.frigorifico && x.l.frigorifico !== x.frigorifico && `plano ${x.l.frigorifico}`} /> },
];
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês do embarque', (x) => x.data), fDia('Dia do embarque', (x) => x.data), fFazenda((x) => x.fazenda),
  { id: 'frigorifico', r: 'Frigorífico', de: (x) => [x.frigorifico], sem: 'Sem informação' }, { id: 'lote', r: 'Lote', de: (x) => [x.nome] },
];

/** Um embarque por lote e dia, do Multbovinos, ao lado do que estava planejado. */
export function Embarcados({ d }: { d: DadosVenda }) {
  const linhas = useMemo(() => {
    const donos = new Map(d.lotes.flatMap((l) => (l.embarques ?? []).map((e) => [e.id, l] as const)));
    const doMb = desdeOInicio(d.embarques).map((e): Linha => { const l = donos.get(e.id); return { ...e, nome: e.lote, animal: `${e.sexo} ${e.raca}`, fazenda: l?.fazenda ?? fazendaDoMultbovinos(e), l, c: l && contaLote(l, d.travas) }; });
    return doMb.sort((a, b) => b.data.localeCompare(a.data) || a.nome.localeCompare(b.nome));
  }, [d]);
  const { filtradas, barra } = useFiltros('embarcados', linhas, FILTROS);
  const media = (f: (x: Linha) => number | undefined) => { const v = filtradas.filter((x) => f(x)); const q = v.reduce((s, x) => s + x.cabecas, 0); return q ? v.reduce((s, x) => s + f(x)! * x.cabecas, 0) / q : undefined; };
  const acertado = somarAcertos(filtradas.flatMap((x) => (x.acerto ? [{ acerto: x.acerto } as Embarque] : [])));
  const aAcertar = filtradas.filter((x) => !x.acerto).length;
  const comPlano = filtradas.filter((x) => x.c);
  const noPrazo = comPlano.filter((x) => Math.abs(diasEntre(x.c!.plano.data, x.data)) <= 7).length;
  return <>
    {barra}
    <section className="painel">
      {filtradas.length > 0 && <Numeros itens={[
        ['Cabeças embarcadas', num(filtradas.reduce((s, x) => s + x.cabecas, 0), 0), `${filtradas.length} ${filtradas.length === 1 ? 'embarque' : 'embarques'}`],
        ['Peso médio', `${num(media((x) => x.pesoKg), 1)} kg`],
        ['GPD médio', `${num(media((x) => x.gpd), 3)}`, 'kg por dia, da recepção ao embarque'],
        ['GPD na engorda', `${num(media((x) => x.gpdEngorda), 3)}`, 'kg por dia, da entrada ao embarque'],
        ['Acerto', acertado ? brl(acertado.liquido) : '—', aAcertar ? `${aAcertar} ${aAcertar === 1 ? 'embarque' : 'embarques'} a acertar` : 'tudo acertado'],
        ['Perto do planejado', comPlano.length ? `${noPrazo} de ${comPlano.length}` : '—', comPlano.length ? 'até 7 dias da data' : 'nenhum tinha plano no site'],
      ]} />}
      <TabelaPaginada titulo="Embarques" linhas={filtradas} colunas={COLUNAS} chave={(x) => x.id} nomeExportacao="embarques" buscaPlaceholder="Lote ou frigorífico" vazio={linhas.length ? 'Nenhum embarque com estes filtros.' : `Nenhum embarque desde ${dataBR(INICIO)}. Eles entram aqui quando o Multbovinos registrar a venda.`} />
    </section>
  </>;
}

/** Na tela do lote: o que estava planejado e o que aconteceu. */
export function PlanejadoRealizado({ l, c }: { l: Lote; c: ContaLote }) {
  const es = l.embarques ?? [];
  if (!es.length) return null;
  const q = es.reduce((s, e) => s + e.cabecas, 0);
  const m = (f: 'gpd' | 'pesoKg' | 'gpdEngorda') => { const v = es.filter((e) => e[f]); const n = v.reduce((s, e) => s + e.cabecas, 0); return n ? v.reduce((s, e) => s + e[f]! * e.cabecas, 0) / n : undefined; };
  const data = es.at(-1)!.data, peso = m('pesoKg'), gpd = m('gpd'), gpdE = m('gpdEngorda');
  const a = somarAcertos(es);
  const dif = (a?: number, b?: number, casas = 0) => (a != null && b != null ? sinal(a - b, casas) : '—');
  const linhas: [string, string, string, string][] = [
    ['Data', `${dataBR(c.plano.data)}, ${diaSemana(c.plano.data)}`, `${dataBR(data)}, ${diaSemana(data)}`, textoDiasDe(diasEntre(c.plano.data, data))],
    ['Cabeças', num(c.plano.cabecas, 0), num(q, 0), dif(q, c.plano.cabecas)],
    ['Peso médio (kg)', num(c.plano.pesoKg, 1), num(peso, 1), dif(peso, c.plano.pesoKg, 1)],
    ['GPD total (kg/dia)', num(c.plano.gpd, 3), num(gpd, 3), dif(gpd, c.plano.gpd, 3)],
    ['GPD na engorda (kg/dia)', num(l.engordaGmd, 3), num(gpdE, 3), dif(gpdE, l.engordaGmd, 3)],
    ...(a ? [
      ['RC (%)', num(l.rc * 100, 2), num((a.carcacaKg / a.pesoVivoKg) * 100, 2), dif((a.carcacaKg / a.pesoVivoKg) * 100, l.rc * 100, 2)],
      ['Arrobas por cabeça', num(c.arrobasPorCabeca), num(a.arrobas / a.animais), dif(a.arrobas / a.animais, c.arrobasPorCabeca, 2)],
      ['Preço líquido (R$/@)', brl(c.preco), brl(a.liquido / a.arrobas), dif(a.liquido / a.arrobas, c.preco, 2)],
    ] as [string, string, string, string][] : []),
    ['Frigorífico', l.frigorifico ?? '—', [...new Set(es.flatMap((e) => e.frigorifico ?? []))].join(', ') || '—', ''],
  ];
  return <section className="painel" data-campo="realizado">
    <h2>Planejado e realizado</h2>
    <p className="sub">{l.embarcadoEm ? 'Embarque registrado no Multbovinos.' : `Embarque parcial: ${num(q, 0)} cabeças já saíram e o lote continua na fazenda.`}</p>
    <div className="tabela-rolagem"><table><thead><tr><th /><th className="n">Planejado</th><th className="n">Realizado</th><th className="n">Diferença</th></tr></thead>
      <tbody>{linhas.map(([r, a, b, x]) => <tr key={r}><td>{r}</td><td className="n">{a}</td><td className="n"><strong>{b}</strong></td><td className="n">{x}</td></tr>)}</tbody></table></div>
  </section>;
}
