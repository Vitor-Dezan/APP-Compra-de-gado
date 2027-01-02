import { useState } from 'react';
import { novoId } from '../../../src/dados/oportunidades';
import { DE_PROTOCOLO, precoDe, type Protocolo } from '../../../src/dominio/orcamento/plano';
import { CATEGORIAS, type FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { brl, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Numero, Texto, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, NOME, trocar, useOrcamento } from '../estado';

/** Medicamentos e rastreabilidade por cabeça: o que se aplica, a dose e quando. */
export default function Protocolos() {
  const { o, edita, mudar } = useOrcamento();
  const [aberto, setAberto] = useState('');
  const insumo = (id: string) => o.insumos.find((i) => i.id === id);
  const porCabeca = (p: Protocolo) => p.itens.reduce((s, x) => s + x.dose * (precoDe(insumo(x.insumoId), p.fazenda) ?? 0), 0);
  const semPreco = (p: Protocolo) => p.itens.filter((x) => precoDe(insumo(x.insumoId), p.fazenda) == null).length;
  const cabecas = (p: Protocolo) => p.categorias.reduce((s, c) => s + o.fazendas[p.fazenda][c].compra.reduce((t, q) => t + q, 0), 0);
  const quando = (p: Protocolo) => (p.dias ? `${p.dias} dias depois da compra` : 'No mês da compra');
  const muda = (id: string, x: Partial<Protocolo> | null) => mudar({ protocolos: trocar(o.protocolos, id, x) });
  const criar = (x: Omit<Protocolo, 'id'>) => { const id = novoId(); mudar({ protocolos: [...o.protocolos, { ...x, id }] }); setAberto(id); };
  const { filtradas, barra } = useFiltros('orc-protocolos', o.protocolos, [{ id: 'fazenda', r: 'Fazenda', de: (p) => [p.fazenda], nome: (v) => NOME[v as FazendaOrcamento] }, { id: 'cat', r: 'Categoria', de: (p) => p.categorias, nome: (v) => CATEGORIAS.find((c) => c.id === v)!.nome }]);
  const colunas: Coluna<Protocolo>[] = [
    { id: 'nome', titulo: 'Protocolo', texto: (p) => p.nome, celula: (p) => <button type="button" className="link" onClick={() => setAberto(p.id)}>{p.nome || 'Sem nome'}</button> }, { id: 'fazenda', titulo: 'Fazenda', texto: (p) => NOME[p.fazenda] },
    { id: 'cat', titulo: 'Categorias', texto: (p) => p.categorias.map((c) => CATEGORIAS.find((x) => x.id === c)!.nome).join(', ') || '—' }, { id: 'quando', titulo: 'Quando', texto: quando },
    { id: 'itens', titulo: 'Produtos', numero: true, texto: (p) => String(p.itens.length) }, { id: 'cab', titulo: 'Cabeças compradas', numero: true, texto: (p) => num(cabecas(p), 0) }, { id: 'custo', titulo: 'R$ por cabeça', numero: true, texto: (p) => (semPreco(p) ? `${semPreco(p)} sem preço` : brl(porCabeca(p))) },
  ];
  const p = o.protocolos.find((x) => x.id === aberto);
  return (
    <>
      <Titulo titulo="Protocolos" sub="Medicamentos, brincos e manejo por cabeça, na recepção e na entrada da engorda" acoes={edita && <button type="button" className="btn" onClick={() => criar({ nome: '', fazenda: 'Verde', categorias: ['macho', 'femea'], dias: 0, itens: [] })}>Novo protocolo</button>} />
      {p && <section className="painel"><h2>{p.nome || 'Novo protocolo'}</h2><fieldset disabled={!edita} className="so-ver">
        <div className="linha-pedido"><Texto r="Nome" v={p.nome} m={(v) => muda(p.id, { nome: v ?? '' })} /><Escolha r="Fazenda" v={p.fazenda} m={(v) => muda(p.id, { fazenda: v as FazendaOrcamento })} op={FAZENDAS} /><Numero r="Dias depois da compra" v={p.dias} m={(v) => muda(p.id, { dias: Math.max(0, v ?? 0) })} inteiro dica="0 = na recepção" /></div>
        <fieldset className="marcas"><legend>Categorias</legend>{CATEGORIAS.map((c) => <label key={c.id} className="check"><input type="checkbox" checked={p.categorias.includes(c.id)} onChange={() => muda(p.id, { categorias: p.categorias.includes(c.id) ? p.categorias.filter((x) => x !== c.id) : [...p.categorias, c.id] })} />{c.nome}</label>)}</fieldset>
        <div className="tabela-rolagem"><table className="tabela-editar"><thead><tr><th>Produto</th><th>Dose por cabeça</th><th>Unidade</th><th className="n">R$ por unidade</th><th className="n">R$ por cabeça</th><th /></tr></thead>
          <tbody>{p.itens.map((x, k) => { const i = insumo(x.insumoId), pr = precoDe(i, p.fazenda); return <tr key={x.insumoId}><td>{i?.nome}</td><td><CampoNumero rotulo={`Dose de ${i?.nome}`} valor={x.dose} aoMudar={(v) => muda(p.id, { itens: p.itens.map((y, j) => (j === k ? { ...y, dose: v ?? 0 } : y)) })} /></td><td>{i?.unidade}</td><td className="n">{pr == null ? <span className="ruim-texto">falta</span> : num(pr, 3)}</td><td className="n">{pr == null ? '—' : num(pr * x.dose, 2)}</td><td>{edita && <button type="button" className="link" onClick={() => muda(p.id, { itens: p.itens.filter((_, j) => j !== k) })}>Tirar</button>}</td></tr>; })}</tbody>
          <tfoot><tr><th>Total por cabeça</th><td /><td /><td /><td className="n">{num(porCabeca(p), 2)}</td><td /></tr></tfoot></table></div>
        {edita && <div className="linha-pedido"><Escolha r="Incluir produto" v="" vazio="Escolha" m={(v) => v && muda(p.id, { itens: [...p.itens, { insumoId: v, dose: 1 }] })} op={o.insumos.filter((i) => DE_PROTOCOLO.includes(i.grupo) && !p.itens.some((x) => x.insumoId === i.id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))} /></div>}</fieldset>
        <p className="nota">A quantidade do mês é a dose vezes as cabeças compradas. Com dias, vai para o mês da aplicação; o gado que já estava na fazenda em 1º de janeiro não entra.</p>
        <div className="botoes"><button type="button" className="btn-sec" onClick={() => setAberto('')}>Fechar</button>{edita && <><button type="button" className="btn-sec" onClick={() => criar({ ...p, nome: `${p.nome} (cópia)` })}>Copiar</button><button type="button" className="link" onClick={() => { muda(p.id, null); setAberto(''); }}>Excluir protocolo</button></>}</div>
      </section>}
      {barra}
      <section className="painel"><TabelaPaginada titulo="Protocolos" linhas={filtradas} colunas={colunas} chave={(x) => x.id} nomeExportacao="orcamento-protocolos" buscaPlaceholder="Nome do protocolo" vazio="Nenhum protocolo." /></section>
    </>
  );
}
