import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { pendenciasDe, salvarDesembarque } from '../dados/compra';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import type { Desembarque, OcorrenciaDesembarque } from '../dominio/compra/tipos';
import { quantidadeNaGTA, type ErroValidacao } from '../dominio/compra/validacoes';
import { CampoNumero } from '../ui/CampoNumero';
import { useCadastros } from '../ui/cadastros';
import { dataBR, dataHoraBR } from '../ui/formato';
import { ListaErros } from '../ui/ListaErros';
import { EscolherLocal } from './LocaisRecepcao';

/** vazio = ainda não lançado (diferente de zero) */
type Lancamento = { vivos?: number; mortos?: number; faltantes?: number };
const CAMPOS = [['vivos', 'Vivos'], ['mortos', 'Mortos'], ['faltantes', 'Faltantes']] as const;

export default function TelaDesembarque() {
  const { gtaId = '' } = useParams();
  const nav = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const dados = useLiveQuery(async () => {
    const g = await banco.gtas.get(gtaId);
    if (!g) return null;
    const neg = await banco.negociacoes.get(g.negociacaoId);
    return { g, op: neg && (await banco.oportunidades.get(neg.oportunidadeId)), d: await banco.desembarques.where('gtaId').equals(gtaId).first() };
  }, [gtaId]);

  const [linhas, setLinhas] = useState<Record<string, Lancamento>>({});
  const [excedentes, setExcedentes] = useState<Desembarque['excedentes']>([]);
  const [ocorrencias, setOcorrencias] = useState<OcorrenciaDesembarque[]>([]);
  const [tipoDestino, setTipoDestino] = useState<Desembarque['tipoDestino']>('Curral');
  const [destino, setDestino] = useState('');
  const [lote, setLote] = useState('');
  const [ids, setIds] = useState('');
  const [erros, setErros] = useState<ErroValidacao[]>([]);

  const gravado = dados?.d;
  useEffect(() => {
    if (!gravado) return;
    setLinhas(Object.fromEntries(gravado.linhas.map((l) => [l.categoriaGTA, l])));
    setExcedentes(gravado.excedentes);
    setOcorrencias(gravado.ocorrencias);
    setTipoDestino(gravado.tipoDestino);
    setDestino(gravado.destino);
    setLote(gravado.loteRecepcao ?? '');
    setIds(gravado.idsNaoRecebidos?.join(', ') ?? '');
  }, [gravado]);

  if (dados === undefined) return <section className="painel"><p>Carregando…</p></section>;
  if (!dados) return <section className="painel"><p>GTA não encontrada.</p><Link className="voltar" to="/desembarque">Voltar para o desembarque</Link></section>;
  const { g, op, d } = dados;
  const pode = d ? u.perfis.includes('gestor') : podeMexer(u, 'desembarque');
  const ausentes = Object.values(linhas).reduce((s, l) => s + (l.mortos ?? 0) + (l.faltantes ?? 0), 0);
  const desc = (c: string) => cad.categorias.find((x) => x.codigo === c)?.descricao ?? c;
  const daGTA = g.linhas.map((l) => l.categoriaGTA);

  async function salvar() {
    const falta = g.linhas.filter((l) => CAMPOS.every(([c]) => linhas[l.categoriaGTA]?.[c] == null)).map((l) => ({ campo: l.categoriaGTA, mensagem: `Lance vivos, mortos e faltantes de ${desc(l.categoriaGTA)}.` }));
    if (falta.length) { setErros(falta); return; }
    try {
      await salvarDesembarque(banco, u, {
        gtaId: g.id, tipoDestino, destino, loteRecepcao: lote, excedentes, ocorrencias, idsNaoRecebidos: ausentes ? ids.split(/[,;\s]+/) : [],
        linhas: g.linhas.map((l) => {
          const x = linhas[l.categoriaGTA] ?? {};
          return { categoriaGTA: l.categoriaGTA, vivos: x.vivos ?? 0, mortos: x.mortos ?? 0, faltantes: x.faltantes ?? 0 };
        }),
      });
      nav('/desembarque', { state: { aviso: `Desembarque da GTA ${g.numeroGTA} gravado e encerrado.` } });
    } catch (e) {
      setErros(pendenciasDe(e));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="tela-oportunidade">
      <section className="painel">
        <Link to="/desembarque" className="voltar">Voltar para o desembarque</Link>
        <h2>Desembarque da GTA {g.numeroGTA}</h2>
        <p className="sub">
          {cad.nomeBP(g.fornecedorBP)} · {cad.nomeFazenda(g.fazendaId)} · oportunidade nº {op?.numero ?? '—'} · validade {dataBR(g.dataValidade)}.
          {' '}Data, hora e usuário são gravados automaticamente.
        </p>
        {d && <p className="info">Desembarque já gravado em {dataHoraBR(d.criadoEm)}{d.alteradoEm && ` (corrigido em ${dataHoraBR(d.alteradoEm)})`}. {pode ? 'Salvar de novo grava uma correção no log.' : 'Só o Gestor corrige.'}</p>}
        <ListaErros erros={erros} />
        <div className="grade-cartoes">
          {g.linhas.map((l) => {
            const x = linhas[l.categoriaGTA] ?? {};
            const total = quantidadeNaGTA(l);
            const resta = total - (x.vivos ?? 0) - (x.mortos ?? 0) - (x.faltantes ?? 0);
            return (
              <fieldset className="cartao" key={l.categoriaGTA} data-campo={l.categoriaGTA} disabled={!pode}>
                <div className="cabeca"><strong>{desc(l.categoriaGTA)}</strong><span>{total} na GTA</span></div>
                <div className="linha3">
                  {CAMPOS.map(([c, rot]) => (
                    <label key={c}>{rot}
                      <CampoNumero inteiro valor={x[c]} placeholder="0" aoMudar={(n) => { setLinhas({ ...linhas, [l.categoriaGTA]: { ...x, [c]: n } }); setErros([]); }} />
                    </label>
                  ))}
                </div>
                <div className="cabeca">
                  <span className={resta === 0 ? 'positivo' : 'negativo'}>{resta === 0 ? 'Confere com a GTA' : resta > 0 ? `Falta lançar ${resta}` : `Passou ${-resta}: registre como excedente`}</span>
                  {pode && resta === total && <button type="button" className="link" onClick={() => setLinhas({ ...linhas, [l.categoriaGTA]: { vivos: total, mortos: 0, faltantes: 0 } })}>Todos vivos</button>}
                </div>
              </fieldset>
            );
          })}
        </div>
      </section>

      <section className="painel">
        <h3>Destino na fazenda</h3>
        <fieldset className="grade-campos" disabled={!pode}>
          <label>Tipo de destino
            <select value={tipoDestino} onChange={(e) => { setTipoDestino(e.target.value as Desembarque['tipoDestino']); setDestino(''); }}><option>Curral</option><option>Pasto</option><option>Confinamento</option></select>
          </label>
          <EscolherLocal rotulo={tipoDestino === 'Pasto' ? 'Pasto' : 'Destino (baia)'} campo="destino" uso="destino" tipoDestino={tipoDestino} fazendaId={g.fazendaId} valor={destino} aoMudar={(x) => { setDestino(x); setErros([]); }} travado={!pode} />
          <EscolherLocal rotulo="Lote de recepção (opcional)" campo="loteRecepcao" uso="lote" fazendaId={g.fazendaId} valor={lote} aoMudar={setLote} travado={!pode} />
        </fieldset>
        {ausentes > 0 && (
          <label data-campo="idsNaoRecebidos">IDs dos {ausentes} mortos/faltantes (separe por vírgula)
            <input value={ids} readOnly={!pode} placeholder="Se já souber quais são" onChange={(e) => setIds(e.target.value)} />
            <small className="dica">Ficam fora da entrada individual do Multbovinos.</small>
          </label>
        )}

        <h3>Excedentes</h3>
        <p className="sub">Animais que chegaram a mais do que a GTA. Ficam registrados à parte.</p>
        {excedentes.map((x, k) => (
          <fieldset className="linha-lancamento" key={k} disabled={!pode}>
            <select aria-label="Categoria do excedente" value={x.categoriaGTA} onChange={(e) => setExcedentes(excedentes.map((y, j) => (j === k ? { ...y, categoriaGTA: e.target.value } : y)))}>
              {cad.categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
            </select>
            <CampoNumero inteiro rotulo="Quantidade excedente" valor={x.quantidade || undefined} placeholder="0" aoMudar={(n) => setExcedentes(excedentes.map((y, j) => (j === k ? { ...y, quantidade: n ?? 0 } : y)))} />
            <button type="button" className="btn-icone" aria-label="Remover excedente" onClick={() => setExcedentes(excedentes.filter((_, j) => j !== k))}>×</button>
          </fieldset>
        ))}
        {pode && <button type="button" className="btn-sec" onClick={() => setExcedentes([...excedentes, { categoriaGTA: daGTA[0], quantidade: 0 }])}>+ Excedente</button>}

        <h3>Condições dos animais e sinistros</h3>
        <p className="sub">Se chegou tudo certo, deixe em branco. Só aparecem as categorias desta GTA.</p>
        {ocorrencias.map((o, k) => {
          const muda = (p: Partial<OcorrenciaDesembarque>) => setOcorrencias(ocorrencias.map((y, j) => (j === k ? { ...y, ...p } : y)));
          return (
            <fieldset className="linha-lancamento ocorrencia" key={k} disabled={!pode}>
              <select aria-label="Tipo" value={o.tipo} onChange={(e) => muda({ tipo: e.target.value as OcorrenciaDesembarque['tipo'] })}><option value="condicao">Condição</option><option value="sinistro">Sinistro</option></select>
              <select aria-label="Categoria" value={o.categoriaGTA} onChange={(e) => muda({ categoriaGTA: e.target.value })}>{daGTA.map((c) => <option key={c} value={c}>{desc(c)}</option>)}</select>
              <input aria-label="Descrição" placeholder="Descrição" value={o.descricao} onChange={(e) => muda({ descricao: e.target.value })} />
              <CampoNumero inteiro rotulo="Quantidade" valor={o.quantidade || undefined} placeholder="0" aoMudar={(n) => muda({ quantidade: n ?? 0 })} />
              <button type="button" className="btn-icone" aria-label="Remover ocorrência" onClick={() => setOcorrencias(ocorrencias.filter((_, j) => j !== k))}>×</button>
            </fieldset>
          );
        })}
        {pode && <button type="button" className="btn-sec" onClick={() => setOcorrencias([...ocorrencias, { tipo: 'condicao', categoriaGTA: daGTA[0], descricao: '', quantidade: 1 }])}>+ Ocorrência</button>}
        {pode && (
          <div className="acoes-rodape">
            <button className="btn grande" onClick={salvar}>{d ? 'Salvar correção' : 'Gravar desembarque'}</button>
          </div>
        )}
      </section>
    </div>
  );
}
