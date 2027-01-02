import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { banco } from '../../src/dados/banco-local';
import { errosDe } from '../../src/dados/compra';
import { criarRevisao, excluirRascunho, salvarRascunho, tornarVigente, type Mudanca } from '../../src/dados/orcamento';
import { useUsuario } from '../../src/dados/sessao';
import { ehGestor } from '../../src/dominio/acessos';
import { hojeISO } from '../../src/dominio/compra/datas';
import { lerPlanilhaCompleta } from '../../src/dominio/orcamento/planilha-plano';
import { completo, type OrcamentoCompleto } from '../../src/dominio/orcamento/plano';
import type { FazendaOrcamento, RebanhoMes } from '../../src/dominio/orcamento/rebanho';
import { lerExcel } from '../../src/integracoes/ler-excel';
import { Erros } from '../../venda/src/ui';

export const NOME: Record<FazendaOrcamento, string> = { Verde: 'Verde', Serrinha: 'Serrinha', JB: 'Jotabasso' };
export const FAZENDAS = (['Verde', 'Serrinha', 'JB'] as const).map((id) => ({ id, nome: NOME[id] }));
export const SITUACAO = { rascunho: 'rascunho', vigente: 'oficial', substituido: 'substituída' } as const;
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** troca um item da lista; `null` tira */
export const trocar = <T extends { id: string }>(v: T[], id: string, x: Partial<T> | null): T[] => (x ? v.map((y) => (y.id === id ? { ...y, ...x } : y)) : v.filter((y) => y.id !== id));

interface Estado {
  /** a versão aberta, já com o que foi digitado e ainda não foi salvo */
  o: OrcamentoCompleto; versoes: OrcamentoCompleto[]; real: RebanhoMes[]; hoje: string;
  gestor: boolean; edita: boolean; sujo: boolean;
  mudar: (m: Mudanca) => void; abrir: (id: string) => void; nova: () => void; oficial: () => void; excluir: () => void;
}
const Contexto = createContext<Estado | null>(null);
export const useOrcamento = () => useContext(Contexto)!;
const CHAVE = 'orcamento.versao';

/** Uma cópia só para todas as abas: dá para ir de uma a outra antes de salvar, e as contas já mostram o que foi digitado. */
export function Orcamento({ children }: { children: ReactNode }) {
  const u = useUsuario();
  const gestor = ehGestor(u);
  const dados = useLiveQuery(async () => ({ versoes: await banco.orcamentos.toArray(), real: await banco.rebanho.toArray() }), []);
  const [id, setId] = useState(() => sessionStorage.getItem(CHAVE) ?? '');
  const [mud, setMud] = useState<Mudanca>({});
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const sujo = Object.keys(mud).length > 0;
  useEffect(() => {
    if (!sujo) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', avisar);
    return () => removeEventListener('beforeunload', avisar);
  }, [sujo]);
  if (!dados) return <p className="carregando">Carregando…</p>;

  const versoes = dados.versoes.map(completo).sort((a, b) => b.ano - a.ano || b.criadoEm.localeCompare(a.criadoEm));
  const gravado = versoes.find((x) => x.id === id) ?? versoes.find((x) => x.situacao === 'vigente') ?? versoes[0];
  const tentar = async (f: () => Promise<unknown>) => { setErros([]); setSalvando(true); try { await f(); return true; } catch (x) { setErros(errosDe(x)); return false; } finally { setSalvando(false); } };
  const abrirJa = (x: string) => { setMud({}); setErros([]); setId(x); sessionStorage.setItem(CHAVE, x); };
  const podeSair = () => !sujo || confirm('Há mudanças não salvas nesta versão. Sair sem salvar?');
  const salvar = () => tentar(async () => { await salvarRascunho(banco, u, gravado.id, mud); setMud({}); });
  const criar = (p: Mudanca) => tentar(async () => {
    const ano = gravado?.ano ?? Number(hojeISO().slice(0, 4));
    abrirJa(await criarRevisao(banco, u, { ...p, ano, nome: versoes.length ? `Revisão ${versoes.length}` : `Orçamento ${ano}` }));
  });
  const planilha = (principal: boolean) => <label className={'arquivo ' + (principal ? 'btn' : 'btn-sec')}>Ler planilha<input type="file" accept=".xlsx" onChange={(e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (f && podeSair()) void tentar(async () => criar(lerPlanilhaCompleta(await lerExcel(f))));
  }} /></label>;

  if (!gravado) return (
    <section className="painel">
      <h1>Orçamento</h1>
      {gestor ? <><p className="sub">Escolha a planilha de volume de animais, salva como Pasta de Trabalho do Excel (.xlsx). A leitura cria um rascunho com rebanho, insumos, dietas, desempenho, pastos e protocolos para você conferir.</p>
        <div className="botoes">{planilha(true)}<button type="button" className="btn-sec" onClick={() => void criar({})}>Começar em branco</button></div></> : <p>O Gestor ainda não colocou o orçamento.</p>}
      <Erros e={erros} />
    </section>
  );

  const o = { ...gravado, ...mud };
  const edita = gestor && gravado.situacao === 'rascunho';
  const estado: Estado = {
    o, versoes, real: dados.real.filter((r) => r.mes.startsWith(String(o.ano))), hoje: hojeISO(), gestor, edita, sujo,
    mudar: (m) => edita && setMud((a) => ({ ...a, ...m })),
    abrir: (x) => { if (podeSair()) abrirJa(x); },
    nova: () => { if (podeSair()) void criar(gravado); },
    oficial: () => { if (confirm(`Tornar "${o.nome}" o orçamento oficial de ${o.ano}? Ele não poderá mais ser mudado.`)) void (async () => { if (sujo && !(await salvar())) return; await tentar(() => tornarVigente(banco, u, gravado.id)); })(); },
    excluir: () => { if (confirm(`Excluir o rascunho "${o.nome}"?`)) void tentar(async () => { await excluirRascunho(banco, u, gravado.id); abrirJa(''); }); },
  };
  return (
    <Contexto.Provider value={estado}>
      <div className="barra-versao">
        <label>Versão<select value={gravado.id} onChange={(e) => estado.abrir(e.target.value)}>{versoes.map((x) => <option key={x.id} value={x.id}>{x.nome} · {x.ano} ({SITUACAO[x.situacao]})</option>)}</select></label>
        {gestor && <div className="botoes">{planilha(false)}<button type="button" className="btn-sec" onClick={estado.nova}>Nova revisão</button></div>}
        {gestor && !edita && <p>Esta versão não muda mais. Para alterar, crie uma nova revisão.</p>}
      </div>
      <Erros e={erros} />
      {children}
      {sujo && <div className="barra-rascunho" role="status"><span>Mudanças não salvas</span><button type="button" className="btn-sec" onClick={() => confirm('Desfazer o que não foi salvo?') && setMud({})}>Desfazer</button><button type="button" className="btn" disabled={salvando} onClick={() => void salvar()}>{salvando ? 'Salvando…' : 'Salvar'}</button></div>}
    </Contexto.Provider>
  );
}
