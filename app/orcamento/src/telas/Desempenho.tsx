import { useState } from 'react';
import { calcularDesempenho, type Desempenho as Ficha, type Fase } from '../../../src/dominio/orcamento/plano';
import { CATEGORIAS, type Categoria, type FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { brl, num } from '../../../src/ui/formato';
import { Escolha, Numero, Numeros, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, NOME, trocar, useOrcamento } from '../estado';

/** O que se espera de cada categoria em cada fazenda, fase a fase, com a dieta de cada uma. */
export default function Desempenho() {
  const { o, edita, mudar } = useOrcamento();
  const [fazenda, setFazenda] = useState<FazendaOrcamento>('Verde');
  const [categoria, setCategoria] = useState<Categoria>('macho');
  const d = o.desempenhos.find((x) => x.fazenda === fazenda && x.categoria === categoria);
  const muda = (x: Partial<Ficha> | null) => mudar({ desempenhos: trocar(o.desempenhos, d!.id, x) });
  const fase = (k: number, x: Partial<Fase>) => muda({ fases: d!.fases.map((f, j) => (j === k ? { ...f, ...x } : f)) });
  const dietas = o.dietas.filter((x) => x.fazenda === fazenda);
  const c = d && calcularDesempenho(d, o);
  const criar = () => mudar({ desempenhos: [...o.desempenhos, { id: `${fazenda}-${categoria}`, fazenda, categoria, pesoInicial: 300, rc: 0.55, fases: [] }] });
  const todos = o.desempenhos.map((x) => ({ x, c: calcularDesempenho(x, o) }));
  const nomeCat = (k: Categoria) => CATEGORIAS.find((y) => y.id === k)!.nome;
  return (
    <>
      <Titulo titulo="Desempenho" sub="GMD, consumo e pesos de cada categoria, fase a fase" />
      <div className="barra-filtros"><Escolha r="Fazenda" v={fazenda} m={(v) => setFazenda(v as FazendaOrcamento)} op={FAZENDAS} /><Escolha r="Categoria" v={categoria} m={(v) => setCategoria(v as Categoria)} op={CATEGORIAS} /></div>
      <section className="painel">
        <h2>{NOME[fazenda]}, {nomeCat(categoria).toLowerCase()}</h2>
        {!d || !c ? <><p className="sub">Ainda não há desempenho para esta categoria nesta fazenda.</p>{edita && <button type="button" className="btn" onClick={criar}>Lançar desempenho</button>}</> : <>
          <Numeros itens={[['Dias na fazenda', num(c.dias, 0)], ['GMD médio', `${num(c.gmd, 3)} kg`], ['Peso no abate', `${num(c.arrobas, 2)} @`, `${num(c.arrobasProduzidas, 2)} @ produzidas`], ['Custo alimentar', brl(c.custo), `${brl(c.custoDia)} por dia`], ['Alimentação por @ produzida', c.arrobasProduzidas > 0 ? brl(c.custo / c.arrobasProduzidas) : '—']]} />
          <fieldset disabled={!edita} className="so-ver">
            <div className="linha-pedido"><Numero r="Peso de entrada (kg)" v={d.pesoInicial} m={(v) => muda({ pesoInicial: v ?? 0 })} casas={0} /><Numero r="Rendimento de carcaça (%)" v={d.rc} m={(v) => muda({ rc: v ?? 0 })} pct /></div>
            <div className="tabela-rolagem"><table className="tabela-editar"><thead><tr><th>Dieta da fase</th><th>GMD (kg)</th><th>Consumo (%)</th><th className="n">Entra (kg)</th><th>Sai (kg)</th><th className="n">Dias</th><th className="n">MS/dia (kg)</th><th className="n">R$/dia</th><th className="n">Custo</th><th /></tr></thead>
              <tbody>{c.fases.map((f, k) => <tr key={k}><td><select aria-label={`Dieta da fase ${k + 1}`} value={f.dietaId} onChange={(e) => fase(k, { dietaId: e.target.value })}><option value="">Escolha a dieta</option>{dietas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></td>
                <td><CampoNumero rotulo={`GMD da fase ${k + 1}`} valor={f.gmd} aoMudar={(v) => fase(k, { gmd: v ?? 0 })} /></td><td><CampoNumero rotulo={`Consumo da fase ${k + 1}`} escala={100} valor={f.consumo} aoMudar={(v) => fase(k, { consumo: v ?? 0 })} /></td>
                <td className="n">{num(f.pesoEntrada, 0)}</td><td><CampoNumero rotulo={`Peso de saída da fase ${k + 1}`} casas={0} valor={f.pesoSaida} aoMudar={(v) => fase(k, { pesoSaida: v ?? 0 })} /></td>
                <td className="n">{num(f.dias, 0)}</td><td className="n">{num(f.msDia, 2)}</td><td className="n">{num(f.custoDia, 2)}</td><td className="n">{num(f.custo, 2)}</td>
                <td>{edita && <button type="button" className="link" onClick={() => muda({ fases: d.fases.filter((_, j) => j !== k) })}>Tirar</button>}</td></tr>)}</tbody>
              <tfoot><tr><th>Total</th><td>{num(c.gmd, 2)}</td><td /><td /><td /><td className="n">{num(c.dias, 0)}</td><td /><td className="n">{num(c.custoDia, 2)}</td><td className="n">{num(c.custo, 2)}</td><td /></tr></tfoot></table></div>
          </fieldset>
          {edita && <div className="botoes"><button type="button" className="btn-sec" onClick={() => muda({ fases: [...d.fases, { dietaId: '', gmd: 1, consumo: 0.02, pesoSaida: (d.fases.at(-1)?.pesoSaida ?? d.pesoInicial) + 100 }] })}>Incluir fase</button><button type="button" className="link" onClick={() => confirm('Excluir este desempenho?') && muda(null)}>Excluir desempenho</button></div>}
          <p className="nota">Cada fase começa com o peso em que a anterior terminou. O consumo é a matéria seca por dia, em % do peso médio da fase.</p></>}
      </section>
      {todos.length > 1 && <section className="painel"><h2>Comparação</h2><div className="tabela-rolagem"><table><thead><tr><th>Fazenda</th><th>Categoria</th><th className="n">Dias</th><th className="n">GMD</th><th className="n">@ no abate</th><th className="n">R$/dia</th><th className="n">Alimentação por cabeça</th></tr></thead>
        <tbody>{todos.map(({ x, c: y }) => <tr key={x.id}><td><button type="button" className="link" onClick={() => { setFazenda(x.fazenda); setCategoria(x.categoria); }}>{NOME[x.fazenda]}</button></td><td>{nomeCat(x.categoria)}</td><td className="n">{num(y.dias, 0)}</td><td className="n">{num(y.gmd, 3)}</td><td className="n">{num(y.arrobas, 2)}</td><td className="n">{num(y.custoDia, 2)}</td><td className="n">{brl(y.custo)}</td></tr>)}</tbody></table></div></section>}
    </>
  );
}
