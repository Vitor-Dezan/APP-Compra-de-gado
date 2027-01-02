import { useState } from 'react';
import { novoId } from '../../../src/dados/oportunidades';
import { USOS, type Area } from '../../../src/dominio/orcamento/plano';
import type { FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Numero, Numeros, Texto, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, MESES, NOME, trocar, useOrcamento } from '../estado';

/** Talhões e piquetes: tamanho, capim, uso no ano e o que será aplicado em cada um. */
export default function Areas() {
  const { o, edita, mudar } = useOrcamento();
  const [aberta, setAberta] = useState('');
  const a = o.areas.find((x) => x.id === aberta);
  const muda = (id: string, x: Partial<Area>) => mudar({ areas: trocar(o.areas, id, x) });
  const daArea = (id: string) => o.aplicacoes.filter((p) => p.areaIds.includes(id));
  const insumo = (id: string) => o.insumos.find((i) => i.id === id);
  const { filtradas, barra } = useFiltros('orc-areas', o.areas, [
    { id: 'fazenda', r: 'Fazenda', de: (x) => [x.fazenda], nome: (v) => NOME[v as FazendaOrcamento] }, { id: 'uso', r: 'Uso', de: (x) => [x.uso] }, { id: 'retiro', r: 'Retiro', de: (x) => [x.retiro] }, { id: 'capim', r: 'Pastagem', de: (x) => [x.pastagem] },
  ]);
  const colunas: Coluna<Area>[] = [
    { id: 'codigo', titulo: 'Talhão ou piquete', texto: (x) => x.codigo, celula: (x) => <button type="button" className="link" onClick={() => setAberta(x.id)}>{x.codigo || 'Sem nome'}</button> },
    { id: 'fazenda', titulo: 'Fazenda', texto: (x) => NOME[x.fazenda] }, { id: 'ha', titulo: 'Hectares', numero: true, texto: (x) => num(x.ha, 2) }, { id: 'uso', titulo: 'Uso', texto: (x) => x.uso },
    { id: 'retiro', titulo: 'Retiro', texto: (x) => x.retiro ?? '—' }, { id: 'capim', titulo: 'Pastagem', texto: (x) => x.pastagem ?? '—' }, { id: 'ua', titulo: 'UA/ha', numero: true, texto: (x) => num(x.lotacao, 1) },
    { id: 'apl', titulo: 'Aplicações', numero: true, texto: (x) => String(daArea(x.id).length || '—') },
  ];
  const ha = (v: Area[]) => num(v.reduce((s, x) => s + x.ha, 0), 1) + ' ha';
  const novo = () => { const id = novoId(); mudar({ areas: [{ id, fazenda: 'Verde', codigo: '', ha: 0, uso: 'Pastejo' }, ...o.areas] }); setAberta(id); };
  const excluir = () => { if (!confirm(`Excluir ${a!.codigo || 'esta área'}? Ela sai também das aplicações.`)) return; mudar({ areas: o.areas.filter((x) => x.id !== a!.id), aplicacoes: o.aplicacoes.map((p) => ({ ...p, areaIds: p.areaIds.filter((x) => x !== a!.id) })) }); setAberta(''); };
  return (
    <>
      <Titulo titulo="Áreas" sub="Talhões e piquetes que vamos trabalhar no ano" acoes={edita && <button type="button" className="btn" onClick={novo}>Nova área</button>} />
      {a && <section className="painel"><fieldset disabled={!edita} className="so-ver"><h2>{a.codigo || 'Nova área'}</h2>
        <div className="linha-pedido">
          <Texto r="Talhão ou piquete" v={a.codigo} m={(v) => muda(a.id, { codigo: v ?? '' })} /><Escolha r="Fazenda" v={a.fazenda} m={(v) => muda(a.id, { fazenda: v as FazendaOrcamento })} op={FAZENDAS} travado={daArea(a.id).length > 0} />
          <Numero r="Hectares" v={a.ha} m={(v) => muda(a.id, { ha: v ?? 0 })} /><Escolha r="Uso" v={a.uso} m={(v) => muda(a.id, { uso: v })} op={USOS.map((x) => ({ id: x, nome: x }))} />
          <Texto r="Retiro" v={a.retiro} m={(v) => muda(a.id, { retiro: v })} lista={[...new Set(o.areas.flatMap((x) => (x.retiro ? [x.retiro] : [])))]} /><Texto r="Pastagem" v={a.pastagem} m={(v) => muda(a.id, { pastagem: v })} lista={[...new Set(o.areas.flatMap((x) => (x.pastagem ? [x.pastagem] : [])))]} />
          <Numero r="Lotação (UA/ha)" v={a.lotacao} m={(v) => muda(a.id, { lotacao: v })} casas={1} />
        </div></fieldset>
        {daArea(a.id).length ? <div className="tabela-rolagem"><table><thead><tr><th>O que será aplicado</th><th className="n">Dose por ha</th><th className="n">Total na área</th><th>Meses</th></tr></thead><tbody>{daArea(a.id).map((p) => { const i = insumo(p.insumoId); return <tr key={p.id}><td>{i?.nome}</td><td className="n">{num(p.dose, 2)} {i?.unidade}</td><td className="n">{num(p.dose * a.ha * (p.meses.length || 1), 1)} {i?.unidade}</td><td>{p.meses.map((m) => MESES[m]).join(', ') || 'Sem mês'}</td></tr>; })}</tbody></table></div> : <p className="sub">Nada será aplicado nesta área. Os produtos são lançados na aba Aplicações.</p>}
        <div className="botoes"><button type="button" className="btn-sec" onClick={() => setAberta('')}>Fechar</button>{edita && <button type="button" className="link" onClick={excluir}>Excluir área</button>}</div>
      </section>}
      {barra}
      <section className="painel"><Numeros itens={[['Área escolhida', ha(filtradas), `${filtradas.length} áreas`], ...USOS.filter((x) => filtradas.some((y) => y.uso === x)).slice(0, 4).map((x): [string, string] => [x, ha(filtradas.filter((y) => y.uso === x))])]} />
        <TabelaPaginada titulo="Talhões e piquetes" linhas={filtradas} colunas={colunas} chave={(x) => x.id} nomeExportacao="orcamento-areas" buscaPlaceholder="Talhão, retiro ou capim" vazio="Nenhuma área." /></section>
    </>
  );
}
