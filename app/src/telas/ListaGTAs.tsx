import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { cabecasDaGTA } from '../dominio/compra/gta';
import type { Desembarque, GTA, Oportunidade } from '../dominio/compra/tipos';
import { useCadastros } from '../ui/cadastros';
import { dataBR } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';

interface Linha { g: GTA; op?: Oportunidade; d?: Desembarque }

async function carregar(): Promise<Linha[]> {
  const gtas = await banco.gtas.toArray();
  const negs = await banco.negociacoes.bulkGet(gtas.map((g) => g.negociacaoId));
  const ops = await banco.oportunidades.bulkGet(negs.map((n) => n?.oportunidadeId ?? ''));
  const ds = await banco.desembarques.toArray();
  return gtas.map((g, k) => ({ g, op: ops[k], d: ds.find((x) => x.gtaId === g.id) })).sort((a, b) => b.g.criadoEm.localeCompare(a.g.criadoEm));
}

function colunasBase(cad: ReturnType<typeof useCadastros>): Coluna<Linha>[] {
  return [
    { id: 'n', titulo: 'Nº da GTA', texto: (l) => l.g.numeroGTA },
    { id: 's', titulo: 'Série', texto: (l) => l.g.serie },
    { id: 'op', titulo: 'Oportunidade', texto: (l) => String(l.op?.numero ?? '—') },
    { id: 'f', titulo: 'Fornecedor', texto: (l) => cad.nomeBP(l.g.fornecedorBP) },
    { id: 'faz', titulo: 'Fazenda', texto: (l) => cad.nomeFazenda(l.g.fazendaId) },
    { id: 'cab', titulo: 'Cabeças', numero: true, texto: (l) => String(cabecasDaGTA(l.g)) },
    { id: 'val', titulo: 'Validade', texto: (l) => dataBR(l.g.dataValidade) },
  ];
}

export default function ListaGTAs() {
  const nav = useNavigate();
  const cad = useCadastros();
  const linhas = useLiveQuery(carregar, []) ?? [];
  return (
    <section className="painel">
      <h2>GTAs de compra</h2>
      <p className="sub">A GTA é lançada na aba GTAs da negociação aprovada e já fica vinculada a ela.</p>
      <TabelaPaginada
        linhas={linhas}
        colunas={[...colunasBase(cad), { id: 'sit', titulo: 'Desembarque', texto: (l) => (l.d ? 'Concluído' : 'Pendente') }]}
        chave={(l) => l.g.id}
        aoAbrir={(l) => l.op && nav(`/oportunidades/${l.op.id}/gta/${l.g.id}`)}
        nomeExportacao="gtas"
        buscaPlaceholder="Pesquisa rápida: nº da GTA, fornecedor"
        vazio="Nenhuma GTA lançada."
      />
    </section>
  );
}

/** Recepção na fazenda: só as GTAs que ainda não foram desembarcadas. */
export function ListaDesembarque() {
  const nav = useNavigate();
  const cad = useCadastros();
  const linhas = (useLiveQuery(carregar, []) ?? []).filter((l) => !l.d);
  return (
    <section className="painel">
      <h2>Desembarque</h2>
      <p className="sub">Só aparecem as GTAs com desembarque pendente. Toque na GTA para lançar a chegada. Funciona sem internet.</p>
      <TabelaPaginada
        linhas={linhas}
        colunas={colunasBase(cad)}
        chave={(l) => l.g.id}
        aoAbrir={(l) => nav('/desembarque/' + l.g.id)}
        nomeExportacao="desembarques-pendentes"
        buscaPlaceholder="Pesquisa rápida: nº da GTA, fornecedor"
        vazio="Nenhuma GTA aguardando desembarque."
      />
    </section>
  );
}
