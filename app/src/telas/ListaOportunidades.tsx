import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { ROTULO_STATUS } from '../dominio/compra/status';
import type { AnimalPesado, Oportunidade, StatusCompra } from '../dominio/compra/tipos';
import { visaoOportunidade } from '../dominio/compra/visao-oportunidade';
import { useCadastros } from '../ui/cadastros';
import { brl, dataBR, num } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';

type Linha = Oportunidade & { cab: number; arrobas: number; valor: number; mediaNeg: number };

export default function ListaOportunidades() {
  const u = useUsuario();
  const nav = useNavigate();
  const cad = useCadastros();
  const ops = useLiveQuery(() => banco.oportunidades.orderBy('numero').reverse().toArray(), []);
  // animais pesados por oportunidade: depois da pesagem a lista usa o peso real
  const pesados = useLiveQuery(async () => {
    const mapas = await banco.mapas.toArray();
    const opDoMapa = new Map(mapas.map((m) => [m.id, m.oportunidadeId]));
    const porOp = new Map<string, AnimalPesado[]>();
    for (const a of await banco.animais.toArray()) {
      const opId = opDoMapa.get(a.mapaId);
      if (opId) porOp.set(opId, [...(porOp.get(opId) ?? []), a]);
    }
    return porOp;
  }, []);
  const [fStatus, setFStatus] = useState<StatusCompra | ''>('');
  const [fFazenda, setFFazenda] = useState('');
  const [fNegociada, setFNegociada] = useState<'' | 'sim' | 'nao' | 'pendente'>('');

  const linhas = useMemo<Linha[]>(
    () =>
      (ops ?? [])
        .filter((o) => !fStatus || o.status === fStatus)
        .filter((o) => !fFazenda || o.fazendaId === fFazenda)
        .filter(
          (o) =>
            !fNegociada ||
            (fNegociada === 'sim' ? o.compraNegociada === true : fNegociada === 'nao' ? o.compraNegociada === false : o.compraNegociada == null),
        )
        .map((o) => {
          const v = visaoOportunidade(o, pesados?.get(o.id) ?? []).indicadores;
          return { ...o, cab: v.cabecas, arrobas: v.totalArrobas, valor: v.valorAnimais, mediaNeg: v.mediaValorNegociado };
        }),
    [ops, pesados, fStatus, fFazenda, fNegociada],
  );

  const colunas: Coluna<Linha>[] = [
    { id: 'numero', titulo: 'Nº', texto: (o) => String(o.numero), numero: true },
    { id: 'fornecedor', titulo: 'Fornecedor', texto: (o) => cad.nomeBP(o.fornecedorBP) },
    { id: 'fazenda', titulo: 'Fazenda', texto: (o) => cad.nomeFazenda(o.fazendaId) },
    { id: 'status', titulo: 'Status', texto: (o) => ROTULO_STATUS[o.status], celula: (o) => <span className={'chip st-' + o.status}>{ROTULO_STATUS[o.status]}</span> },
    { id: 'cab', titulo: 'Cabeças', texto: (o) => num(o.cab, 0), numero: true },
    { id: 'arrobas', titulo: 'Total @', texto: (o) => num(o.arrobas), numero: true },
    { id: 'mediaNeg', titulo: 'Média R$/@', texto: (o) => num(o.mediaNeg), numero: true },
    { id: 'valor', titulo: 'Valor animais', texto: (o) => brl(o.valor), numero: true, visivel: false },
    { id: 'corretor', titulo: 'Corretor', texto: (o) => cad.nomeBP(o.corretorBP), visivel: false },
    { id: 'criado', titulo: 'Criada em', texto: (o) => dataBR(o.criadoEm), visivel: false },
  ];

  return (
    <section className="painel">
      <div className="titulo-acoes">
        <h2>Oportunidades de compra</h2>
        {podeMexer(u, 'oportunidade') && <Link to="/oportunidades/nova" className="btn">+ Nova oportunidade</Link>}
      </div>
      {ops === undefined ? (
        <p className="sub">Carregando…</p>
      ) : (
        <TabelaPaginada
          linhas={linhas}
          colunas={colunas}
          chave={(o) => o.id}
          aoAbrir={(o) => nav('/oportunidades/' + o.id)}
          buscaPlaceholder="Pesquisa rápida: nº, fornecedor, nº BP"
          nomeExportacao="oportunidades"
          vazio="Nenhuma oportunidade encontrada."
          filtros={
            <>
              <label>
                Status
                <select value={fStatus} onChange={(e) => setFStatus(e.target.value as StatusCompra | '')}>
                  <option value="">Todos</option>
                  {Object.entries(ROTULO_STATUS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Fazenda
                <select value={fFazenda} onChange={(e) => setFFazenda(e.target.value)}>
                  <option value="">Todas</option>
                  {cad.fazendas.map((f) => (
                    <option key={f.id} value={f.id}>{f.descricao}</option>
                  ))}
                </select>
              </label>
              <label>
                Compra Negociada
                <select value={fNegociada} onChange={(e) => setFNegociada(e.target.value as typeof fNegociada)}>
                  <option value="">Todas</option>
                  <option value="pendente">Em aberto</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
              </label>
            </>
          }
        />
      )}
    </section>
  );
}
