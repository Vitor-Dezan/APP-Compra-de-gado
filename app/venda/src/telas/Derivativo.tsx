import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { contaLote, contratosAbertos, nomesDeLote, situacaoTrava, textoLotes, normalizarLote, type Trava } from '../../../src/dominio/venda/plataforma';
import { acumular, ajusteFence, codigoB3, ehAcumulador, ehFenceKI, fechamentoDe, fimDaTrava, precoFence, pregoesSemFechamento, type DiaAcumulado } from '../../../src/dominio/venda/derivativo';
import { ARROBAS_POR_CONTRATO, resultadoNDF, vencimentoTrava } from '../../../src/dominio/venda/trava';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { fazendaDaTrava, mesCurto, nomeFazenda, type DadosVenda } from '../dados';
import { Duplo, Numeros } from '../ui';

const EFEITO: Record<DiaAcumulado['efeito'], string> = { dobra: 'Dobra', simples: 'Uma porção', zero: 'Não fixou', falta: 'Sem fechamento da B3', espera: 'Aguardando o fechamento' };

const PORCOES = ['não fixa nada', 'uma porção por dia', 'dobra todos os dias'];
const arrobas = (contratos: number) => num(contratos * ARROBAS_POR_CONTRATO, 0);

/** Último fechamento da B3 dos meses com trava em aberto. */
export function FechamentoDoDia({ d }: { d: DadosVenda }) {
  const f = d.fechamentos.at(-1);
  if (!f) return null;
  const meses = [...new Set(d.travas.filter((t) => contratosAbertos(t) > 0 || t.acumulando).map((t) => t.mesVencimento))].filter((m) => f.contratos[codigoB3(m)]).sort();
  if (!meses.length) return null;
  return (
    <section className="painel">
      <h2>Fechamento da B3 de {dataBR(f.id)}</h2>
      <div className="tabela-rolagem"><table>
        <thead><tr><th>Contrato</th><th className="n">Ajuste</th><th className="n">Último negócio</th><th className="n">Mínima</th><th className="n">Máxima</th></tr></thead>
        <tbody>{meses.map((m) => { const p = f.contratos[codigoB3(m)]; return <tr key={m}><td>{mesCurto(m)} ({codigoB3(m)})</td>{[p.ajuste, p.ultimo, p.minimo, p.maximo].map((x, k) => <td key={k} className="n">{x ? brl(x) : '—'}</td>)}</tr>; })}</tbody>
      </table></div>
    </section>
  );
}

/** A conta diária do acumulador ou da fence com KI. */
export function AcompanhaDerivativo({ d, t }: { d: DadosVenda; t: Trava }) {
  if (ehAcumulador(t)) return <Acumulador d={d} t={t} />;
  if (ehFenceKI(t)) return <Fence d={d} t={t} />;
  if (t.ferramenta === 'acumulador' || t.ferramenta === 'knockin')
    return <section className="painel"><h2>Conta com o fechamento da B3</h2><p className="info">{t.ferramenta === 'acumulador' ? 'Preencha o gatilho, o preço de fixação e os contratos' : 'Preencha a call e a barreira'} para o sistema fazer a conta de cada dia.</p></section>;
  return null;
}

function Acumulador({ d, t }: { d: DadosVenda; t: Trava }) {
  const [todos, setTodos] = useState(false);
  const a = acumular(t, d.fechamentos, d.hoje);
  const nomes = nomesDeLote(t.lote);
  const lotes = d.lotes.filter((l) => !l.embarcadoEm && nomes.includes(normalizarLote(l.nome)));
  const boi = lotes.reduce((s, l) => s + contaLote(l).contratos, 0);
  const dias = [...a.dias].reverse();
  return (
    <section className="painel">
      <h2>Acumulador dia a dia</h2>
      <p className="sub">{a.codigo}, de {dataBR(t.inicio ?? t.data)} a {dataBR(fimDaTrava(t))}: {num(a.pregoes, 0)} pregões, sem fins de semana e feriados. Tudo o que fixar sai a {brl(t.valorTravado)}/@. O volume final só é conhecido no último pregão.</p>
      <Numeros itens={[
        ['Contratado', `${arrobas(t.contratos)} @`, `${num(t.contratos, 1)} contratos`],
        ['Porção por pregão', `${num(a.porcao * ARROBAS_POR_CONTRATO, 2)} @`, t.porDia ? 'informada na trava' : `${arrobas(t.contratos)} @ ÷ ${num(a.pregoes, 0)} pregões`],
        ['Fixado até hoje', `${num(a.contratos, 1)} contratos`, `${arrobas(a.contratos)} @`],
        [a.saldo < 0 ? 'Acima do contratado' : 'Saldo a fixar', `${num(Math.abs(a.saldo), 1)} contratos`, `${arrobas(Math.abs(a.saldo))} @`],
        ['Pregões', `${num(a.pregoes - a.restam, 0)} de ${num(a.pregoes, 0)}`, a.correndo ? `${a.restam === 1 ? "falta" : "faltam"} ${num(a.restam, 0)}` : 'terminou'],
        ['Dias com dobra', num(a.dobra, 0), `acima de ${brl(t.valorTravado)}`],
        ['Dias com uma porção', num(a.simples, 0), `até ${brl(t.valorTravado)}`],
        ['Dias sem fixar', num(a.zero, 0), `em ${brl(t.gatilho)} ou abaixo`],
      ]} />
      {a.correndo && <><h3>Previsão até o vencimento</h3>
        {a.previsao ? <><p className="sub">Repete o preço de {dataBR(a.previsao.data)}, {brl(a.previsao.preco)}, {a.futuros === 1 ? "no pregão que falta" : `nos ${num(a.futuros, 0)} pregões que faltam`}: {PORCOES[a.previsao.porcoes]}. Muda a cada fechamento da B3.</p>
          <Numeros itens={[
            ['Fixado no fim', `${num(a.previsao.contratos, 1)} contratos`, `${arrobas(a.previsao.contratos)} @`],
            [a.previsao.saldo < 0 ? 'Acima do contratado' : 'Ficaria sem fixar', `${num(Math.abs(a.previsao.saldo), 1)} contratos`, `${arrobas(Math.abs(a.previsao.saldo))} @`],
            ['Se não fixar mais', `${num(a.contratos, 1)} contratos`, `fechando em ${brl(t.gatilho)} ou abaixo`],
            ['Se dobrar em todos', `${num(a.podeChegar, 1)} contratos`, `${arrobas(a.podeChegar)} @`],
          ]} /></> : <p className="sub">Aparece quando chegar o primeiro fechamento de {a.codigo}.</p>}</>}
      {lotes.length > 0 && a.podeChegar > boi && <p className="avaliacao atencao"><b>● Confira o gado:</b> o acumulador pode chegar a {num(a.podeChegar, 1)} contratos e {lotes.length === 1 ? `o lote ${lotes[0].nome} tem` : 'os lotes têm'} {num(boi, 1)} a vender.</p>}
      {a.faltam.length > 0 && <p className="avaliacao atencao"><b>● Falta o fechamento da B3</b> de {a.faltam.slice(0, 5).map((x) => dataBR(x)).join(', ')}{a.faltam.length > 5 ? ` e mais ${a.faltam.length - 5} dias` : ''}. Estes dias ainda não estão na conta. Entram quando a busca trouxer.</p>}
      {dias.length > 0 ? <div className="tabela-rolagem"><table>
        <thead><tr><th>Pregão</th><th className="n">{t.fechamento === 'ultimo' ? 'Último negócio' : 'Ajuste'}</th><th>Resultado do dia</th><th className="n">@ do dia</th><th className="n">Total (@)</th><th className="n">Total (contratos)</th></tr></thead>
        <tbody>{dias.slice(0, todos ? undefined : 10).map((x) => <tr key={x.data}><td>{dataBR(x.data)}</td><td className="n">{x.preco ? brl(x.preco) : '—'}</td><td>{EFEITO[x.efeito]}</td><td className="n">{num(x.contratos * ARROBAS_POR_CONTRATO, 2)}</td><td className="n">{num(x.total * ARROBAS_POR_CONTRATO, 2)}</td><td className="n">{num(x.total, 2)}</td></tr>)}</tbody>
      </table></div> : <p>O primeiro pregão é a partir de {dataBR(t.inicio ?? t.data)}.</p>}
      {dias.length > 10 && <button type="button" className="btn-sec" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Mostrar os ${dias.length} pregões`}</button>}
    </section>
  );
}

function Fence({ d, t }: { d: DadosVenda; t: Trava }) {
  const codigo = codigoB3(t.mesVencimento);
  const fim = fimDaTrava(t);
  const dias = d.fechamentos.filter((f) => f.id >= t.data && f.id <= fim && f.contratos[codigo]);
  const ultimo = dias.at(-1);
  const p = ultimo && fechamentoDe(t, ultimo.contratos[codigo]);
  const tocou = !!t.tocouEm || !!t.tocouBarreira;
  const maxima = Math.max(0, ...dias.map((f) => f.contratos[codigo].maximo ?? f.contratos[codigo].ultimo ?? 0));
  const faltam = pregoesSemFechamento(t, d.fechamentos, d.hoje);
  const ajuste = p != null ? ajusteFence(t, p, tocou) : 0;
  return (
    <section className="painel">
      <h2>Fence com KI dia a dia</h2>
      <p className={'avaliacao ' + (tocou ? 'atencao' : 'bom')}><b>{tocou ? '● Barreira tocada' : '✓ Barreira não tocada'}{t.tocouEm ? ` em ${dataBR(t.tocouEm)}` : ''}.</b> {tocou ? `O preço máximo é ${brl(t.call)}/@ até o fim, mesmo se o mercado recuar. A put de ${brl(t.valorTravado)}/@ continua valendo.` : `O mínimo é ${brl(t.valorTravado)}/@ e a alta está livre enquanto ${codigo} não chegar em ${brl(t.barreira)}.`}</p>
      <Numeros itens={[
        ['Mínimo (put)', `${brl(t.valorTravado)}/@`],
        ['Máximo (call)', tocou ? `${brl(t.call)}/@` : 'sem teto', tocou ? undefined : `${brl(t.call)} se tocar a barreira`],
        ['Maior preço do período', maxima ? `${brl(maxima)}/@` : '—', maxima && !tocou ? `faltam ${brl(t.barreira! - maxima)} para a barreira` : undefined],
        ['Mercado', p != null ? `${brl(p)}/@` : '—', ultimo && `fechamento de ${dataBR(ultimo.id)}`],
        ['Se terminasse hoje', p != null ? `${brl(precoFence(t, p, tocou))}/@` : '—', p != null ? `ajuste de ${brl(ajuste * contratosAbertos(t) * ARROBAS_POR_CONTRATO)}` : 'sem fechamento da B3 ainda'],
      ]} />
      {faltam.length > 0 && <p className="avaliacao atencao"><b>● Falta o fechamento da B3</b> de {faltam.slice(0, 5).map((x) => dataBR(x)).join(', ')}{faltam.length > 5 ? ` e mais ${faltam.length - 5} dias` : ''}. Ali a barreira ainda não foi conferida.</p>}
    </section>
  );
}

interface LinhaAcumulador { t: Trava; fazenda?: string; a: ReturnType<typeof acumular>; abertos: number; ajuste?: number; situacao: string }
const contratosEArrobas = (n: number) => <Duplo a={num(n, 1)} b={`${arrobas(n)} @`} />;
const saldo = (n?: number) => (n == null ? '—' : <Duplo a={num(Math.abs(n), 1)} b={n < 0 ? 'acima' : 'sem fixar'} />);
const COLUNAS_ACUMULADOR: Coluna<LinhaAcumulador>[] = [
  { id: 'lote', titulo: 'Lote', texto: ({ t }) => textoLotes(t) || t.pedido || '—', celula: ({ t }) => <Duplo forte a={textoLotes(t) || t.pedido || '—'} b={t.contraparte} /> },
  { id: 'banco', titulo: 'Banco', texto: ({ t }) => t.contraparte, visivel: false },
  { id: 'fazenda', titulo: 'Fazenda', texto: ({ fazenda }) => nomeFazenda(fazenda), visivel: false },
  { id: 'data', titulo: 'Contratado em', texto: ({ t }) => t.data, celula: ({ t }) => dataBR(t.data), visivel: false },
  { id: 'venc', titulo: 'Vence', texto: ({ t }) => t.mesVencimento, celula: ({ t, a }) => <Duplo a={mesCurto(t.mesVencimento)} b={a.codigo} /> },
  { id: 'fixacao', titulo: 'Fixação', numero: true, texto: ({ t }) => brl(t.valorTravado), celula: ({ t }) => <Duplo a={brl(t.valorTravado)} b={`gatilho ${brl(t.gatilho)}`} /> },
  { id: 'contratado', titulo: 'Contratado', numero: true, texto: ({ t }) => num(t.contratos, 1), celula: ({ t }) => contratosEArrobas(t.contratos) },
  { id: 'porcao', titulo: 'Porção (@/pregão)', numero: true, texto: ({ a }) => num(a.porcao * ARROBAS_POR_CONTRATO, 2), visivel: false },
  { id: 'pregoes', titulo: 'Pregões', numero: true, texto: ({ a }) => `${num(a.pregoes - a.restam, 0)} de ${num(a.pregoes, 0)}`, celula: ({ a }) => <Duplo a={`${num(a.pregoes - a.restam, 0)} de ${num(a.pregoes, 0)}`} b={a.restam ? `${a.restam === 1 ? 'falta' : 'faltam'} ${num(a.restam, 0)}` : 'terminou'} /> },
  { id: 'dobra', titulo: 'Dias com dobra', numero: true, texto: ({ a }) => num(a.dobra, 0), visivel: false },
  { id: 'simples', titulo: 'Dias com uma porção', numero: true, texto: ({ a }) => num(a.simples, 0), visivel: false },
  { id: 'zero', titulo: 'Dias sem fixar', numero: true, texto: ({ a }) => num(a.zero, 0), visivel: false },
  { id: 'fixado', titulo: 'Fixado até hoje', numero: true, texto: ({ a }) => num(a.contratos, 1), celula: ({ a }) => contratosEArrobas(a.contratos) },
  { id: 'previsto', titulo: 'Previsto no fim', numero: true, texto: ({ a }) => (a.previsao ? num(a.previsao.contratos, 1) : '—'), celula: ({ a }) => (a.previsao ? contratosEArrobas(a.previsao.contratos) : '—') },
  { id: 'saldo', titulo: 'Saldo previsto', numero: true, texto: ({ a }) => (a.previsao ? num(a.previsao.saldo, 1) : '—'), celula: ({ a }) => saldo(a.previsao?.saldo) },
  { id: 'abertos', titulo: 'Em aberto', numero: true, texto: ({ abertos }) => num(abertos, 1), visivel: false },
  { id: 'ajuste', titulo: 'Ajuste a mercado', numero: true, texto: ({ ajuste }) => (ajuste == null ? '—' : brl(ajuste)), celula: ({ ajuste }) => (ajuste == null ? '—' : <span className={ajuste < 0 ? 'negativo' : 'positivo'}>{brl(ajuste)}</span>) },
  { id: 'situacao', titulo: 'Situação', texto: (l) => l.situacao, visivel: false },
];

/** Relatório da página inicial: cada acumulador em aberto, com o que já fixou e o previsto até o vencimento. */
export function RelatorioAcumuladores({ d, fazenda }: { d: DadosVenda; fazenda?: string }) {
  const ir = useNavigate();
  const abertas = d.travas.filter((t) => t.ferramenta === 'acumulador' && (t.acumulando || contratosAbertos(t) > 0) && (!fazenda || fazendaDaTrava(d, t) === fazenda));
  if (!abertas.length) return null;
  const linhas = abertas.filter(ehAcumulador).map((t): LinhaAcumulador => {
    const a = acumular(t, d.fechamentos, d.hoje), abertos = contratosAbertos(t);
    return { t, a, abertos, fazenda: fazendaDaTrava(d, t), situacao: situacaoTrava(t, d.hoje), ajuste: a.previsao && resultadoNDF(t.valorTravado, a.previsao.preco, abertos) };
  }).sort((x, y) => vencimentoTrava(x.t.mesVencimento).localeCompare(vencimentoTrava(y.t.mesVencimento)) || (x.t.lote ?? '').localeCompare(y.t.lote ?? '', 'pt-BR', { numeric: true }));
  const semDados = abertas.filter((t) => !ehAcumulador(t));
  const soma = (f: (l: LinhaAcumulador) => number | undefined) => linhas.reduce((s, l) => s + (f(l) ?? 0), 0);
  const contratado = soma((l) => l.t.contratos), fixado = soma((l) => l.a.contratos), previsto = soma((l) => l.a.previsao?.contratos ?? l.a.contratos), ajuste = soma((l) => l.ajuste);
  const ultimo = linhas.map((l) => l.a.previsao?.data ?? '').sort().at(-1);
  const faltam = new Set(linhas.flatMap((l) => l.a.faltam)).size;
  const total = (n: number): [string, string] => [`${num(n, 1)} contratos`, `${arrobas(n)} @`];
  return (
    <section className="painel">
      <h2>Acumuladores</h2>
      <p className="sub">{ultimo ? `Com o fechamento da B3 de ${dataBR(ultimo)}. A previsão repete esse preço nos pregões que faltam.` : 'Aguardando o fechamento da B3.'}</p>
      {linhas.length > 0 && <>
        <Numeros itens={[
          ['Contratado', ...total(contratado)], ['Fixado até hoje', ...total(fixado)], ['Previsto no fim', ...total(previsto)],
          [previsto > contratado ? 'Acima do contratado' : 'Ficaria sem fixar', ...total(Math.abs(previsto - contratado))],
          ['Ajuste a mercado', ultimo ? brl(ajuste) : '—', ajuste < 0 ? 'a pagar, se liquidasse agora' : 'a receber, se liquidasse agora'],
        ]} />
        {faltam > 0 && <p className="avaliacao atencao"><b>● Falta o fechamento da B3</b> de {num(faltam, 0)} {faltam === 1 ? 'dia' : 'dias'}. O fixado está menor do que o real.</p>}
        <TabelaPaginada titulo="Acumuladores em aberto" linhas={linhas} colunas={COLUNAS_ACUMULADOR} chave={({ t }) => t.id} aoAbrir={({ t }) => ir(`/travas/${t.id}`)} nomeExportacao="acumuladores" buscaPlaceholder="Lote ou banco" />
      </>}
      {semDados.length > 0 && <p className="info">Sem gatilho, fora da conta: {semDados.map((t, k) => <span key={t.id}>{k > 0 && ', '}<Link to={`/travas/${t.id}`}>{textoLotes(t) || t.contraparte}</Link></span>)}.</p>}
    </section>
  );
}
