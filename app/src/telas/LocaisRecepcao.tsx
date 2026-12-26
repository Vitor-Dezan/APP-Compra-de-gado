import { useState } from 'react';
import { banco } from '../dados/banco-local';
import { criarLocais, podeCadastrarLocal, usarLocal } from '../dados/cadastros';
import { errosDe } from '../dados/compra';
import { useUsuario } from '../dados/sessao';
import type { LocalRecepcao } from '../dominio/compra/tipos';
import { CampoNumero } from '../ui/CampoNumero';
import { useCadastros } from '../ui/cadastros';
import { num } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';

const TIPOS = ['Curral', 'Pasto', 'Confinamento'] as const;
const vazio = { nome: '', capacidade: undefined as number | undefined };

/** Baias e lotes de recepção de cada fazenda, usados no desembarque. */
export function LocaisRecepcao() {
  const u = useUsuario();
  const cad = useCadastros();
  const pode = podeCadastrarLocal(u);
  const [d, setD] = useState<Omit<LocalRecepcao, 'id'>>({ fazendaId: 'Verde', uso: 'destino', tipoDestino: 'Curral', ...vazio });
  const [msg, setMsg] = useState<{ ok?: string; erros?: string[] }>({});

  async function tentar(f: () => Promise<string>) {
    try { setMsg({ ok: await f() }); } catch (e) { setMsg({ erros: errosDe(e) }); }
  }
  const criar = () => tentar(async () => {
    const n = await criarLocais(banco, u, d);
    setD({ ...d, ...vazio });
    return n.length > 1 ? `${n.length} cadastrados: ${n.map((x) => x.nome).join(', ')}.` : `${n[0].nome} cadastrado.`;
  });

  const colunas: Coluna<LocalRecepcao>[] = [
    { id: 'nome', titulo: 'Nome', texto: (l) => l.nome },
    { id: 'uso', titulo: 'Usado como', texto: (l) => (l.uso === 'lote' ? 'Lote de recepção' : l.tipoDestino ?? 'Destino') },
    { id: 'faz', titulo: 'Fazenda', texto: (l) => cad.nomeFazenda(l.fazendaId) },
    { id: 'cap', titulo: 'Capacidade (cab.)', numero: true, texto: (l) => (l.capacidade ? num(l.capacidade, 0) : '—') },
    { id: 'sit', titulo: 'Situação', texto: (l) => (l.inativo ? 'Fora de uso' : 'Em uso') },
    ...(pode ? [{
      id: 'acao', titulo: 'Mudar', texto: () => '',
      celula: (l: LocalRecepcao) => <button type="button" className="link" onClick={() => tentar(async () => { await usarLocal(banco, u, l.id, !!l.inativo); return `${l.nome}: ${l.inativo ? 'em uso' : 'fora de uso'}.`; })}>{l.inativo ? 'Voltar a usar' : 'Tirar de uso'}</button>,
    }] : []),
  ];

  return (
    <section className="painel" data-campo="locaisRecepcao">
      <h3>Baias e lotes de recepção</h3>
      <p className="sub">Onde o gado é recebido em cada fazenda. Aparecem para escolher no desembarque.</p>
      {msg.ok && <p className="ok" role="status">{msg.ok}</p>}
      {!!msg.erros?.length && <ul className="erros" role="alert">{msg.erros.map((e) => <li key={e}>{e}</li>)}</ul>}
      {pode && (
        <form className="grade-campos" onSubmit={(e) => { e.preventDefault(); void criar(); }}>
          <label>Fazenda
            <select value={d.fazendaId} onChange={(e) => setD({ ...d, fazendaId: e.target.value as LocalRecepcao['fazendaId'] })}>
              {cad.fazendas.map((f) => <option key={f.id} value={f.id}>{f.descricao}</option>)}
            </select>
          </label>
          <label>O que é
            <select value={d.uso === 'lote' ? 'lote' : d.tipoDestino} onChange={(e) => setD({ ...d, uso: e.target.value === 'lote' ? 'lote' : 'destino', tipoDestino: e.target.value === 'lote' ? undefined : e.target.value as LocalRecepcao['tipoDestino'] })}>
              {TIPOS.map((x) => <option key={x} value={x}>{x === 'Curral' ? 'Baia ou curral' : x}</option>)}
              <option value="lote">Lote de recepção</option>
            </select>
          </label>
          <label>Nome<input value={d.nome} placeholder="Ex.: RCP1-12, RCP1-13" onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
          <label>Capacidade (cab., opcional)<CampoNumero inteiro valor={d.capacidade} aoMudar={(n) => setD({ ...d, capacidade: n })} /></label>
          <div><button className="btn" type="submit">Cadastrar</button></div>
        </form>
      )}
      <TabelaPaginada linhas={cad.locais} colunas={colunas} chave={(l) => l.id} nomeExportacao="baias-e-lotes-recepcao" buscaPlaceholder="Nome ou fazenda" vazio="Nenhuma baia cadastrada." />
    </section>
  );
}

/** Escolhe do cadastro; "Cadastrar" abre o nome ali mesmo, sem sair do desembarque. */
export function EscolherLocal(p: {
  rotulo: string; uso: LocalRecepcao['uso']; tipoDestino?: LocalRecepcao['tipoDestino']; fazendaId: LocalRecepcao['fazendaId'];
  valor: string; aoMudar: (nome: string) => void; campo: string; travado?: boolean;
}) {
  const u = useUsuario();
  const cad = useCadastros();
  const [novo, setNovo] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const lista = cad.locais.filter((l) => !l.inativo && l.fazendaId === p.fazendaId && l.uso === p.uso && (p.uso === 'lote' || l.tipoDestino === p.tipoDestino));
  const nome = p.uso === 'lote' ? 'lote' : p.tipoDestino === 'Pasto' ? 'pasto' : 'baia';

  async function criar() {
    try {
      const [x] = await criarLocais(banco, u, { fazendaId: p.fazendaId, uso: p.uso, tipoDestino: p.tipoDestino, nome: novo ?? '' });
      p.aoMudar(x.nome);
      setNovo(null);
      setErro('');
    } catch (e) { setErro(errosDe(e).join(' ')); }
  }
  return (
    <div data-campo={p.campo}>
      <label>{p.rotulo}
        <select value={p.valor} disabled={p.travado} onChange={(e) => p.aoMudar(e.target.value)}>
          <option value="">{p.uso === 'lote' ? 'Sem lote' : 'Escolha…'}</option>
          {p.valor && !lista.some((l) => l.nome === p.valor) && <option value={p.valor}>{p.valor}</option>}
          {lista.map((l) => <option key={l.id} value={l.nome}>{l.nome}{l.capacidade ? ` (${num(l.capacidade, 0)} cab.)` : ''}</option>)}
        </select>
      </label>
      {!p.travado && podeCadastrarLocal(u) && (novo === null
        ? <button type="button" className="link" onClick={() => setNovo('')}>Cadastrar {nome === 'baia' ? 'baia nova' : nome + ' novo'}</button>
        : <div className="cadastro-rapido">
          <input autoFocus aria-label={`Nome: ${nome}`} placeholder={p.uso === 'lote' ? 'Ex.: LOTE 01' : 'Ex.: RCP1-12'} value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void criar(); } }} />
          <button type="button" className="btn-sec" onClick={criar}>Cadastrar</button>
          <button type="button" className="link" onClick={() => { setNovo(null); setErro(''); }}>Cancelar</button>
        </div>)}
      {erro && <small className="negativo" role="alert">{erro}</small>}
    </div>
  );
}
