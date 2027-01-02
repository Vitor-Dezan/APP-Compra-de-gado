import { useState } from 'react';
import { novoId } from '../../../src/dados/oportunidades';
import { custoDaDieta, type Dieta } from '../../../src/dominio/orcamento/plano';
import { CATEGORIAS, type FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { num, pct } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Texto, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, NOME, trocar, useOrcamento } from '../estado';

/** Receita de cada dieta, na matéria seca, e para qual categoria ela é usada. */
export default function Dietas() {
  const { o, edita, mudar } = useOrcamento();
  const [aberta, setAberta] = useState('');
  const d = o.dietas.find((x) => x.id === aberta);
  const usos = (x: Dieta) => o.desempenhos.filter((y) => y.fases.some((f) => f.dietaId === x.id)).map((y) => CATEGORIAS.find((c) => c.id === y.categoria)!.nome);
  const muda = (id: string, x: Partial<Dieta> | null) => mudar({ dietas: trocar(o.dietas, id, x) });
  const criar = (x: Omit<Dieta, 'id'>) => { const id = novoId(); mudar({ dietas: [...o.dietas, { ...x, id }] }); setAberta(id); };
  const { filtradas, barra } = useFiltros('orc-dietas', o.dietas, [{ id: 'fazenda', r: 'Fazenda', de: (x) => [x.fazenda], nome: (v) => NOME[v as FazendaOrcamento] }, { id: 'cat', r: 'Categoria', de: usos, sem: 'Não usada' }]);
  const colunas: Coluna<Dieta>[] = [
    { id: 'nome', titulo: 'Dieta', texto: (x) => x.nome, celula: (x) => <button type="button" className="link" onClick={() => setAberta(x.id)}>{x.nome || 'Sem nome'}</button> },
    { id: 'fazenda', titulo: 'Fazenda', texto: (x) => NOME[x.fazenda] },
    { id: 'cat', titulo: 'Usada para', texto: (x) => usos(x).join(', ') || '—' },
    { id: 'custo', titulo: 'R$/kg de MS', numero: true, texto: (x) => num(custoDaDieta(x, o.insumos).custoMs, 3) },
    { id: 'soma', titulo: 'Inclusão', numero: true, texto: (x) => pct(custoDaDieta(x, o.insumos).inclusao, 1), celula: (x) => { const s = custoDaDieta(x, o.insumos).inclusao; return <span className={Math.abs(s - 1) > 0.0005 ? 'ruim-texto' : ''}>{pct(s, 1)}</span>; } },
  ];
  const alimentos = o.insumos.filter((i) => i.grupo === 'alimento').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <>
      <Titulo titulo="Dietas" sub="A receita é na matéria seca e soma 100%. A categoria é escolhida na aba Desempenho." acoes={edita && <button type="button" className="btn" onClick={() => criar({ nome: '', fazenda: 'Verde', itens: [] })}>Nova dieta</button>} />
      {d && (() => { const c = custoDaDieta(d, o.insumos); return <section className="painel"><fieldset disabled={!edita} className="so-ver">
        <h2>{d.nome || 'Nova dieta'}</h2>
        <div className="linha-pedido">
          <Texto r="Nome da dieta" v={d.nome} m={(v) => muda(d.id, { nome: v ?? '' })} />
          <Escolha r="Fazenda" v={d.fazenda} m={(v) => muda(d.id, { fazenda: v as FazendaOrcamento })} op={FAZENDAS} travado={usos(d).length > 0} />
        </div>
        <div className="tabela-rolagem"><table className="tabela-editar"><thead><tr><th>Insumo</th><th>Inclusão (% da MS)</th><th className="n">MS</th><th className="n">R$/kg</th><th className="n">Custo R$/kg de MS</th><th /></tr></thead>
          <tbody>{d.itens.map((x, k) => { const i = o.insumos.find((y) => y.id === x.insumoId), ms = i?.ms?.[d.fazenda], p = i?.preco[d.fazenda]; return <tr key={x.insumoId}><td>{i?.nome}</td>
            <td><CampoNumero rotulo={`Inclusão de ${i?.nome}`} escala={100} valor={x.inclusao} aoMudar={(v) => muda(d.id, { itens: d.itens.map((y, j) => (j === k ? { ...y, inclusao: v ?? 0 } : y)) })} /></td>
            <td className="n">{ms ? pct(ms, 1) : <span className="ruim-texto">falta</span>}</td><td className="n">{p != null ? num(p, 3) : <span className="ruim-texto">falta</span>}</td><td className="n">{ms && p != null ? num((p / ms) * x.inclusao, 4) : '—'}</td>
            <td>{edita && <button type="button" className="link" onClick={() => muda(d.id, { itens: d.itens.filter((_, j) => j !== k) })}>Tirar</button>}</td></tr>; })}</tbody>
          <tfoot><tr><th>Total</th><td className={Math.abs(c.inclusao - 1) > 0.0005 ? 'ruim-texto' : ''}>{pct(c.inclusao, 2)}{Math.abs(c.inclusao - 1) > 0.0005 && ` (${c.inclusao > 1 ? 'passa' : 'faltam'} ${pct(Math.abs(1 - c.inclusao), 2)})`}</td><td /><td /><td className="n">{num(c.custoMs, 4)}</td><td /></tr></tfoot></table></div>
        {edita && <div className="linha-pedido"><Escolha r="Incluir insumo" v="" vazio="Escolha" m={(v) => v && muda(d.id, { itens: [...d.itens, { insumoId: v, inclusao: 0 }] })} op={alimentos.filter((i) => !d.itens.some((x) => x.insumoId === i.id))} /></div>}</fieldset>
        <div className="botoes"><button type="button" className="btn-sec" onClick={() => setAberta('')}>Fechar</button>
          {edita && <><button type="button" className="btn-sec" onClick={() => criar({ nome: `${d.nome} (cópia)`, fazenda: d.fazenda, itens: d.itens })}>Copiar dieta</button>{!usos(d).length && <button type="button" className="link" onClick={() => { muda(d.id, null); setAberta(''); }}>Excluir dieta</button>}</>}</div>
      </section>; })()}
      {barra}
      <section className="painel"><TabelaPaginada titulo="Dietas" linhas={filtradas} colunas={colunas} chave={(x) => x.id} nomeExportacao="orcamento-dietas" buscaPlaceholder="Nome da dieta" vazio="Nenhuma dieta." /><p className="nota">Custo em R$ por kg de matéria seca: preço ÷ matéria seca × inclusão.</p></section>
    </>
  );
}
