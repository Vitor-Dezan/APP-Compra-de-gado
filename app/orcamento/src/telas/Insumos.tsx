import { GRUPOS, type Grupo, type Insumo } from '../../../src/dominio/orcamento/plano';
import type { FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { novoId } from '../../../src/dados/oportunidades';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useState } from 'react';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Texto, Titulo } from '../../../venda/src/ui';
import { FAZENDAS, NOME, trocar, useOrcamento } from '../estado';

const grupoDe = (g: string) => GRUPOS.find((x) => x.id === g)?.nome ?? g;
const UNIDADES = ['kg', 'L', 'mL', 'dose', 'un', 't'];

/** Lista única de insumos, com o preço de cada fazenda. */
export default function Insumos() {
  const { o, edita, mudar } = useOrcamento();
  const [aberto, setAberto] = useState('');
  const uso = (i: Insumo) => [...o.dietas.filter((d) => d.itens.some((x) => x.insumoId === i.id)).map((d) => `dieta ${d.nome}`), ...o.aplicacoes.filter((a) => a.insumoId === i.id).map(() => 'aplicação'), ...o.protocolos.filter((p) => p.itens.some((x) => x.insumoId === i.id)).map((p) => p.nome)];
  const muda = (id: string, x: Partial<Insumo> | null) => mudar({ insumos: trocar(o.insumos, id, x) });
  const porFazenda = (i: Insumo, k: 'preco' | 'ms', f: FazendaOrcamento, v: number | undefined) => { const x = { ...i[k] }; if (v == null) delete x[f]; else x[f] = v; muda(i.id, { [k]: x }); };
  const { filtradas, barra } = useFiltros('orc-insumos', o.insumos, [
    { id: 'grupo', r: 'Grupo', de: (i) => [i.grupo], nome: grupoDe },
    { id: 'preco', r: 'Preço', de: (i) => [Object.keys(i.preco).length ? 'Com preço' : 'Sem preço'] },
    { id: 'uso', r: 'Uso', de: (i) => [uso(i).length ? 'Usado' : 'Não usado'] },
  ]);
  const colunas: Coluna<Insumo>[] = [
    { id: 'nome', titulo: 'Insumo', texto: (i) => i.nome, celula: (i) => <button type="button" className="link" onClick={() => setAberto(i.id)}>{i.nome || 'Sem nome'}</button> },
    { id: 'grupo', titulo: 'Grupo', texto: (i) => grupoDe(i.grupo) },
    { id: 'un', titulo: 'Unidade', texto: (i) => i.unidade },
    ...FAZENDAS.map(({ id: f, nome }): Coluna<Insumo> => ({ id: 'p' + f, titulo: `R$ ${nome}`, numero: true, texto: (i) => num(i.preco[f], 2), celula: edita ? (i) => <CampoNumero rotulo={`${i.nome}: preço na ${nome}`} casas={3} valor={i.preco[f]} aoMudar={(v) => porFazenda(i, 'preco', f, v)} /> : undefined })),
    { id: 'uso', titulo: 'Usado em', texto: (i) => [...new Set(uso(i))].slice(0, 3).join(', ') || '—', visivel: false },
  ];
  const i = o.insumos.find((x) => x.id === aberto);
  const novo = () => { const id = novoId(); mudar({ insumos: [{ id, nome: '', grupo: 'alimento', unidade: 'kg', preco: {} }, ...o.insumos] }); setAberto(id); };
  return (
    <>
      <Titulo titulo="Insumos" sub="Milho, soja, núcleo, adubos, defensivos e medicamentos, com o preço em cada fazenda" acoes={edita && <button type="button" className="btn" onClick={novo}>Novo insumo</button>} />
      {i && <section className="painel"><fieldset disabled={!edita} className="so-ver">
        <h2>{i.nome || 'Novo insumo'}</h2>
        <div className="linha-pedido">
          <Texto r="Nome" v={i.nome} m={(v) => muda(i.id, { nome: v ?? '' })} />
          <Escolha r="Grupo" v={i.grupo} m={(v) => muda(i.id, { grupo: v as Grupo })} op={GRUPOS.filter((g) => g.id !== 'servico')} />
          <Escolha r="Unidade" v={i.unidade} m={(v) => muda(i.id, { unidade: v })} op={UNIDADES.map((x) => ({ id: x, nome: x }))} />
        </div>
        <div className="tabela-rolagem"><table className="tabela-editar"><thead><tr><th>Fazenda</th><th>Preço por {i.unidade}</th>{i.grupo === 'alimento' && <th>Matéria seca (%)</th>}</tr></thead>
          <tbody>{FAZENDAS.map(({ id: f }) => <tr key={f}><td>{NOME[f]}</td><td><CampoNumero rotulo={`Preço na ${NOME[f]}`} casas={3} valor={i.preco[f]} aoMudar={(v) => porFazenda(i, 'preco', f, v)} /></td>{i.grupo === 'alimento' && <td><CampoNumero rotulo={`Matéria seca na ${NOME[f]}`} escala={100} casas={1} valor={i.ms?.[f]} aoMudar={(v) => porFazenda(i, 'ms', f, v)} /></td>}</tr>)}</tbody></table></div>
        <p className="sub">{uso(i).length ? `Usado em: ${[...new Set(uso(i))].join(', ')}.` : 'Ainda não é usado em dieta, aplicação ou protocolo.'}</p></fieldset>
        <div className="botoes"><button type="button" className="btn-sec" onClick={() => setAberto('')}>Fechar</button>{edita && !uso(i).length && <button type="button" className="link" onClick={() => { muda(i.id, null); setAberto(''); }}>Excluir insumo</button>}</div>
      </section>}
      {barra}
      <section className="painel"><TabelaPaginada titulo="Insumos" linhas={filtradas} colunas={colunas} chave={(x) => x.id} nomeExportacao="orcamento-insumos" buscaPlaceholder="Nome do insumo" vazio="Nenhum insumo." /></section>
    </>
  );
}
