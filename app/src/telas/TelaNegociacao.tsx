import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { aprovarNegociacao, negociacaoDaOportunidade, reabrirNegociacao, salvarNegociacao } from '../dados/negociacoes';
import { abrirAnexo, ANEXOS_ACEITOS, anexarArquivo } from '../dados/oportunidades';
import { useUsuario } from '../dados/sessao';
import { podeMexer, podeVer } from '../dominio/acessos';
import { congeladosNegociacao } from '../dominio/compra/congelar';
import { AvisoCongelado } from '../ui/Congelado';
import { conferirNegociacao, parcelasDaNegociacao, resumoNegociacao, situacaoNegociacao } from '../dominio/compra/negociacao';
import { cabecasDaGTA } from '../dominio/compra/gta';
import { tipoComissao } from '../dominio/compra/calculos';
import { ROTULO_STATUS } from '../dominio/compra/status';
import type { DadosBancarios, Desembarque, GTA, Negociacao, ParceiroBP } from '../dominio/compra/tipos';
import { visaoOportunidade } from '../dominio/compra/visao-oportunidade';
import { CampoNumero } from '../ui/CampoNumero';
import { cabecasPadrao, BASE_PADRAO } from '../dominio/precificacao/motor';
import { validarCarretas } from '../dominio/compra/carretas';
import { dataLocal } from '../dominio/compra/datas';
import { AbaAparte } from './negociacao/AbaAparte';
import { AbaCarretas } from './negociacao/AbaCarretas';
import { useCadastros } from '../ui/cadastros';
import { ListaErros, useCampoRecebido, type Destino } from '../ui/ListaErros';
import type { ErroValidacao } from '../dominio/compra/validacoes';
import { brl, dataBR, dataHoraBR, num, tamanhoArquivo } from '../ui/formato';

const ABAS = ['Geral', 'Transportadora', 'Dados financeiros', 'Comissionado', 'Aparte e venda', 'GTAs', 'Resumo', 'Anexos'] as const;
type Aba = (typeof ABAS)[number];

const NENHUMA_GTA: GTA[] = [];
const NENHUM_DESEMBARQUE: Desembarque[] = [];

const ROTULO_COMISSAO ={ total: 'valor total', cabeca: 'R$ por cabeça', arroba: 'R$ por @', percentual: '% do valor dos animais' };

export default function TelaNegociacao() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const op = useLiveQuery(async () => (await banco.oportunidades.get(id)) ?? null, [id]);
  const salva = useLiveQuery(async () => (await negociacaoDaOportunidade(banco, id)) ?? null, [id]);
  const animais = useLiveQuery(async () => {
    const mapas = await banco.mapas.where('oportunidadeId').equals(id).toArray();
    return banco.animais.where('mapaId').anyOf(mapas.map((m) => m.id)).toArray();
  }, [id]);
  const gtas = useLiveQuery(() => (salva ? banco.gtas.where('negociacaoId').equals(salva.id).toArray() : []), [salva?.id]) ?? NENHUMA_GTA;
  const idsGTA = gtas.map((g) => g.id).join('|');
  const desembarques = useLiveQuery(
    () => (idsGTA ? banco.desembarques.where('gtaId').anyOf(idsGTA.split('|')).toArray() : []),
    [idsGTA],
  ) ?? NENHUM_DESEMBARQUE;

  const [neg, setNeg] = useState<Negociacao | null>(null);
  const [alterado, setAlterado] = useState(false);
  const aberta = useRef<Negociacao | undefined>(undefined);
  // aviso e aba trazidos da tela da GTA
  const recebido = useLocation().state as Destino | null;
  useCampoRecebido();
  const [aba, setAba] = useState<Aba>((recebido?.aba as Aba) ?? 'Geral');
  const [erros, setErros] = useState<ErroValidacao[]>([]);
  const [aviso, setAviso] = useState(recebido?.aviso ?? '');

  useEffect(() => {
    if (salva && !alterado) {
      setNeg(salva);
      aberta.current = salva;
    }
  }, [salva, alterado]);

  const v = useMemo(() => (op && animais ? visaoOportunidade(op, animais) : null), [op, animais]);
  const r = useMemo(() => (op && v && animais ? resumoNegociacao(op, v, animais) : null), [op, v, animais]);
  const condicao = cad.condicoes.find((c) => c.codigo === op?.condicaoPagamento);
  const parcelas = useMemo(
    () => (r && neg ? parcelasDaNegociacao(r.valorTotal, condicao, neg.dataEmbarque) : []),
    [r, neg, condicao],
  );

  if (op === undefined || salva === undefined || !animais) return <section className="painel"><p>Carregando…</p></section>;
  if (!op || !neg || !v || !r) {
    return (
      <section className="painel">
        <p>Esta oportunidade ainda não tem negociação. Ela é aberta quando a oportunidade é marcada como "Compra Negociada = Sim".</p>
        <Link className="voltar" to={'/oportunidades/' + id}>Voltar para a oportunidade</Link>
      </section>
    );
  }

  const aprovada = !!neg.aprovadaEm;
  const podeNegociar = podeMexer(u, 'negociacao') && !aprovada;
  const finalizada = op.status === 'compra_finalizada';
  // carretas, aparte e preços da B3 são do dia a dia do embarque: valem também depois de aprovada
  const podeEmbarque = podeMexer(u, 'negociacao') && !finalizada;
  // data de pagamento e observações financeiras: o financeiro ajusta mesmo depois de aprovada
  const podeFinanceiro = podeMexer(u, 'financeiro') && !finalizada;
  const ehGestor = u.perfis.includes('gestor');
  const fornecedor = cad.parceiros.find((p) => p.numeroBP === op.fornecedorBP);
  const corretor = cad.parceiros.find((p) => p.numeroBP === op.corretorBP);
  const etapas = conferirNegociacao({ ...neg, parcelas }, op, v, condicao, animais);
  const bloqueios = etapas.flatMap((e) => e.faltam);

  function mudar(p: Partial<Negociacao>) {
    setNeg({ ...neg!, ...p });
    setAlterado(true);
    setAviso('');
    setErros([]);
  }

  /** devolve false (e mostra o erro) se as carretas passam do negociado */
  function carretasOk() {
    const e = validarCarretas(op!.itens, neg!.carretas ?? [], descCat);
    setErros(e.map((mensagem) => ({ mensagem, aba: 'Transportadora', campo: 'carretas' })));
    return !e.length;
  }

  async function salvar() {
    if (!carretasOk()) return false;
    let s: Negociacao;
    try {
      s = await salvarNegociacao(banco, u, { ...neg!, parcelas }, aberta.current);
    } catch (e) {
      setErros([{ mensagem: (e as Error).message }]);
      return false;
    }
    aberta.current = s;
    setNeg(s);
    setAlterado(false);
    setAviso('Salvo.');
    return true;
  }
  /** indo resolver em outra tela: guarda antes o que já foi preenchido aqui */
  const antesDeSair = async () => !alterado || salvar();

  async function aprovar() {
    if (bloqueios.length) {
      setErros(bloqueios);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!carretasOk()) return;
    const s = await aprovarNegociacao(banco, u, { ...neg!, parcelas }, op!);
    setNeg(s);
    setAlterado(false);
    setAviso('Negociação finalizada. ' + (gtas.length ? 'Próximo passo: pedido SAP e fechamento.' : 'As GTAs podem ser lançadas quando chegarem, na aba GTAs.'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function reabrir() {
    if (!confirm('Reabrir a negociação? Ela volta para "Em negociação" e as linhas da oportunidade podem mudar de novo.')) return;
    try {
      const s = await reabrirNegociacao(banco, u, neg!, op!);
      setNeg(s);
      setAlterado(false);
      setAviso('Negociação reaberta.');
    } catch (e) {
      setErros([{ mensagem: (e as Error).message }]);
    }
  }

  async function anexar(files: FileList | null) {
    if (!files?.length) return;
    const novos = [];
    for (const f of Array.from(files)) novos.push(await anexarArquivo(banco, u, f));
    mudar({ anexos: [...neg!.anexos, ...novos] });
  }

  const descCat = (c: string) => cad.categorias.find((x) => x.codigo === c)?.descricao ?? c;
  const descRaca = (c: string) => cad.racas.find((x) => x.codigo === c)?.descricao ?? c;
  const forma = cad.formas.find((f) => f.codigo === op.formaPagamento)?.descricao;

  return (
    <div className="tela-oportunidade">
      <section className="painel">
        <div className="titulo-acoes">
          <div>
            <Link to={'/oportunidades/' + op.id} className="voltar">Voltar para a Oportunidade nº {op.numero}</Link>
            <h2>Negociação de compra</h2>
            <p className="sub">
              <span className={'chip ' + (aprovada ? 'st-negociacao_aprovada' : 'st-em_pesagem')}>{situacaoNegociacao(neg)}</span>
              {' '}· oportunidade nº {op.numero} · {cad.nomeBP(op.fornecedorBP)}
              {aprovada && <> · finalizada em {dataHoraBR(neg.aprovadaEm)}</>}
            </p>
          </div>
          <div className="botoes">
            {(podeNegociar || podeFinanceiro) && (
              <button className="btn-sec" onClick={salvar} disabled={!alterado}>Salvar</button>
            )}
            {podeNegociar && aba !== 'Resumo' && <button className="btn" onClick={() => setAba('Resumo')}>Conferir e finalizar</button>}
            {aprovada && <Link className="btn" to={`/oportunidades/${op.id}/fechamento`}>Pedido SAP e fechamento ›</Link>}
            {aprovada && ehGestor && !finalizada && <button className="btn-sec" onClick={reabrir}>Reabrir</button>}
          </div>
        </div>
        <ListaErros erros={erros} aoAba={(a) => setAba(a as Aba)} antesDeSair={antesDeSair} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        {!aprovada && !erros.length && aba !== 'Resumo' && (
          <ListaErros tom="pendencias" titulo="Para finalizar a negociação falta:" erros={bloqueios} aoAba={(a) => setAba(a as Aba)} antesDeSair={antesDeSair} />
        )}
        <p className="sub">
          Status da compra: <span className={'chip st-' + op.status}>{ROTULO_STATUS[op.status]}</span>
          {' '}· quantidades, valores, frete, comissão e condição de pagamento vêm da oportunidade; dados bancários vêm do SAP.
        </p>
      </section>

      <section className="cards" aria-label="Valores da negociação">
        <Card titulo="Cabeças" valor={num(r.quantidade, 0)} sub={`${num(r.totalArrobas)} @`} />
        <Card titulo="Valor total da compra" valor={brl(r.valorTotal)} sub={`${brl(r.valorPorAnimal)} por animal`} />
        <Card titulo="Preço por @" valor={brl(r.precoArroba)} sub="média valor negociado" />
        <Card titulo="Valor Total da Arroba" valor={brl(r.valorTotalArroba)} sub="custo total real ÷ total de @" destaque />
      </section>

      <AvisoCongelado campos={congeladosNegociacao(neg, op)} gestor={false} dica={finalizada ? 'Para corrigir, o Gestor reabre a compra em Pedido SAP e fechamento.' : op.numeroPedidoSAP ? 'Para mudar as carretas, apague antes o nº do pedido SAP.' : 'Para corrigir, o Gestor reabre a negociação.'} />

      <nav className="abas" role="tablist" aria-label="Abas da negociação">
        {ABAS.filter((a) => a !== 'Dados financeiros' || podeVer(u, 'financeiro')).map((a) => (
          <button key={a} role="tab" aria-selected={aba === a} className={aba === a ? 'ativa' : ''} onClick={() => setAba(a)}>
            {!aprovada && (etapas.find((e) => e.aba === a)?.faltam.length ?? 0) > 0 && <i className="ponto-falta" title="Falta preencher" />}
            {a}{a === 'GTAs' && gtas.length ? ` (${gtas.length})` : ''}{a === 'Anexos' && neg.anexos.length ? ` (${neg.anexos.length})` : ''}
          </button>
        ))}
      </nav>

      <section className="painel" role="tabpanel" aria-label={aba}>
        {aba === 'Geral' && (
          <>
            <fieldset className="grade-campos" disabled={!podeNegociar}>
              <Ver rotulo="Quantidade negociada" valor={num(r.quantidade, 0) + ' cab.'} />
              <Ver rotulo="Valor por animal" valor={brl(r.valorPorAnimal)} />
              <Ver rotulo="Valor total da compra" valor={brl(r.valorTotal)} />
              <label data-campo="dataEmbarque">
                Data de embarque
                <input type="date" value={neg.dataEmbarque ?? ''} onChange={(e) => mudar({ dataEmbarque: e.target.value || undefined })} />
              </label>
              <Ver rotulo="Preço por @" valor={brl(r.precoArroba)} />
              <Ver rotulo="Quantidade de @" valor={num(r.totalArrobas)} />
              <Ver rotulo={r.pesado ? 'Peso médio inicial (pesagem)' : 'Peso médio inicial (estimado)'} valor={num(r.pesoMedioInicialKg, 1) + ' kg'} />
              <Ver rotulo="Peso Médio Arrobas" valor={num(r.pesoMedioArrobas, 3)} />
              <label className="largo">
                Observações
                <textarea rows={3} value={neg.observacoes ?? ''} onChange={(e) => mudar({ observacoes: e.target.value || undefined })} />
              </label>
            </fieldset>
            {op.tipoCompra === 'boitel' && (
              <>
                <h3>Boitel</h3>
                <fieldset className="grade-campos" disabled={!podeNegociar}>
                  <label>
                    Tabela de preço do boitel
                    <input value={neg.boitel?.tabelaPrecoBoitel ?? ''} onChange={(e) => mudar({ boitel: { ...neg.boitel, tabelaPrecoBoitel: e.target.value || undefined } })} />
                  </label>
                  <label>
                    Quantidade de diárias
                    <CampoNumero inteiro valor={neg.boitel?.quantidadeDiarias} aoMudar={(n) => mudar({ boitel: { ...neg.boitel, quantidadeDiarias: n } })} />
                  </label>
                  <label>
                    Dias mínimos de confinamento
                    <CampoNumero inteiro valor={neg.boitel?.diasMinimosConfinamento} aoMudar={(n) => mudar({ boitel: { ...neg.boitel, diasMinimosConfinamento: n } })} />
                  </label>
                  <label>
                    Data limite de saída
                    <input type="date" value={neg.boitel?.dataLimiteSaida ?? ''} onChange={(e) => mudar({ boitel: { ...neg.boitel, dataLimiteSaida: e.target.value || undefined } })} />
                  </label>
                </fieldset>
              </>
            )}
          </>
        )}

        {aba === 'Transportadora' && (<>
          <fieldset className="grade-campos" disabled={!podeNegociar}>
            <Ver rotulo="Transportador" valor={cad.nomeBP(op.transportadorBP)} largo />
            <Ver rotulo="Valor do frete" valor={brl(r.freteTotal)} />
            <Ver rotulo="Frete por cabeça" valor={brl(r.fretePorCabeca)} />
            <Ver rotulo="Frete por @" valor={brl(r.fretePorArroba)} />
            <Ver rotulo="Nº de cargas" valor={neg.carretas?.length || r.cargas ? num(neg.carretas?.length || r.cargas, 0) : '—'} />
            <label className="largo">
              Observações
              <textarea rows={3} value={neg.observacoesTransportadora ?? ''} onChange={(e) => mudar({ observacoesTransportadora: e.target.value || undefined })} />
            </label>
          </fieldset>
          <div data-campo="carretas"><AbaCarretas
            op={op} carretas={neg.carretas ?? []} podeEditar={podeEmbarque && !op.numeroPedidoSAP} descCat={descCat}
            cabPorCarreta={r.pesoMedioInicialKg ? cabecasPadrao(BASE_PADRAO, r.pesoMedioInicialKg / BASE_PADRAO.geral.kgArroba) : 0}
            aoMudar={(carretas) => mudar({ carretas })}
          /></div>
          </>
        )}

        {aba === 'Dados financeiros' && (
          <>
            <h3>Fornecedor</h3>
            <DadosSAP parceiro={fornecedor} rotulo={cad.nomeBP(op.fornecedorBP)} />
            <h3>Pagamento</h3>
            <div className="grade-campos">
              <Ver rotulo="Condição de pagamento" valor={condicao?.descricao ?? '—'} />
              <Ver rotulo="Forma de pagamento" valor={forma ?? '—'} />
              <label data-campo="dataPagamento">
                Data de pagamento
                <input type="date" value={neg.dataPagamento ?? ''} disabled={!podeFinanceiro} onChange={(e) => mudar({ dataPagamento: e.target.value || undefined })} />
              </label>
            </div>
            <div className="tabela-rolagem">
              <table>
                <thead><tr><th>Parcela</th><th>Vencimento</th><th className="n">Valor</th></tr></thead>
                <tbody>
                  {parcelas.map((p) => (
                    <tr key={p.numero}><td>{p.numero}</td><td>{dataBR(p.vencimento)}</td><td className="n calc">{brl(p.valor)}</td></tr>
                  ))}
                  {!parcelas.length && (
                    <tr><td colSpan={3} className="vazio-tabela">
                      {!condicao ? 'A oportunidade não tem condição de pagamento.' : 'Informe a data de embarque (aba Geral): os vencimentos contam a partir dela.'}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <label>
              Observações
              <textarea rows={3} value={neg.observacoesFinanceiro ?? ''} disabled={!podeFinanceiro} onChange={(e) => mudar({ observacoesFinanceiro: e.target.value || undefined })} />
            </label>
          </>
        )}

        {aba === 'Comissionado' && (
          op.corretorBP ? (
            <>
              <DadosSAP parceiro={corretor} rotulo={cad.nomeBP(op.corretorBP)} />
              <div className="grade-campos">
                <Ver rotulo="Valor total da comissão" valor={brl(r.comissaoTotal)} />
                <Ver rotulo="Comissão por cabeça" valor={brl(r.comissaoPorCabeca)} />
                <Ver rotulo="Informada como" valor={ROTULO_COMISSAO[tipoComissao(op)]} />
                <label data-campo="dataPagamentoComissao">
                  Data de pagamento da comissão
                  <input type="date" value={neg.dataPagamentoComissao ?? ''} disabled={!podeFinanceiro} onChange={(e) => mudar({ dataPagamentoComissao: e.target.value || undefined })} />
                </label>
              </div>
            </>
          ) : (
            <p className="sub">Esta compra não tem corretor.</p>
          )
        )}

        {aba === 'Aparte e venda' && (
          <AbaAparte
            op={op} neg={neg} animais={animais} podeEditar={podeEmbarque} descRaca={descRaca} aoMudar={mudar}
            dataEntradaReal={desembarques.length ? desembarques.map((d) => dataLocal(d.criadoEm)).sort()[0] : undefined}
          />
        )}

        {aba === 'GTAs' && (<>
          <div className="titulo-acoes">
            <div>
              <h3>GTAs emitidas</h3>
              <p className="sub">{num(gtas.reduce((s, g) => s + cabecasDaGTA(g), 0), 0)} de {num(r.quantidade, 0)} animais em GTA. Pode lançar agora ou depois de finalizar a negociação.</p>
            </div>
            {podeMexer(u, 'gta') && !finalizada && <Link className="btn" to={`/oportunidades/${op.id}/gta/nova`} onClick={(e) => { if (alterado) { e.preventDefault(); void salvar().then((ok) => ok && navegar(`/oportunidades/${op.id}/gta/nova`)); } }}>+ Adicionar GTA</Link>}
          </div>
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr><th>Nº da GTA</th><th>Série</th><th>Emissão</th><th className="n">Qtd.</th><th className="n">Desembarcada</th><th className="n">Mortos</th><th className="n">Faltando</th><th className="n">Excedentes</th><th>GTA de devolução</th></tr>
              </thead>
              <tbody>
                {gtas.map((g) => {
                  const d = desembarques.find((x) => x.gtaId === g.id);
                  const soma = (f: 'vivos' | 'mortos' | 'faltantes') => d ? d.linhas.reduce((s, l) => s + l[f], 0) : null;
                  return (
                    <tr key={g.id}>
                      <td><Link to={`/oportunidades/${op.id}/gta/${g.id}`}>{g.numeroGTA}</Link></td><td>{g.serie}</td><td>{dataBR(g.dataEmissao)}</td>
                      <td className="n">{g.linhas.reduce((s, l) => s + l.machos + l.femeas, 0)}</td>
                      <td className="n">{soma('vivos') ?? '—'}</td><td className="n">{soma('mortos') ?? '—'}</td>
                      <td className="n">{soma('faltantes') ?? '—'}</td>
                      <td className="n">{d ? d.excedentes.reduce((s, e) => s + e.quantidade, 0) : '—'}</td>
                      <td>{g.gtaDevolucao ?? '—'}</td>
                    </tr>
                  );
                })}
                {!gtas.length && (
                  <tr><td colSpan={9} className="vazio-tabela">Nenhuma GTA vinculada. A GTA lançada já fica vinculada aqui, sem aprovação.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {!podeMexer(u, 'gta') && !finalizada && <p className="info">Seu acesso às GTAs é só para ver.</p>}
          </>
        )}

        {aba === 'Resumo' && (
          <>
            <div className="tabela-rolagem">
              <table>
                <thead>
                  <tr><th>Categoria GTA</th><th>Raça</th><th className="n">Carga</th><th className="n">Qtd.</th><th className="n">Peso médio kg</th><th className="n">Total @</th><th className="n">R$/@</th><th className="n">Valor</th><th className="n">SENAR</th></tr>
                </thead>
                <tbody>
                  {r.linhas.map((l) => (
                    <tr key={l.itemId}>
                      <td>{descCat(l.categoriaGTA)}</td><td>{descRaca(l.raca)}</td><td className="n">{l.carga ?? '—'}</td>
                      <td className="n">{num(l.quantidade, 0)}</td><td className="n calc">{num(l.pesoMedioKg, 1)}</td>
                      <td className="n calc">{num(l.arrobas)}</td><td className="n calc">{brl(l.valorArroba)}</td>
                      <td className="n calc">{brl(l.valor)}</td><td className="n calc">{brl(l.senar)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="subtotal">
                    <td colSpan={3}>Total</td><td className="n">{num(r.quantidade, 0)}</td><td className="n calc">{num(r.pesoMedioInicialKg, 1)}</td>
                    <td className="n calc">{num(r.totalArrobas)}</td><td className="n calc">{brl(r.precoArroba)}</td>
                    <td className="n calc">{brl(r.valorTotal)}</td><td className="n calc">{brl(r.senarTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <ul className="resumo-custos">
              <li><span>Valor dos animais</span><b>{brl(r.valorTotal)}</b></li>
              <li><span>SENAR (0,20%, por linha)</span><b>{brl(r.senarTotal)}</b></li>
              <li><span>Comissão ({brl(r.comissaoPorCabeca)}/cab)</span><b>{brl(r.comissaoTotal)}</b></li>
              <li><span>Frete ({brl(r.fretePorCabeca)}/cab · {brl(r.fretePorArroba)}/@)</span><b>{brl(r.freteTotal)}</b></li>
              {r.outrosCustos > 0 && <li><span>Outros custos</span><b>{brl(r.outrosCustos)}</b></li>}
              <li className="total"><span>Custo total real</span><b>{brl(r.custoTotalReal)}</b></li>
              <li><span>Média Valor Negociado</span><b>{brl(r.precoArroba)}/@</b></li>
              <li className="total"><span>Valor Total da Arroba</span><b>{brl(r.valorTotalArroba)}/@</b></li>
            </ul>
            <h3>{aprovada ? 'Negociação finalizada' : 'Finalizar a negociação'}</h3>
            <ul className="conferencia-abas">
              {etapas.map((e) => (
                <li key={e.aba} className={e.faltam.length ? 'falta' : 'certo'}>
                  <strong>{e.aba}</strong>
                  {e.faltam.length ? <ListaErros tom="pendencias" erros={e.faltam} aoAba={(a) => setAba(a as Aba)} antesDeSair={antesDeSair} /> : <span>{e.aba === 'Comissionado' && !op.corretorBP ? 'Sem corretor' : 'Preenchida'}</span>}
                </li>
              ))}
              <li className="certo"><strong>GTAs</strong><span>{gtas.length ? `${gtas.length} lançada${gtas.length > 1 ? 's' : ''}` : 'Pode lançar depois'}</span></li>
            </ul>
            {podeNegociar && <div className="acoes-rodape"><button className="btn grande" onClick={aprovar}>Finalizar negociação</button></div>}
            {aprovada && <p className="ok">Finalizada em {dataHoraBR(neg.aprovadaEm)}.</p>}
          </>
        )}

        {aba === 'Anexos' && (
          <>
            <ul className="anexos">
              {neg.anexos.map((a) => (
                <li key={a.id}>
                  <button className="link" onClick={() => abrirAnexo(banco, a)}>{a.nome}</button>
                  <span>{tamanhoArquivo(a.tamanho)} · {dataHoraBR(a.enviadoEm)}</span>
                  {podeFinanceiro && <button className="btn-icone" aria-label={`Remover ${a.nome}`} onClick={() => mudar({ anexos: neg.anexos.filter((x) => x.id !== a.id) })}>×</button>}
                </li>
              ))}
              {!neg.anexos.length && <li className="sub">Nenhum anexo. Os anexos da oportunidade continuam lá.</li>}
            </ul>
            {podeFinanceiro && (
              <label className="btn-sec arquivo">
                + Anexar arquivo
                <input type="file" multiple accept={ANEXOS_ACEITOS} onChange={(e) => { void anexar(e.target.files); e.target.value = ''; }} />
              </label>
            )}
          </>
        )}
      </section>

      {alterado && (
        <div className="barra-salvar">
          <span>Alterações não salvas</span>
          <button className="btn" onClick={salvar}>Salvar</button>
        </div>
      )}
    </div>
  );
}

/** Campo somente leitura (vem da oportunidade ou do SAP). */
function Ver(p: { rotulo: string; valor: string; largo?: boolean }) {
  return (
    <label className={p.largo ? 'largo' : undefined}>
      {p.rotulo}
      <input readOnly value={p.valor} tabIndex={-1} />
    </label>
  );
}

function DadosSAP(p: { parceiro?: ParceiroBP; rotulo: string }) {
  const b: Partial<DadosBancarios> = p.parceiro?.banco ?? {};
  return (
    <>
      <div className="grade-campos">
        <Ver rotulo="Parceiro (BP)" valor={p.rotulo} />
        <Ver rotulo="CPF/CNPJ" valor={p.parceiro?.cpfCnpj ?? '—'} />
        <Ver rotulo="Banco" valor={b.banco ?? '—'} />
        <Ver rotulo="Agência" valor={b.agencia ?? '—'} />
        <Ver rotulo="Conta" valor={b.conta ?? '—'} />
        <Ver rotulo="Titular" valor={b.titular ?? '—'} />
        <Ver rotulo="CPF/CNPJ do titular" valor={b.cpfCnpjTitular ?? '—'} />
      </div>
      {!p.parceiro?.banco && (
        <p className="info">Sem dados bancários deste BP. Eles vêm do SAP: importe a planilha de BPs em <Link to="/cadastros">Cadastros</Link>.</p>
      )}
    </>
  );
}

function Card(p: { titulo: string; valor: string; sub?: string; destaque?: boolean }) {
  return (
    <div className={'card' + (p.destaque ? ' destaque' : '')}>
      <span>{p.titulo}</span>
      <strong>{p.valor}</strong>
      {p.sub && <small>{p.sub}</small>}
    </div>
  );
}
