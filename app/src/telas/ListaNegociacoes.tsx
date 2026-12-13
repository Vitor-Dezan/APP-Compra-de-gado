import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { resumoNegociacao, situacaoNegociacao } from '../dominio/compra/negociacao';
import type { AnimalPesado, Negociacao, Oportunidade } from '../dominio/compra/tipos';
import { visaoOportunidade } from '../dominio/compra/visao-oportunidade';
import { useCadastros } from '../ui/cadastros';
import { brl, dataBR, num } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';

interface Linha {
  neg: Negociacao;
  op: Oportunidade;
  cabecas: number;
  arrobas: number;
  valor: number;
  precoArroba: number;
}

export default function ListaNegociacoes() {
  const nav = useNavigate();
  const cad = useCadastros();
  const dados = useLiveQuery(async () => {
    const negs = await banco.negociacoes.toArray();
    const ops = await banco.oportunidades.bulkGet(negs.map((n) => n.oportunidadeId));
    const mapas = await banco.mapas.toArray();
    const animais = await banco.animais.toArray();
    return { negs, ops, mapas, animais };
  }, []);

  const linhas = useMemo<Linha[]>(() => {
    if (!dados) return [];
    const porMapa = new Map<string, AnimalPesado[]>();
    for (const a of dados.animais) porMapa.set(a.mapaId, [...(porMapa.get(a.mapaId) ?? []), a]);
    return dados.negs.flatMap((neg, k) => {
      const op = dados.ops[k];
      if (!op) return [];
      const animais = dados.mapas.filter((m) => m.oportunidadeId === op.id).flatMap((m) => porMapa.get(m.id) ?? []);
      const r = resumoNegociacao(op, visaoOportunidade(op, animais), animais);
      return [{ neg, op, cabecas: r.quantidade, arrobas: r.totalArrobas, valor: r.valorTotal, precoArroba: r.precoArroba }];
    }).sort((a, b) => b.op.numero - a.op.numero);
  }, [dados]);

  const colunas: Coluna<Linha>[] = [
    { id: 'op', titulo: 'Oportunidade', texto: (l) => String(l.op.numero), numero: true },
    { id: 'controle', titulo: 'Controle', texto: (l) => l.op.controle },
    { id: 'fornecedor', titulo: 'Fornecedor', texto: (l) => cad.nomeBP(l.op.fornecedorBP) },
    { id: 'fazenda', titulo: 'Fazenda', texto: (l) => cad.nomeFazenda(l.op.fazendaId) },
    { id: 'situacao', titulo: 'Situação', texto: (l) => situacaoNegociacao(l.neg) },
    { id: 'embarque', titulo: 'Embarque', texto: (l) => dataBR(l.neg.dataEmbarque) },
    { id: 'cab', titulo: 'Cabeças', texto: (l) => num(l.cabecas, 0), numero: true },
    { id: 'arrobas', titulo: 'Total @', texto: (l) => num(l.arrobas), numero: true },
    { id: 'preco', titulo: 'R$/@', texto: (l) => num(l.precoArroba), numero: true },
    { id: 'valor', titulo: 'Valor total', texto: (l) => brl(l.valor), numero: true },
    { id: 'corretor', titulo: 'Corretor', texto: (l) => (l.op.corretorBP ? cad.nomeBP(l.op.corretorBP) : ''), visivel: false },
  ];

  return (
    <section className="painel">
      <h2>Negociações de compra</h2>
      <p className="sub">A negociação nasce da oportunidade marcada como "Compra Negociada = Sim".</p>
      <TabelaPaginada
        linhas={linhas}
        colunas={colunas}
        chave={(l) => l.neg.id}
        aoAbrir={(l) => nav(`/oportunidades/${l.op.id}/negociacao`)}
        nomeExportacao="negociacoes"
        buscaPlaceholder="Pesquisa rápida: nº, controle, fornecedor"
        vazio="Nenhuma negociação ainda."
      />
    </section>
  );
}
