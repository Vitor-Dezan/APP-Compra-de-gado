import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { mesesDoCaixa } from '../../../src/dominio/venda/caixa';
import { diaSemana } from '../../../src/dominio/venda/dia-embarque';
import { contaLote, type Lote } from '../../../src/dominio/venda/plataforma';
import { mesCurto, type DadosVenda } from '../dados';
import { fFazenda, fMes, fTipo, useFiltros, type Filtro } from '../filtros';
import { Duplo, Titulo } from '../ui';

interface Linha { l: Lote; c: ReturnType<typeof contaLote> }
const FILTROS: Filtro<Linha>[] = [
  fMes('Mês do recebimento', ({ c }) => c.dataRecebimento), fFazenda(({ l }) => l.fazenda), fTipo(({ c }) => c.travas.map((t) => t.ferramenta)),
  { id: 'frigorifico', r: 'Frigorífico', de: ({ l }) => [l.frigorifico], sem: 'A definir' },
];
const soma = <T,>(v: T[], f: (x: T) => number | undefined) => v.reduce((s, x) => s + (f(x) ?? 0), 0);
const valorDe = ({ l, c }: Linha) => l.acerto ?? c.faturamento;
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
];
/** Quanto entra por mês: as vendas, no prazo do frigorífico. */
export default function Caixa({ d }: { d: DadosVenda }) {
  const ir = useNavigate();
  const atual = d.hoje.slice(0, 7);
  const [aberto, setAberto] = useState<string>();
  const linhas = useMemo(() => d.lotes.map((l): Linha => ({ l, c: contaLote(l, d.travas) })).filter(({ c }) => c.dataRecebimento.slice(0, 7) >= atual)
    .sort((a, b) => a.c.dataEmbarque.localeCompare(b.c.dataEmbarque) || a.l.nome.localeCompare(b.l.nome, 'pt-BR', { numeric: true })), [d, atual]);
  const { filtradas, barra, aceita } = useFiltros('caixa', linhas, FILTROS);
  const meses = mesesDoCaixa(filtradas.map(({ l }) => l), d.travas, atual).filter((m) => aceita('mes', m.mes));
  const teto = Math.max(1, ...meses.map((m) => m.vendas));
  const vendas = soma(meses, (m) => m.vendas), semPreco = soma(meses, (m) => m.lotesSemPreco);
  const mes = meses.some((m) => m.mes === aberto) ? aberto : undefined;
  const embarques = mes ? filtradas.filter(({ c }) => c.dataRecebimento.startsWith(mes)) : filtradas;
  const quando = mes ? ` em ${mesCurto(mes)}` : '';
  return (
    <>
      <Titulo titulo="Caixa" sub={`${brl(vendas)} previstos a partir de ${mesCurto(atual)}`} />
      {barra}
      <section className="painel">
        <h2>Recebimento por mês</h2>
        <p className="sub">Clique no mês para ver só os embarques dele. A venda usa o acerto do frigorífico; sem ele, o preço do lote ou o preço travado. Lote sem preço não entra na soma.</p>
        <div className="tabela-rolagem"><table className="tabela-caixa">
          <thead><tr><th>Mês</th><th aria-hidden="true" /><th className="n">Vendas</th><th className="n">Lotes sem preço</th></tr></thead>
          <tbody>{meses.map((m) => <tr key={m.mes} className={mes === m.mes ? 'escolhido' : ''}>
            <td><button type="button" className="link" aria-pressed={mes === m.mes} onClick={() => setAberto(mes === m.mes ? undefined : m.mes)}>{mesCurto(m.mes)}</button></td>
            <td className="barra" aria-hidden="true">{m.vendas > 0 && <i style={{ width: `${(m.vendas / teto) * 100}%` }} />}</td>
            <td className="n">{m.vendas ? brl(m.vendas) : '—'}</td><td className="n">{m.lotesSemPreco || '—'}</td>
          </tr>)}</tbody>
          <tfoot><tr><th>Total</th><td aria-hidden="true" /><td className="n">{brl(vendas)}</td><td className="n">{semPreco || '—'}</td></tr></tfoot>
        </table></div>
      </section>
      <section className="painel">
        {mes && <p className="sub">Só os que pagam em {mesCurto(mes)}. <button type="button" className="link" onClick={() => setAberto(undefined)}>Ver todos os meses</button></p>}
        <TabelaPaginada key={'e' + mes} titulo={`Embarques e recebimentos${quando}`} linhas={embarques} colunas={EMBARQUES} chave={({ l }) => l.id} aoAbrir={({ l }) => ir(`/lotes/${l.id}`)} nomeExportacao="caixa-embarques" buscaPlaceholder="Lote, OV ou frigorífico" vazio="Nenhum embarque para receber." />
      </section>
    </>
  );
}
