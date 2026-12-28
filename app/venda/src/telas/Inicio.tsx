import { useState } from 'react';
import { Link } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { importarPlanilha } from '../../../src/dados/venda';
import { comEscolhas, inicioFeito, montarInicio, INICIO, type CargaInicial } from '../../../src/dominio/venda/inicio';
import { lerPlanilha } from '../../../src/dominio/venda/planilha';
import { normalizarLote } from '../../../src/dominio/venda/plataforma';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { dataBR, num } from '../../../src/ui/formato';
import { fazendaDoMultbovinos, mesCurto, type DadosVenda } from '../dados';
import { Erros, Escolha, Numeros } from '../ui';

/** Planilha de planejamento: entra uma vez só, para começar. */
export function Inicio({ d, Arquivo }: { d: DadosVenda; Arquivo: (p: { texto: string; aoLer: (f: File) => Promise<void> }) => React.ReactNode }) {
  const u = useUsuario();
  const [c, setC] = useState<CargaInicial>();
  const [escolhas, setEscolhas] = useState<Record<string, string | undefined>>({});
  const [erros, setErros] = useState<string[]>([]);
  const [gravando, setGravando] = useState(false);

  if (inicioFeito(d.travas, d.gravadas)) return (
    <section className="painel"><h2>Carga inicial</h2>
      <p className="ok" role="status">Carga inicial feita. A planilha não é mais usada: compras novas chegam pelo aplicativo de compra, e os lotes, pelo Multbovinos.</p>
      <div className="botoes"><Link className="btn-sec" to="/lotes">Ver lotes</Link><Link className="btn-sec" to="/travas">Ver travas</Link></div>
    </section>);

  async function ler(f: File) {
    setErros([]); setC(undefined);
    try {
      if (!d.lotesMb.length) throw new Error('Atualize primeiro os lotes do Multbovinos: são eles que valem.');
      const r = lerPlanilha(await lerExcel(f));
      if (!r.travas.length || !r.lotes.length) throw new Error('Não achei as abas BOI FIXADO e Planejamento e execução neste arquivo.');
      const x = montarInicio(r, d.lotesMb, fazendaDoMultbovinos);
      setEscolhas(Object.fromEntries(x.semLote.map((s) => [s.posicao.id, s.sugestao])));
      setC(x);
    } catch (x) { setErros(errosDe(x)); }
  }
  async function gravar() {
    setGravando(true); setErros([]);
    try {
      const x = comEscolhas(c!, escolhas);
      // lote que alguém já cadastrou aqui continua como está
      const ja = new Set(d.gravados.filter((l) => !l.embarcadoEm).map((l) => normalizarLote(l.nome)));
      await importarPlanilha(banco, u, { ...x, lotes: x.lotes.filter((l) => !ja.has(l.nome)) });
    } catch (x) { setErros(errosDe(x)); }
    setGravando(false);
  }
  const meses = c ? [...c.travas.reduce((m, t) => m.set(t.mesVencimento, (m.get(t.mesVencimento) ?? 0) + t.contratos), new Map<string, number>())].sort() : [];
  const nomes = d.lotesMb.map((m) => ({ id: m.nome, nome: `${m.nome} (${m.retrato.cabecas} cab.)` }));

  return (
    <section className="painel">
      <h2>Carga inicial pela planilha</h2>
      <p className="sub">Usada uma vez só, para começar. Entram os lotes que estão hoje no Multbovinos e as travas com contratos em aberto que terminam de {dataBR(INICIO)} em diante. Nada é gravado antes de você conferir.</p>
      <Arquivo texto="Escolher planilha" aoLer={ler} />
      <Erros e={erros} />
      {c && <><h3>O que vai entrar</h3>
        <Numeros itens={[
          ['Lotes', num(c.lotes.length, 0), `plano da planilha; ${c.pelaCalculadora.length} pela calculadora`],
          ['Travas em aberto', num(c.travas.length, 0), `${num(c.travas.reduce((s, t) => s + t.contratos, 0), 0)} contratos`],
          ['Compras', num(c.posicoes.length + c.semLote.filter((s) => escolhas[s.posicao.id]).length, 0), 'dos lotes atuais'],
        ]} />
        <h3>Contratos em aberto por vencimento</h3>
        <p className="sub">{meses.map(([m, q]) => `${mesCurto(m)}: ${num(q, 0)}`).join(' · ')}</p>
        {c.semLote.length > 0 && <><h3>Compras sem lote na planilha</h3>
          <p className="sub">Escolha o lote finalidade de cada uma. Sem lote, a compra fica de fora para não contar os mesmos animais duas vezes.</p>
          <div className="grade-campos">{c.semLote.map(({ posicao: p }) => <Escolha key={p.id} r={`${p.pedido ?? p.fornecedor} · ${p.cabecas} cab. ${p.sexo} ${p.raca}`} v={escolhas[p.id]} vazio="Deixar de fora" m={(v) => setEscolhas({ ...escolhas, [p.id]: v || undefined })} op={nomes} />)}</div></>}
        {c.travasSemLote.length > 0 && <details><summary>{c.travasSemLote.length} travas em aberto sem lote no Multbovinos</summary><ul>{c.travasSemLote.map((t) => <li key={t.id}>{t.contraparte}, {mesCurto(t.mesVencimento)}, {num(t.contratos, 0)} contratos: {t.lote ?? 'sem lote'}{t.pedido ? `, pedido ${t.pedido}` : ''}</li>)}</ul></details>}
        {c.pelaCalculadora.length > 0 && <details><summary>{c.pelaCalculadora.length} lotes seguem com a calculadora</summary><p className="sub">Estão no Multbovinos, mas já embarcaram na planilha ou não têm plano completo nela: {c.pelaCalculadora.join(', ')}.</p></details>}
        <p className="sub">Ficam de fora {c.ficaramDeFora.travasEncerradas} travas já encerradas e {c.ficaramDeFora.comprasAntigas} compras já vendidas ou de lotes que saíram.</p>
        <div className="acoes-rodape"><button type="button" className="btn" disabled={gravando} onClick={() => void gravar()}>Gravar carga inicial</button><button type="button" className="btn-sec" onClick={() => setC(undefined)}>Cancelar</button></div>
      </>}
    </section>
  );
}
