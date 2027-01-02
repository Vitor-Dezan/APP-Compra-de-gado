import { useMemo, useState } from 'react';
import { GRUPOS, necessidades, precoDe, type Necessidade } from '../../../src/dominio/orcamento/plano';
import type { FazendaOrcamento } from '../../../src/dominio/orcamento/rebanho';
import { brl, num } from '../../../src/ui/formato';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import { useFiltros } from '../../../venda/src/filtros';
import { Escolha, Numeros, Titulo } from '../../../venda/src/ui';
import { MESES, NOME, useOrcamento } from '../estado';

/** kg em toneladas e mL em litros, para caber na tela */
const ESCALA: Record<string, [string, number]> = { kg: ['t', 1000], mL: ['L', 1000] };

/** O que comprar, quanto e em que mês, com o custo. */
export default function Compra() {
  const { o } = useOrcamento();
  const [ver, setVer] = useState('q');
  const linhas = useMemo(() => necessidades(o).filter((n) => n.insumo.grupo !== 'servico' || ver === 'r'), [o, ver]);
  const { filtradas, barra } = useFiltros('orc-compra', linhas, [
    { id: 'fazenda', r: 'Fazenda', de: (n) => [n.fazenda], nome: (v) => NOME[v as FazendaOrcamento] }, { id: 'grupo', r: 'Grupo', de: (n) => [n.insumo.grupo], nome: (v) => GRUPOS.find((g) => g.id === v)!.nome }, { id: 'insumo', r: 'Insumo', de: (n) => [n.insumo.nome] },
  ]);
  const un = (n: Necessidade) => ESCALA[n.insumo.unidade] ?? [n.insumo.unidade, 1];
  const valor = (n: Necessidade, q: number) => {
    if (!q) return '—';
    if (ver === 'r') { const p = precoDe(n.insumo, n.fazenda); return p == null ? 'Sem preço' : num(q * p, 0); }
    const x = q / un(n)[1];
    return num(x, x < 10 && x % 1 ? 2 : 0);
  };
  const colunas: Coluna<Necessidade>[] = [
    { id: 'insumo', titulo: 'Insumo', texto: (n) => n.insumo.nome }, { id: 'fazenda', titulo: 'Fazenda', texto: (n) => NOME[n.fazenda] }, { id: 'un', titulo: 'Un.', texto: (n) => (ver === 'r' ? 'R$' : un(n)[0]) },
    ...MESES.map((m, i): Coluna<Necessidade> => ({ id: m, titulo: m, numero: true, texto: (n) => valor(n, n.meses[i]) })),
    { id: 'sem', titulo: 'Sem mês', numero: true, texto: (n) => valor(n, n.semMes) }, { id: 'total', titulo: 'Ano', numero: true, texto: (n) => valor(n, n.total), celula: (n) => <b>{valor(n, n.total)}</b> },
  ];
  return (
    <>
      <Titulo titulo="Lista de compra" sub="Tudo o que a operação vai usar, mês a mês" />
      <div className="linha-pedido"><Escolha r="Mostrar" v={ver} m={setVer} op={[{ id: 'q', nome: 'Quantidade' }, { id: 'r', nome: 'Valor em R$' }]} /></div>
      {barra}
      <section className="painel compra-insumos"><Numeros itens={[['Custo do que está na lista', brl(filtradas.reduce((s, n) => s + (n.custo ?? 0), 0))], ['Sem preço', String(filtradas.filter((n) => n.custo == null).length), 'não entram no custo']]} />
        <TabelaPaginada key={ver} titulo="Insumos do ano" linhas={filtradas} colunas={colunas} chave={(n) => n.insumo.id + n.fazenda} nomeExportacao={`orcamento-compra-${ver === 'r' ? 'valor' : 'quantidade'}`} buscaPlaceholder="Insumo" vazio="Nada para comprar ainda." />
        <p className="nota">A alimentação usa as diárias do rebanho orçado e o consumo médio do ciclo de cada categoria. Não inclui sobra de cocho nem estoque que já existe.</p></section>
    </>
  );
}
