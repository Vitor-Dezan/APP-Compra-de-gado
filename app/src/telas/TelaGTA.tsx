import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { carregarCompra, excluirGTA, pendenciasDe, salvarGTA } from '../dados/compra';
import { novoId } from '../dados/oportunidades';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import { avisosGTA, cabecasDaGTA, linhasPendentesGTA } from '../dominio/compra/gta';
import type { GTA, LinhaGTA } from '../dominio/compra/tipos';
import { CampoNumero } from '../ui/CampoNumero';
import { useCadastros } from '../ui/cadastros';
import { ListaErros } from '../ui/ListaErros';
import type { ErroValidacao } from '../dominio/compra/validacoes';

const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

/** GTA de compra: ao salvar já fica vinculada à negociação (sem aprovação). */
export default function TelaGTA() {
  const { id = '', gtaId = '' } = useParams();
  const nova = gtaId === 'nova';
  const nav = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const compra = useLiveQuery(() => carregarCompra(banco, id), [id]);
  const fornecedorBP = compra?.op.fornecedorBP;
  const parceiro = useLiveQuery(async () => (fornecedorBP ? (await banco.parceiros.get(fornecedorBP)) ?? null : undefined), [fornecedorBP]);
  const [g, setG] = useState<GTA | null>(null);
  const [erros, setErros] = useState<ErroValidacao[]>([]);

  useEffect(() => { setG(null); setErros([]); }, [id, gtaId]);
  useEffect(() => {
    if (g || !compra?.neg || parceiro === undefined) return;
    const { op, neg, gtas } = compra;
    if (!nova) { setG(gtas.find((x) => x.id === gtaId) ?? null); return; }
    setG({
      id: novoId(), negociacaoId: neg.id, fazendaId: op.fazendaId, fornecedorBP: op.fornecedorBP,
      endereco: [parceiro?.endereco, parceiro?.municipio].filter(Boolean).join(' - ') || undefined, uf: parceiro?.uf ?? '',
      numeroGTA: '', serie: '', especie: 'BOVINO', meioTransporte: 'Rodoviário', finalidade: 'Engorda', dataEmissao: '', dataValidade: '',
      linhas: linhasPendentesGTA(op.itens, gtas, cad.categorias), criadoEm: '', criadoPor: '',
    });
  }, [compra, parceiro, nova, gtaId, g, cad.categorias]);

  if (compra === undefined) return <section className="painel"><p>Carregando…</p></section>;
  if (!compra?.neg) {
    return (
      <section className="painel">
        <p>Esta oportunidade ainda não tem negociação.</p>
        <Link className="voltar" to="/negociacoes">Voltar para a negociação</Link>
      </section>
    );
  }
  if (!g) return <section className="painel"><p>GTA não encontrada.</p><Link className="voltar" to={`/oportunidades/${id}/negociacao`}>Voltar para a negociação</Link></section>;

  const { op, gtas, desembarques } = compra;
  const desembarcada = desembarques.some((d) => d.gtaId === g.id);
  const comPedido = !nova && !!op.numeroPedidoSAP;
  const pode = podeMexer(u, 'gta') && !desembarcada && !comPedido && op.status !== 'compra_finalizada';
  const avisos = avisosGTA(op.itens, [...gtas.filter((x) => x.id !== g.id), g], cad.categorias);
  const mudar = (p: Partial<GTA>) => { setG({ ...g, ...p }); setErros([]); };
  const mudarLinha = (k: number, p: Partial<LinhaGTA>) => mudar({ linhas: g.linhas.map((l, j) => (j === k ? { ...l, ...p } : l)) });
  const usadas = g.linhas.map((l) => l.categoriaGTA);
  const livre = cad.categorias.find((c) => !usadas.includes(c.codigo));

  async function salvar() {
    try {
      await salvarGTA(banco, u, { ...g!, numeroGTA: g!.numeroGTA.trim(), serie: g!.serie.trim().toUpperCase() });
      nav(`/oportunidades/${id}/negociacao`, { state: { aviso: `GTA ${g!.numeroGTA.trim()} salva e vinculada à negociação.`, aba: 'GTAs' } });
    } catch (e) {
      setErros(pendenciasDe(e));
    }
  }
  async function excluir() {
    if (!confirm(`Excluir a GTA ${g!.numeroGTA}? Fica registrado no log.`)) return;
    try {
      await excluirGTA(banco, u, g!.id);
      nav(`/oportunidades/${id}/negociacao`, { state: { aviso: 'GTA excluída.', aba: 'GTAs' } });
    } catch (e) {
      setErros(pendenciasDe(e));
    }
  }

  return (
    <div className="tela-oportunidade">
      <section className="painel">
        <div className="titulo-acoes">
          <div>
            <Link to={`/oportunidades/${id}/negociacao`} state={{ aba: 'GTAs' }} className="voltar">Voltar para a negociação nº {op.numero}</Link>
            <h2>{nova ? 'Nova GTA de compra' : `GTA ${g.numeroGTA}`}</h2>
            <p className="sub">Ao salvar, a GTA já fica vinculada à negociação e aparece no desembarque.</p>
          </div>
          <div className="botoes">
            {!nova && pode && <button className="btn-sec perigo" onClick={excluir}>Excluir</button>}
            {pode && <button className="btn" onClick={salvar}>Salvar GTA</button>}
          </div>
        </div>
        <ListaErros erros={erros} />
        {comPedido && !desembarcada && <p className="info">GTA congelada: o pedido SAP já foi informado. {op.status === 'compra_finalizada' ? 'Para corrigir, o Gestor reabre a compra.' : 'Para corrigir, apague antes o nº do pedido em Pedido SAP e fechamento.'}</p>}
        {desembarcada && <p className="info">Esta GTA já foi desembarcada e não pode mais ser alterada.</p>}
        <fieldset className="grade-campos" disabled={!pode}>
          <label>Fazenda<input readOnly tabIndex={-1} value={cad.nomeFazenda(g.fazendaId)} /></label>
          <label>Fornecedor<input readOnly tabIndex={-1} value={cad.nomeBP(g.fornecedorBP)} /></label>
          <label>Endereço<input value={g.endereco ?? ''} onChange={(e) => mudar({ endereco: e.target.value || undefined })} /></label>
          <label data-campo="uf">UF
            <select value={g.uf} onChange={(e) => mudar({ uf: e.target.value })}>
              <option value="">Escolha…</option>{UFS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label data-campo="numeroGTA">Número da GTA<input inputMode="numeric" value={g.numeroGTA} onChange={(e) => mudar({ numeroGTA: e.target.value })} /></label>
          <label data-campo="serie">Série<input value={g.serie} onChange={(e) => mudar({ serie: e.target.value })} /></label>
          <label>Espécie
            <select value={g.especie} onChange={(e) => mudar({ especie: e.target.value as GTA['especie'] })}><option>BOVINO</option><option>BUBALINO</option></select>
          </label>
          <label>Meio de transporte
            <select value={g.meioTransporte} onChange={(e) => mudar({ meioTransporte: e.target.value as GTA['meioTransporte'] })}>
              <option>Rodoviário</option><option>A pé</option><option>Ferroviário</option><option>Fluvial</option>
            </select>
          </label>
          <label>Finalidade
            <select value={g.finalidade} onChange={(e) => mudar({ finalidade: e.target.value as GTA['finalidade'] })}>
              <option>Engorda</option><option>Recria</option><option>Reprodução</option><option>Abate</option>
            </select>
          </label>
          <label data-campo="dataEmissao">Data de emissão<input type="date" value={g.dataEmissao} onChange={(e) => mudar({ dataEmissao: e.target.value })} /></label>
          <label data-campo="dataValidade">Data de validade<input type="date" value={g.dataValidade} onChange={(e) => mudar({ dataValidade: e.target.value })} /></label>
        </fieldset>
      </section>
      <section className="painel" data-campo="linhas">
        <div className="titulo-acoes">
          <h3>Animais por categoria · {cabecasDaGTA(g)} cab.</h3>
          {pode && livre && <button className="btn-sec" onClick={() => mudar({ linhas: [...g.linhas, { categoriaGTA: livre.codigo, machos: 0, femeas: 0 }] })}>+ Categoria</button>}
        </div>
        <p className="sub">Categoria de fêmeas só aceita fêmeas e categoria de machos só aceita machos.</p>
        {avisos.length > 0 && <p className="info">Diferença para a negociação: {avisos.join(' · ')}.</p>}
        <div className="tabela-rolagem">
          <table>
            <thead><tr><th>Categoria</th><th className="n">Machos</th><th className="n">Fêmeas</th><th></th></tr></thead>
            <tbody>
              {g.linhas.map((l, k) => {
                const sexo = cad.categorias.find((c) => c.codigo === l.categoriaGTA)?.sexo;
                return (
                  <tr key={k} data-campo={`linhas.${k}`}>
                    <td>
                      <select aria-label="Categoria" disabled={!pode} value={l.categoriaGTA} onChange={(e) => mudarLinha(k, { categoriaGTA: e.target.value })}>
                        {cad.categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
                      </select>
                      {(sexo === 'F' ? l.machos : l.femeas) > 0 && <small className="negativo">Esta categoria só aceita {sexo === 'F' ? 'fêmeas' : 'machos'}.</small>}
                    </td>
                    <td className="n" data-campo={`linhas.${k}.machos`}><CampoNumero inteiro rotulo="Machos" valor={l.machos || undefined} placeholder="0" somenteLeitura={!pode || (sexo === 'F' && !l.machos)} aoMudar={(n) => mudarLinha(k, { machos: n ?? 0 })} /></td>
                    <td className="n" data-campo={`linhas.${k}.femeas`}><CampoNumero inteiro rotulo="Fêmeas" valor={l.femeas || undefined} placeholder="0" somenteLeitura={!pode || (sexo === 'M' && !l.femeas)} aoMudar={(n) => mudarLinha(k, { femeas: n ?? 0 })} /></td>
                    <td>{pode && <button className="btn-icone" aria-label="Remover categoria" onClick={() => mudar({ linhas: g.linhas.filter((_, j) => j !== k) })}>×</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
