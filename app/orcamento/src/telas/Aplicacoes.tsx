import { useState } from 'react';
import { novoId } from '../../../src/dados/oportunidades';
import { DE_AREA, GRUPOS, hectares, precoDe, type Aplicacao } from '../../../src/dominio/orcamento/plano';
import type { FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { brl, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Numero, Numeros, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, MESES, NOME, trocar, useOrcamento } from '../estado';

/** Adubação, correção, herbicida e inseticida: qual produto, quanto por hectare, em que mês e em quais áreas. */
export default function Aplicacoes() {
  const { o, edita, mudar } = useOrcamento();
  const [aberta, setAberta] = useState('');
  const insumo = (id: string) => o.insumos.find((i) => i.id === id);
  const grupo = (p: Aplicacao) => GRUPOS.find((g) => g.id === insumo(p.insumoId)?.grupo)?.nome;
  const conta = (p: Aplicacao) => { const ha = hectares(p, o.areas), vezes = p.meses.length || 1, q = ha * p.dose * vezes, pr = precoDe(insumo(p.insumoId), p.fazenda); return { ha, q, custo: pr == null ? undefined : q * pr + ha * vezes * (p.servicoHa ?? 0) }; };
  const muda = (id: string, x: Partial<Aplicacao> | null) => mudar({ aplicacoes: trocar(o.aplicacoes, id, x) });
  const { filtradas, barra } = useFiltros('orc-aplicacoes', o.aplicacoes, [
    { id: 'fazenda', r: 'Fazenda', de: (p) => [p.fazenda], nome: (v) => NOME[v as FazendaOrcamento] }, { id: 'grupo', r: 'Tipo', de: (p) => [grupo(p)] }, { id: 'mes', r: 'Mês', de: (p) => p.meses.map((m) => MESES[m]), sem: 'Sem mês' },
  ]);
  const colunas: Coluna<Aplicacao>[] = [
    { id: 'insumo', titulo: 'Produto', texto: (p) => insumo(p.insumoId)?.nome ?? 'Escolha o produto', celula: (p) => <button type="button" className="link" onClick={() => setAberta(p.id)}>{insumo(p.insumoId)?.nome ?? 'Escolha o produto'}</button> },
    { id: 'tipo', titulo: 'Tipo', texto: (p) => grupo(p) ?? '—' }, { id: 'fazenda', titulo: 'Fazenda', texto: (p) => NOME[p.fazenda] },
    { id: 'dose', titulo: 'Dose por ha', numero: true, texto: (p) => `${num(p.dose, 2)} ${insumo(p.insumoId)?.unidade ?? ''}` }, { id: 'meses', titulo: 'Meses', texto: (p) => p.meses.map((m) => MESES[m]).join(', ') || 'Sem mês', celula: (p) => p.meses.map((m) => MESES[m]).join(', ') || <span className="ruim-texto">Sem mês</span> },
    { id: 'ha', titulo: 'Hectares', numero: true, texto: (p) => num(conta(p).ha, 1) }, { id: 'total', titulo: 'Quantidade', numero: true, texto: (p) => `${num(conta(p).q, 0)} ${insumo(p.insumoId)?.unidade ?? ''}` },
    { id: 'custo', titulo: 'Custo', numero: true, texto: (p) => (conta(p).custo == null ? 'Sem preço' : brl(conta(p).custo)) },
  ];
  const p = o.aplicacoes.find((x) => x.id === aberta);
  const novo = () => { const id = novoId(); mudar({ aplicacoes: [{ id, fazenda: 'Verde', insumoId: '', dose: 0, meses: [], areaIds: [] }, ...o.aplicacoes] }); setAberta(id); };
  const total = filtradas.reduce((s, x) => s + (conta(x).custo ?? 0), 0);
  return (
    <>
      <Titulo titulo="Aplicações" sub="Adubação, calcário, herbicida e inseticida, por talhão e por mês" acoes={edita && <button type="button" className="btn" onClick={novo}>Nova aplicação</button>} />
      {p && <Ficha key={p.id} p={p} muda={(x) => muda(p.id, x)} fechar={() => setAberta('')} />}
      {barra}
      <section className="painel"><Numeros itens={[['Custo das aplicações', brl(total)], ['Sem mês', String(filtradas.filter((x) => !x.meses.length).length)], ['Sem preço', String(filtradas.filter((x) => conta(x).custo == null).length)]]} />
        <TabelaPaginada titulo="Aplicações" linhas={filtradas} colunas={colunas} chave={(x) => x.id} nomeExportacao="orcamento-aplicacoes" buscaPlaceholder="Produto" vazio="Nenhuma aplicação." /></section>
    </>
  );
}

function Ficha({ p, muda, fechar }: { p: Aplicacao; muda: (x: Partial<Aplicacao> | null) => void; fechar: () => void }) {
  const { o, edita } = useOrcamento();
  const [uso, setUso] = useState('');
  const [retiro, setRetiro] = useState('');
  const i = o.insumos.find((x) => x.id === p.insumoId), un = i?.unidade ?? 'un';
  const daFazenda = o.areas.filter((a) => a.fazenda === p.fazenda);
  const vistas = daFazenda.filter((a) => (!uso || a.uso === uso) && (!retiro || a.retiro === retiro));
  const marcadas = new Set(p.areaIds), ha = hectares(p, o.areas);
  const opcoes = (v: (string | undefined)[]) => [...new Set(v.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((x) => ({ id: x, nome: x }));
  const marcar = (sim: boolean) => { const s = new Set(p.areaIds); for (const a of vistas) if (sim) s.add(a.id); else s.delete(a.id); muda({ areaIds: [...s] }); };
  return (
    <section className="painel">
      <h2>{i?.nome ?? 'Nova aplicação'}</h2>
      <fieldset disabled={!edita} className="so-ver">
        <div className="linha-pedido">
          <Escolha r="Produto" v={p.insumoId} vazio="Escolha" m={(v) => muda({ insumoId: v })} op={o.insumos.filter((x) => DE_AREA.includes(x.grupo)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))} />
          <Escolha r="Fazenda" v={p.fazenda} m={(v) => muda({ fazenda: v as FazendaOrcamento, areaIds: [] })} op={FAZENDAS} />
          <Numero r={`Dose por hectare (${un})`} v={p.dose} m={(v) => muda({ dose: v ?? 0 })} casas={3} />
          <Numero r="Custo para aplicar (R$/ha)" v={p.servicoHa} m={(v) => muda({ servicoHa: v })} dica="Avião, drone ou trator. Pode ficar vazio." />
        </div>
        <fieldset className="marcas"><legend>Meses da aplicação (a dose inteira em cada mês marcado)</legend>{MESES.map((m, k) => <label key={m} className="check"><input type="checkbox" checked={p.meses.includes(k)} onChange={() => muda({ meses: p.meses.includes(k) ? p.meses.filter((x) => x !== k) : [...p.meses, k].sort((a, b) => a - b) })} />{m}</label>)}</fieldset>
        <div className="linha-pedido"><Escolha r="Mostrar uso" v={uso} vazio="Todos" m={setUso} op={opcoes(daFazenda.map((a) => a.uso))} /><Escolha r="Mostrar retiro" v={retiro} vazio="Todos" m={setRetiro} op={opcoes(daFazenda.map((a) => a.retiro))} /></div>
        {edita && <div className="botoes"><button type="button" className="link" onClick={() => marcar(true)}>Marcar as {vistas.length} mostradas</button><button type="button" className="link" onClick={() => marcar(false)}>Desmarcar</button></div>}
        {vistas.length ? <div className="escolha-areas">{vistas.map((a) => <label key={a.id} className="check"><input type="checkbox" checked={marcadas.has(a.id)} onChange={() => muda({ areaIds: marcadas.has(a.id) ? p.areaIds.filter((x) => x !== a.id) : [...p.areaIds, a.id] })} />{a.codigo} <small>{num(a.ha, 1)} ha</small></label>)}</div> : <p className="sub">Nenhuma área desta fazenda. Cadastre na aba Áreas.</p>}
      </fieldset>
      <p><b>{p.areaIds.length} áreas, {num(ha, 1)} ha</b>: {num(ha * p.dose, 1)} {un} por aplicação{p.meses.length > 1 && `, ${num(ha * p.dose * p.meses.length, 1)} ${un} no ano`}.</p>
      <div className="botoes"><button type="button" className="btn-sec" onClick={fechar}>Fechar</button>{edita && <button type="button" className="link" onClick={() => { muda(null); fechar(); }}>Excluir aplicação</button>}</div>
    </section>
  );
}
