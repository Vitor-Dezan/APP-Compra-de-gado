import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { custosPorGrupo, necessidades, pendencias } from '../../../src/dominio/orcamento/plano';
import { gadoPorMes } from '../../../src/dominio/orcamento/precos';
import { FAZENDAS_ORCAMENTO, type FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { BASE_PADRAO } from '../../../src/dominio/precificacao/motor';
import { num } from '../../../src/ui/formato';
import { Escolha, Numeros, Texto, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, MESES, SITUACAO, useOrcamento } from '../estado';

const mil = (v: number) => (v ? num(v / 1000, 0) : '—');
const mi = (v: number) => `R$ ${num(v / 1e6, 2)} mi`;
const ABA: Record<string, string> = { precos: 'Preços', desempenho: 'Desempenho', protocolos: 'Protocolos', dietas: 'Dietas', insumos: 'Insumos', aplicacoes: 'Aplicações' };

/** Custos diretos do ano por grupo e mês, e o que falta preencher. */
export default function Resumo() {
  const { o, edita, mudar, oficial, excluir } = useOrcamento();
  const [fazenda, setFazenda] = useState('');
  const lista = useMemo(() => necessidades(o), [o]);
  const falta = useMemo(() => pendencias(o), [o]);
  const grupos = custosPorGrupo(lista.filter((n) => !fazenda || n.fazenda === fazenda)).filter((g) => g.total || g.semPreco);
  const total = grupos.reduce((s, g) => s + g.total, 0);
  const gado = gadoPorMes(o, BASE_PADRAO, fazenda ? [fazenda as FazendaOrcamento] : FAZENDAS_ORCAMENTO);
  const direto = MESES.map((_, i) => grupos.reduce((s, g) => s + g.meses[i], 0));
  const semMes = total - direto.reduce((s, v) => s + v, 0);
  const somar = (v: number[]) => v.reduce((s, x) => s + x, 0);
  const caixa: [string, number[]][] = [['Venda do gado', gado.map((g) => g.faturamento)], ['Compra do gado', gado.map((g) => -g.compra)], ['Frete e comissão', gado.map((g) => -g.frete - g.comissao)], ['Custos diretos', direto.map((v) => -v)]];
  const sobra = MESES.map((_, i) => caixa.reduce((s, [, v]) => s + v[i], 0));
  const areas = o.areas.filter((a) => !fazenda || a.fazenda === fazenda);
  const de = (id: string) => grupos.find((g) => g.grupo === id)?.total ?? 0;
  return (
    <>
      <Titulo titulo={`Orçamento ${o.ano}`} sub={`${o.nome}, ${SITUACAO[o.situacao]}`} acoes={edita && <><button type="button" className="link" onClick={excluir}>Excluir rascunho</button><button type="button" className="btn" onClick={oficial}>Tornar oficial</button></>} />
      <div className="barra-filtros">
        <Escolha r="Fazenda" v={fazenda} m={setFazenda} vazio="Todas" op={FAZENDAS} />
        {edita && <Texto r="Nome da versão" v={o.nome} m={(x) => mudar({ nome: x ?? '' })} />}
      </div>
      <section className="painel">
        <h2>Entradas e saídas</h2>
        <p className="sub">Em R$ mil, no mês em que o gado é vendido, comprado ou alimentado. Não é o lucro: faltam os custos fixos, a mortalidade e o valor do gado que fica no estoque.</p>
        <div className="tabela-rolagem"><table className="tabela-orcamento">
          <thead><tr><th>R$ mil</th>{MESES.map((m) => <th key={m} className="n">{m}</th>)}<th className="n">Sem mês</th><th className="n">Ano</th></tr></thead>
          <tbody>{caixa.map(([nome, v]) => { const sem = nome === 'Custos diretos' ? -semMes : 0; return <tr key={nome}><th>{nome}</th>{v.map((x, i) => <td key={i} className="n">{mil(x)}</td>)}<td className="n">{mil(sem)}</td><td className="n">{mil(somar(v) + sem)}</td></tr>; })}
            <tr className="total"><th>Saldo</th>{sobra.map((x, i) => <td key={i} className={'n' + (x < 0 ? ' negativo' : '')}>{mil(x)}</td>)}<td className="n">{mil(-semMes)}</td><td className="n">{mil(somar(sobra) - semMes)}</td></tr></tbody>
        </table></div>
      </section>
      <section className="painel">
        <h2>Custos diretos lançados</h2>
        <p className="sub">Em R$ mil. Saem das abas de dietas, desempenho, aplicações e protocolos.</p>
        <Numeros itens={[['Total do ano', mi(total)], ['Alimentação', mi(de('alimento'))], ['Adubação e defensivos', mi(de('fertilizante') + de('herbicida') + de('inseticida') + de('defensivo') + de('servico'))], ['Medicamento e manejo', mi(de('medicamento') + de('manejo'))], ['Pastos e talhões', `${num(areas.reduce((s, a) => s + a.ha, 0), 0)} ha`, `${areas.length} áreas`]]} />
        <div className="tabela-rolagem"><table className="tabela-orcamento">
          <thead><tr><th>R$ mil</th>{MESES.map((m) => <th key={m} className="n">{m}</th>)}<th className="n">Sem mês</th><th className="n">Ano</th></tr></thead>
          <tbody>{grupos.map((g) => <tr key={g.grupo}><th>{g.nome}</th>{g.meses.map((v, i) => <td key={i} className="n">{mil(v)}</td>)}<td className="n">{mil(g.semMes)}</td><td className="n">{g.total ? mil(g.total) : 'Sem preço'}</td></tr>)}
            <tr className="total"><th>Total</th>{MESES.map((m, i) => <td key={m} className="n">{mil(grupos.reduce((s, g) => s + g.meses[i], 0))}</td>)}<td className="n">{mil(grupos.reduce((s, g) => s + g.semMes, 0))}</td><td className="n">{mil(total)}</td></tr></tbody>
        </table></div>
      </section>
      {!!falta.length && <section className="painel"><h2>O que falta preencher</h2><ul className="pendencias">{falta.map((p) => <li key={p.texto}><span>{p.texto}</span><Link to={'/' + p.aba}>Abrir {ABA[p.aba]}</Link></li>)}</ul></section>}
    </>
  );
}
