import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { ajustesDasTravas, mesesDoCaixa, type Ajuste } from '../../../src/dominio/venda/caixa';
import { codigoB3 } from '../../../src/dominio/venda/derivativo';
import { diaSemana } from '../../../src/dominio/venda/dia-embarque';
import { contaLote, nomeFerramenta, nomesDeLote, normalizarLote, textoLotes, type Lote } from '../../../src/dominio/venda/plataforma';
import { fazendaDaTrava, mesCurto, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Duplo, Tipo, Titulo } from '../ui';

interface Linha { l: Lote; c: ReturnType<typeof contaLote>; ajustes: Ajuste[] }
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês do recebimento', ({ c }) => c.dataRecebimento), fFazenda(({ l }) => l.fazenda), fTipo(({ c }) => c.travas.map((t) => t.ferramenta)),
  { id: 'frigorifico', r: 'Frigorífico', de: ({ l }) => [l.frigorifico], sem: 'A definir' },
];
const soma = <T,>(v: T[], f: (x: T) => number | undefined) => v.reduce((s, x) => s + (f(x) ?? 0), 0);
const valorDe = ({ l, c }: Linha) => l.acerto ?? c.faturamento;
const Valor = ({ v }: { v?: number }) => <span className={v && v < 0 ? 'negativo' : ''}>{v ? brl(v) : '—'}</span>;
const fazendaCurta = (f?: string) => (f === 'JB' ? 'Jotabasso' : f ?? '—');

const EMBARQUES: Coluna<Linha>[] = [
  { id: 'embarque', titulo: 'Embarque', texto: ({ c }) => c.dataEmbarque, celula: ({ c }) => <Duplo forte a={dataBR(c.dataEmbarque)} b={diaSemana(c.dataEmbarque)} /> },
  { id: 'lote', titulo: 'Lote', texto: ({ l }) => l.nome, celula: ({ l }) => <Duplo a={<Link to={`/lotes/${l.id}`}>{l.nome}</Link>} b={fazendaCurta(l.fazenda)} /> },
  { id: 'situacao', titulo: 'Situação', texto: ({ l }) => (l.embarcadoEm ? 'Embarcado' : 'Programado') },
  { id: 'cabecas', titulo: 'Cabeças', numero: true, texto: ({ c }) => num(c.cabecasVenda, 0), celula: ({ c }) => <Duplo a={num(c.cabecasVenda, 0)} b={`${num(c.arrobas, 0)} @`} /> },
  { id: 'ov', titulo: 'OV', texto: ({ l }) => l.ov ?? '—' },
  { id: 'frigorifico', titulo: 'Frigorífico', texto: ({ l }) => l.frigorifico ?? 'A definir' },
  { id: 'recebe', titulo: 'Recebe em', texto: ({ c }) => c.dataRecebimento, celula: ({ c }) => <Duplo forte a={dataBR(c.dataRecebimento)} b={diaSemana(c.dataRecebimento)} /> },
  { id: 'valor', titulo: 'Valor da venda', numero: true, texto: (x) => (valorDe(x) == null ? 'Sem preço' : brl(valorDe(x))), celula: (x) => <Duplo a={valorDe(x) == null ? 'Sem preço' : brl(valorDe(x))} b={x.l.acerto != null ? 'acerto' : x.c.preco != null && `${brl(x.c.preco)}/@`} /> },
  { id: 'ajuste', titulo: 'Ajuste da trava', numero: true, texto: (x) => { const v = soma(x.ajustes, (a) => a.valor); return v ? brl(v) : '—'; }, celula: (x) => <Valor v={soma(x.ajustes, (a) => a.valor)} /> },
];
const AJUSTES: Coluna<Ajuste>[] = [
  { id: 'data', titulo: 'No caixa em', texto: (a) => a.data, celula: (a) => <Duplo forte a={dataBR(a.data)} b={diaSemana(a.data)} /> },
  { id: 'lote', titulo: 'Lote', texto: (a) => a.lote ?? (textoLotes(a.trava) || 'Sem lote'), celula: (a) => <Link to={`/travas/${a.trava.id}`}>{a.lote ?? (textoLotes(a.trava) || 'Sem lote')}</Link> },
  { id: 'trava', titulo: 'Trava', texto: (a) => `${nomeFerramenta(a.trava.ferramenta)} ${a.trava.contraparte}`, celula: (a) => <Duplo a={<Tipo f={a.trava.ferramenta} />} b={a.trava.contraparte || '—'} /> },
  { id: 'embarque', titulo: 'Embarque', texto: (a) => a.embarque ?? '—', celula: (a) => (a.embarque ? dataBR(a.embarque) : '—') },
  { id: 'sai', titulo: 'Trava sai em', texto: (a) => a.execucao, celula: (a) => <Duplo a={dataBR(a.execucao)} b={`vence ${mesCurto(a.trava.mesVencimento)}`} /> },
  { id: 'contratos', titulo: 'Contratos', numero: true, texto: (a) => num(a.contratos, Number.isInteger(a.contratos) ? 0 : 1) },
  { id: 'travado', titulo: 'Travado a', numero: true, texto: (a) => brl(a.trava.valorTravado) },
  { id: 'preco', titulo: 'Preço de saída', numero: true, texto: (a) => (a.preco == null ? 'Sem preço' : brl(a.preco)), celula: (a) => <Duplo a={a.preco == null ? 'Sem preço' : brl(a.preco)} b={a.previsto ? `${codigoB3(a.trava.mesVencimento)}${a.pregao ? ` em ${dataBR(a.pregao).slice(0, 5)}` : ''}` : 'executado'} /> },
  { id: 'valor', titulo: 'Ajuste', numero: true, texto: (a) => (a.valor == null ? '—' : brl(a.valor)), celula: (a) => <Duplo forte a={<Valor v={a.valor} />} b={a.previsto ? 'previsto' : 'lançado'} /> },
];

/** Quanto entra por mês: as vendas, no prazo do frigorífico, e os ajustes das travas, no dia útil seguinte à saída. */
export default function Caixa({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const atual = d.hoje.slice(0, 7);
  const [aberto, setAberto] = useState<string>();
  const todos = useMemo(() => ajustesDasTravas(d.travas, d.lotes, d.embarques, d.fechamentos, d.hoje), [d]);
  const linhas = useMemo(() => {
    const doLote = new Map<string | undefined, Ajuste[]>();
    for (const a of todos) doLote.set(a.lote, [...(doLote.get(a.lote) ?? []), a]);
    return d.lotes.map((l): Linha => ({ l, c: contaLote(l, d.travas), ajustes: doLote.get(normalizarLote(l.nome)) ?? [] })).filter(({ c }) => c.dataRecebimento.slice(0, 7) >= atual)
      .sort((a, b) => a.c.dataEmbarque.localeCompare(b.c.dataEmbarque) || a.l.nome.localeCompare(b.l.nome, 'pt-BR', { numeric: true }));
  }, [d, atual, todos]);
  const { filtradas, barra, aceita } = useFiltros('caixa', linhas, FILTROS);
  // o ajuste segue os mesmos filtros; o mês dele é o do dinheiro do ajuste, não o da venda
  const frigorificoDe = useMemo(() => new Map(d.lotes.map((l) => [normalizarLote(l.nome), l.frigorifico])), [d.lotes]);
  const ajustes = todos.filter((a) => a.data.slice(0, 7) >= atual && aceita('mes', a.data.slice(0, 7)) && aceita('fazenda', fazendaDaTrava(d, a.trava)) && aceita('tipo', a.trava.ferramenta)
    && (a.lote ? [a.lote] : nomesDeLote(a.trava.lote)).concat(a.lote || a.trava.lote ? [] : ['']).some((n) => aceita('frigorifico', frigorificoDe.get(n))));
  const meses = mesesDoCaixa(filtradas.map(({ l }) => l), d.travas, ajustes, atual).filter((m) => aceita('mes', m.mes));
  const teto = Math.max(1, ...meses.map((m) => m.vendas));
  const vendas = soma(meses, (m) => m.vendas), totalAjustes = soma(meses, (m) => m.ajustes), semPreco = soma(meses, (m) => m.lotesSemPreco);
  const mes = meses.some((m) => m.mes === aberto) ? aberto : undefined;
  const embarques = mes ? filtradas.filter(({ c }) => c.dataRecebimento.startsWith(mes)) : filtradas;
  const doMes = ajustes.filter((a) => (!mes || a.data.startsWith(mes)) && a.valor !== 0);
  const semB3 = ajustes.filter((a) => a.valor == null).length;
  const pregao = d.fechamentos.at(-1)?.id;
  const quando = mes ? ` em ${mesCurto(mes)}` : '';
  return (
    <>
      <Titulo titulo="Caixa" sub={`${brl(vendas)} previstos a partir de ${mesCurto(atual)}`} />
      {barra}
      <section className="painel">
        <h2>Recebimento por mês</h2>
        <p className="sub">Clique no mês para ver só os embarques e os ajustes dele.{pregao && ` Ajuste das travas abertas calculado pelo pregão fechado em ${dataBR(pregao)}.`}</p>
        <div className="tabela-rolagem"><table className="tabela-caixa">
          <thead><tr><th>Mês</th><th aria-hidden="true" /><th className="n">Vendas</th><th className="n">Ajuste das travas</th><th className="n">Lotes sem preço</th></tr></thead>
          <tbody>{meses.map((m) => <tr key={m.mes} className={mes === m.mes ? 'escolhido' : ''}>
            <td><button type="button" className="link" aria-pressed={mes === m.mes} onClick={() => setAberto(mes === m.mes ? undefined : m.mes)}>{mesCurto(m.mes)}</button></td>
            <td className="barra" aria-hidden="true">{m.vendas > 0 && <i style={{ width: `${(m.vendas / teto) * 100}%` }} />}</td>
            <td className="n">{m.vendas ? brl(m.vendas) : '—'}</td><td className={'n' + (m.ajustes < 0 ? ' ruim' : '')}>{m.ajustes ? brl(m.ajustes) : '—'}</td><td className="n">{m.lotesSemPreco || '—'}</td>
          </tr>)}</tbody>
          <tfoot><tr><th>Total</th><td aria-hidden="true" /><td className="n">{brl(vendas)}</td><td className={'n' + (totalAjustes < 0 ? ' ruim' : '')}>{totalAjustes ? brl(totalAjustes) : '—'}</td><td className="n">{semPreco || '—'}</td></tr></tfoot>
        </table></div>
        <p className="sub">A venda usa o acerto do frigorífico; sem ele, o preço do lote ou o preço travado. O preço travado já conta com o ajuste: não some as duas colunas.</p>
      </section>
      <section className="painel">
        {mes && <p className="sub">Só os que pagam em {mesCurto(mes)}. <button type="button" className="link" onClick={() => setAberto(undefined)}>Ver todos os meses</button></p>}
        <TabelaPaginada key={'e' + mes} titulo={`Embarques e recebimentos${quando}`} linhas={embarques} colunas={EMBARQUES} chave={({ l }) => l.id} aoAbrir={({ l }) => ir(`/lotes/${l.id}`)} nomeExportacao="caixa-embarques" buscaPlaceholder="Lote, OV ou frigorífico" vazio="Nenhum embarque para receber." />
      </section>
      <section className="painel">
        <p className="sub">A trava aberta sai no dia do embarque ou, se vencer antes, no vencimento. O dinheiro entra ou sai no dia útil seguinte (D+1).{semB3 > 0 && ` ${semB3 === 1 ? 'Uma trava está' : `${semB3} estão`} sem preço da B3 e fora da soma.`}</p>
        <TabelaPaginada key={'a' + mes} titulo={`Ajustes das travas${quando}`} linhas={doMes} colunas={AJUSTES} chave={(a) => a.id} aoAbrir={(a) => ir(`/travas/${a.trava.id}`)} nomeExportacao="caixa-ajustes" buscaPlaceholder="Lote ou banco" vazio="Nenhum ajuste de trava." />
      </section>
    </>
  );
}
