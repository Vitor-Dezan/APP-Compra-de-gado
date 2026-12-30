import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import {
  abrirAnexo,
  ANEXOS_ACEITOS,
  anexarArquivo,
  criarOportunidade,
  novoItem,
  salvarOportunidade,
} from '../dados/oportunidades';
import { abrirNegociacao, negociacaoDaOportunidade } from '../dados/negociacoes';
import { itensAjustados, podePesar } from '../dados/pesagem';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import type { Congelados } from '../dominio/congelar';
import { congeladosItem, congeladosOportunidade, negociacaoFechada } from '../dominio/compra/congelar';
import { AvisoCongelado } from '../ui/Congelado';
import { validarLinhasContraPesagem, type ErroValidacao } from '../dominio/compra/validacoes';
import { previstoXPesado } from '../dominio/compra/pesagem';
import { acharFornecedor, impedeJuntar, itemDaCotacao, oportunidadeDasCotacoes, previstoXRealizado } from '../dominio/compra/cotacao';
import { tipoComissao } from '../dominio/compra/calculos';
import { ROTULO_STATUS } from '../dominio/compra/status';
import type { AnimalPesado, Cotacao, ItemOportunidade, Oportunidade, QualidadeAnimal, TipoComissao } from '../dominio/compra/tipos';
import {
  aprovacaoGestorValida,
  bloqueiosCompraNegociada,
  validarOportunidade,
  visaoOportunidade,
} from '../dominio/compra/visao-oportunidade';
import { NovoParceiro } from '../ui/NovoParceiro';
import { BuscarCalculo } from './BuscarCalculo';
import { CampoNumero } from '../ui/CampoNumero';
import { useCadastros } from '../ui/cadastros';
import { ListaErros, useCampoRecebido } from '../ui/ListaErros';
import { abrirTecladoNumerico } from '../ui/teclado';
import { brl, dataBR, dataHoraBR, num, pct, tamanhoArquivo } from '../ui/formato';

const QUALIDADES: QualidadeAnimal[] = ['Excelente', 'Boa', 'Regular', 'Ruim'];

function rascunho(): Oportunidade {
  return {
    id: '',
    numero: 0,
    fornecedorBP: '',
    fazendaId: 'Verde',
    responsavelTecnicoId: '',
    tipoCompra: 'normal',
    compraNegociada: null,
    status: 'oportunidade_aberta',
    itens: [novoItem()],
    anexos: [],
    criadoEm: '',
    criadoPor: '',
  };
}

export default function TelaOportunidade() {
  const { id } = useParams();
  const nova = id === 'nova';
  const nav = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const salva = useLiveQuery(() => (nova || !id ? undefined : banco.oportunidades.get(id)), [id, nova]);
  const animais = useLiveQuery(async () => {
    if (nova || !id) return [];
    const mapas = await banco.mapas.where('oportunidadeId').equals(id).toArray();
    return banco.animais.where('mapaId').anyOf(mapas.map((m) => m.id)).toArray();
  }, [id, nova]) ?? [];
  const negociacao = useLiveQuery(() => (nova || !id ? undefined : negociacaoDaOportunidade(banco, id)), [id, nova]);
  // cálculo da calculadora: o que vai abrir a oportunidade nova ou o que originou esta
  const cotacaoNova = useSearchParams()[0].get('cotacao');
  const idsCotacao = nova ? cotacaoNova : (salva?.cotacaoIds?.join(',') ?? salva?.cotacaoId);
  const cotacoes = useLiveQuery(async () => (idsCotacao ? (await banco.cotacoes.bulkGet(idsCotacao.split(','))).filter((c): c is Cotacao => !!c) : []), [idsCotacao]);
  const cotacao = cotacoes?.[0];
  /** outros cálculos do mesmo produtor e fazenda, ainda sem oportunidade */
  const irmas = useLiveQuery(async () => (nova && cotacao && !cotacao.oportunidadeId
    ? (await banco.cotacoes.toArray()).filter((c) => !cotacoes!.some((x) => x.id === c.id) && (c.fornecedorNome || c.fornecedorBP) && !impedeJuntar([cotacao, c])).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)) : []), [nova, cotacoes]) ?? [];

  const [op, setOp] = useState<Oportunidade | null>(nova ? rascunho() : null);
  const [alterado, setAlterado] = useState(false);
  const aberta = useRef<Oportunidade | undefined>(undefined);
  const [erros, setErros] = useState<ErroValidacao[]>([]);
  const [aviso, setAviso] = useState('');
  const [corrigindo, setCorrigindo] = useState(false);
  useCampoRecebido();

  // aviso trazido de outra tela (ex.: "Pesagem concluída" ao voltar do mapa)
  const avisoRecebido = (useLocation().state as { aviso?: string } | null)?.aviso ?? '';

  // trocou de rota (outra oportunidade ou "nova"): recomeça do zero
  useEffect(() => {
    setOp(nova ? rascunho() : null);
    setAlterado(false);
    setErros([]);
    setAviso(avisoRecebido);
    setCadastrando(null);
    setCorrigindo(false);
    tratada.current = '';
  }, [id, nova, avisoRecebido]);

  // oportunidade nova a partir de um cálculo salvo: já nasce com fazenda, B3, distância, comissão e a linha
  useEffect(() => {
    if (nova && cotacoes?.length && !cotacoes.some((c) => c.oportunidadeId) && !alterado) {
      setOp((atual) => (atual && !atual.cotacaoId ? { ...atual, ...oportunidadeDasCotacoes(cotacoes, () => novoItem().id) } : atual));
    }
  }, [nova, cotacoes, alterado]);

  // o cálculo tem o nome, mas não o BP: acha pelo nome ou abre o cadastro
  const [cadastrando, setCadastrando] = useState<{ nome?: string } | null>(null);
  const tratada = useRef('');
  useEffect(() => {
    if (!nova || !cotacao || op?.cotacaoId !== cotacao.id || tratada.current === cotacao.id || !cad.fornecedores.length) return;
    tratada.current = cotacao.id;
    const f = acharFornecedor(cotacao.fornecedorBP || cotacao.fornecedorNome, cad.fornecedores);
    if (f) setOp((atual) => (atual && atual.fornecedorBP !== f.numeroBP ? { ...atual, fornecedorBP: f.numeroBP } : atual));
    else if (cotacao.fornecedorNome) setCadastrando({ nome: cotacao.fornecedorNome });
  }, [nova, cotacao, op?.cotacaoId, cad.fornecedores]);

  // versão gravada mudou (outro usuário/sincronização): atualiza se não há edição em curso
  useEffect(() => {
    if (!nova && salva && !alterado) {
      setOp(salva);
      aberta.current = salva;
    }
  }, [salva, nova, alterado]);

  const v = useMemo(() => (op ? visaoOportunidade(op, animais) : null), [op, animais]);
  const pesados = animais.filter((a) => !a.excluido).length;
  const podeAnexar = podeMexer(u, 'oportunidade') && op?.status !== 'compra_finalizada';
  const podeEditar = podeAnexar && !(salva && negociacaoFechada(salva));
  // o que já estava gravado quando a etapa fechou; o que ficou em branco ainda se completa
  const presos = congeladosOportunidade(salva ?? undefined);
  const campos: Congelados = corrigindo ? {} : presos;
  const ehGestor = u.perfis.includes('gestor');

  if (!nova && salva === undefined && !op) return <section className="painel"><p>Carregando…</p></section>;
  if (!op || !v) return <section className="painel"><p>Oportunidade não encontrada. <Link to="/oportunidades">Voltar</Link></p></section>;

  const mudar = (p: Partial<Oportunidade>) => {
    setOp({ ...op, ...p });
    setAlterado(true);
    setAviso('');
  };
  function usarCalculo(c: Cotacao) {
    setCadastrando(null);
    tratada.current = '';
    mudar({ fornecedorBP: '', ...oportunidadeDasCotacoes([c], () => novoItem().id) });
    nav('/oportunidades/nova?cotacao=' + c.id, { replace: true });
  }
  /** outra categoria do mesmo produtor entra como mais uma linha */
  function juntarCalculo(c: Cotacao) {
    const ids = [...(op!.cotacaoIds ?? [op!.cotacaoId!]), c.id];
    mudar({ itens: [...op!.itens, itemDaCotacao(c, novoItem().id)], cotacaoIds: ids });
    nav('/oportunidades/nova?cotacao=' + ids.join(','), { replace: true });
  }
  const mudarItem = (idx: number, p: Partial<ItemOportunidade>) =>
    mudar({ itens: op.itens.map((it, k) => (k === idx ? { ...it, ...p } : it)) });

  async function salvar(prox?: Partial<Oportunidade>) {
    const alvo = { ...op!, ...prox };
    // depois da pesagem: linhas batendo com os pesados = "Linhas ajustadas"
    if (!prox?.status && pesados > 0) {
      const ok = validarLinhasContraPesagem(alvo.itens, animais).length === 0;
      if (ok && alvo.status === 'pesagem_concluida') alvo.status = 'linhas_ajustadas';
      if (!ok && alvo.status === 'linhas_ajustadas') alvo.status = 'pesagem_concluida';
    }
    const e = validarOportunidade(alvo);
    setErros(e);
    if (e.length) return;
    if (nova) {
      const { id: _i, numero: _n, criadoEm: _c, criadoPor: _p, status: _s, compraNegociada: _cn, ...dados } = alvo;
      const criada = await criarOportunidade(banco, u, dados);
      setAlterado(false);
      nav('/oportunidades/' + criada.id, { replace: true });
    } else {
      try {
        // só o Gestor chega aqui mudando "Compra Negociada" depois do Sim
        const s = await salvarOportunidade(banco, u, alvo, aberta.current, corrigindo || prox?.compraNegociada !== undefined);
        aberta.current = s;
        setOp(s);
        setAlterado(false);
        setCorrigindo(false);
        setAviso('Salvo.');
      } catch (e) {
        setErros([{ mensagem: (e as Error).message }]);
      }
    }
  }

  async function marcarNegociada(valor: boolean | null) {
    if (valor === true) {
      const b = bloqueiosCompraNegociada(op!, v!, animais);
      if (b.length) {
        setErros(b);
        return;
      }
      await salvar({ compraNegociada: true, motivoReprovacao: undefined, status: 'compra_negociada' });
      // a negociação nasce da oportunidade com "Compra Negociada = Sim"
      const salvaAgora = await banco.oportunidades.get(op!.id);
      if (salvaAgora?.compraNegociada) {
        await abrirNegociacao(banco, u, salvaAgora);
        setAviso('Compra negociada. A negociação foi aberta.');
      }
      return;
    }
    if (negociacao?.aprovadaEm) {
      setErros([{ mensagem: 'A negociação já foi finalizada. Para mudar "Compra Negociada", o Gestor precisa reabrir a negociação.' }]);
      return;
    }
    if (negociacao && (await banco.gtas.where('negociacaoId').equals(negociacao.id).count())) {
      setErros([{ mensagem: 'Já há GTA lançada nesta negociação. Exclua a GTA antes de mudar "Compra Negociada".', rota: `/oportunidades/${op!.id}/negociacao`, aba: 'GTAs' }]);
      return;
    }
    if (valor === false) {
      if (!op!.motivoReprovacao?.trim()) {
        setErros([{ campo: 'motivoReprovacao', mensagem: 'Informe o motivo de a compra não ter sido negociada.' }]);
        return;
      }
      await salvar({ compraNegociada: false, status: 'nao_negociada' });
    } else {
      await salvar({ compraNegociada: null, status: animais.length ? 'pesagem_concluida' : 'oportunidade_aberta' });
    }
  }

  function aprovarGestor() {
    const valores: Record<string, number> = {};
    op!.itens.forEach((i) => {
      if (i.valorArrobaNegociado != null) valores[i.id] = i.valorArrobaNegociado;
    });
    mudar({ aprovacaoGestor: { em: new Date().toISOString(), por: u.id, valores } });
  }

  async function anexar(files: FileList | null) {
    if (!files?.length) return;
    const novos = [];
    for (const f of Array.from(files)) novos.push(await anexarArquivo(banco, u, f));
    mudar({ anexos: [...op!.anexos, ...novos] });
  }

  const ind = v.indicadores;
  const tipoCom = tipoComissao(op);
  const travado = !podeEditar || op.compraNegociada === true;
  // a primeira linha é só o começo do cálculo: as eras entram e mudam até a negociação ser finalizada
  const itensTravados = !podeEditar || !!negociacao?.aprovadaEm || op.compraNegociada === false;
  function novaEra() {
    const ultima = op!.itens.at(-1);
    const usadas = op!.itens.map((i) => i.categoriaGTA);
    const sexo = ultima?.categoriaGTA.charAt(0) ?? 'M';
    // a era seguinte à última linha; se já usou todas dali para cima, a primeira livre
    const daLinha = cad.categorias.findIndex((c) => c.codigo === ultima?.categoriaGTA);
    const livres = cad.categorias.filter((c) => c.sexo === sexo && !usadas.includes(c.codigo));
    const cat = livres.find((c) => cad.categorias.indexOf(c) > daLinha) ?? livres[0] ?? cad.categorias.find((c) => !usadas.includes(c.codigo));
    // mesma raça, RC, preço e peso da linha de cima (sem peso, a média de @ cairia); falta a quantidade
    mudar({ itens: [...op!.itens, { ...ultima, ...novoItem(ultima?.rc ?? 0.5), raca: ultima?.raca ?? 'NE', categoriaGTA: cat?.codigo ?? 'M13-24', castrado: undefined, carga: undefined, pesoMedioEstimadoKg: ultima?.pesoMedioEstimadoKg }] });
  }
  const aprovacaoOk = aprovacaoGestorValida(op, v);
  const errosLinhas = pesados > 0 ? validarLinhasContraPesagem(op.itens, animais).map((e) => e.mensagem) : [];
  const somaLinhas = op.itens.reduce((s, i) => s + (i.quantidade || 0), 0);

  return (
    <div className="tela-oportunidade">
      {nova && podeEditar && !op.cotacaoId && <BuscarCalculo aoEscolher={usarCalculo} />}
      {cadastrando && <NovoParceiro key={cadastrando.nome ?? ''} nome={cadastrando.nome} aoCancelar={() => setCadastrando(null)}
        aoCriar={(b) => { mudar({ fornecedorBP: b.numeroBP }); setCadastrando(null); setAviso(`${b.nome} cadastrado com o BP ${b.numeroBP}.`); }} />}
      <section className="painel">
        <div className="titulo-acoes">
          <div>
            <Link to="/oportunidades" className="voltar">Voltar para Oportunidades</Link>
            <h2>{nova ? 'Nova oportunidade' : `Oportunidade nº ${op.numero}`}</h2>
            {!nova && (
              <p className="sub">
                <span className={'chip st-' + op.status}>{ROTULO_STATUS[op.status]}</span> · criada em {dataHoraBR(op.criadoEm)}
                {op.alteradoEm && <> · alterada em {dataHoraBR(op.alteradoEm)}</>}
              </p>
            )}
          </div>
          <div className="botoes">
            {!nova && (pesados > 0 || podePesar(op)) && (
              <Link className="btn-sec" to={`/oportunidades/${op.id}/pesagem`} onClick={abrirTecladoNumerico}>
                Mapa de pesagem{pesados > 0 ? ` (${pesados})` : ''}
              </Link>
            )}
            {negociacao && (
              <Link className="btn-sec" to={`/oportunidades/${op.id}/negociacao`}>
                Negociação{negociacao.aprovadaEm ? ' (finalizada)' : ''} ›
              </Link>
            )}
            {podeAnexar && (
              <button className="btn" onClick={() => salvar()} disabled={!alterado && !nova}>
                {nova ? 'Criar oportunidade' : 'Salvar'}
              </button>
            )}
          </div>
        </div>
        <ListaErros erros={erros} />
        {aviso && <p className="ok" role="status">{aviso}</p>}
        <AvisoCongelado campos={presos} gestor={ehGestor} corrigindo={corrigindo} aoCorrigir={podeEditar ? () => { setCorrigindo(true); setAviso(''); } : undefined}
          dica={podeEditar ? 'As eras e as quantidades seguem a pesagem até finalizar a negociação, e o que está em branco ainda pode ser preenchido. Só o Gestor corrige.'
            : op.status === 'compra_finalizada' ? 'Para corrigir, o Gestor reabre a compra em Pedido SAP e fechamento.' : 'Para corrigir, o Gestor reabre a negociação.'} />

        {nova && op.cotacaoId && cotacao && (
          <p className="info">Base de cálculo: {cotacao.fornecedorNome ?? 'sem fornecedor'}, {cotacoes!.map((c) => `${c.categoria} com máximo de ${brl(c.valorMaximo)}/@`).join('; ')}. {cotacoes!.length > 1 && 'Cada categoria é uma linha e usa o preço da B3 dela.'}</p>
        )}
        {nova && op.cotacaoId && irmas.length > 0 && (
          <div className="juntar-calculos">
            <div>
              <b>Este produtor tem mais {irmas.length === 1 ? 'um cálculo' : `${irmas.length} cálculos`} sem oportunidade</b>
              <ul>{irmas.slice(0, 6).map((c) => <li key={c.id}>{dataBR(c.criadoEm)}: {c.categoria}, {num(c.arroba)} @{c.quantidade ? `, ${c.quantidade} cab.` : ''}, máximo {brl(c.valorMaximo)}/@ <button type="button" className="link" onClick={() => juntarCalculo(c)}>Juntar nesta oportunidade</button></li>)}</ul>
            </div>
          </div>
        )}

        <fieldset disabled={!podeEditar} className="grade-campos">
          <label data-campo="fornecedorBP">
            Fornecedor
            <select value={op.fornecedorBP} onChange={(e) => mudar({ fornecedorBP: e.target.value })} disabled={travado}>
              <option value="">Escolha…</option>
              {cad.fornecedores.map((p) => <option key={p.numeroBP} value={p.numeroBP}>{p.numeroBP} – {p.nome}</option>)}
            </select>
            {!travado && !cadastrando && <button type="button" className="link" onClick={() => setCadastrando({})}>Cadastrar fornecedor novo</button>}
          </label>
          <label>
            Fazenda (destino)
            <select value={op.fazendaId} onChange={(e) => mudar({ fazendaId: e.target.value as Oportunidade['fazendaId'] })} disabled={travado}>
              {cad.fazendas.map((f) => <option key={f.id} value={f.id}>{f.descricao}</option>)}
            </select>
          </label>
          <label>
            Corretor
            <select value={op.corretorBP ?? ''} disabled={!!campos.corretorBP} onChange={(e) => mudar({ corretorBP: e.target.value || undefined })}>
              <option value="">Sem corretor</option>
              {cad.corretores.map((p) => <option key={p.numeroBP} value={p.numeroBP}>{p.numeroBP} – {p.nome}</option>)}
            </select>
          </label>
          <label data-campo="transportadorBP">
            Transportador
            <select value={op.transportadorBP ?? ''} disabled={!!campos.transportadorBP} onChange={(e) => mudar({ transportadorBP: e.target.value || undefined })}>
              <option value="">—</option>
              {cad.transportadores.map((p) => <option key={p.numeroBP} value={p.numeroBP}>{p.numeroBP} – {p.nome}</option>)}
            </select>
          </label>
          <label>
            Responsável técnico
            <select value={op.responsavelTecnicoId} disabled={!!campos.responsavelTecnicoId} onChange={(e) => mudar({ responsavelTecnicoId: e.target.value })}>
              <option value="">—</option>
              {cad.responsaveis.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
          </label>
          <label data-campo="condicaoPagamento">
            Condição de pagamento
            <select value={op.condicaoPagamento ?? ''} disabled={!!campos.condicaoPagamento} onChange={(e) => mudar({ condicaoPagamento: e.target.value || undefined })}>
              <option value="">—</option>
              {cad.condicoes.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
            </select>
          </label>
          <label data-campo="formaPagamento">
            Forma de pagamento
            <select value={op.formaPagamento ?? ''} disabled={!!campos.formaPagamento} onChange={(e) => mudar({ formaPagamento: e.target.value || undefined })}>
              <option value="">—</option>
              {cad.formas.map((f) => <option key={f.codigo} value={f.codigo}>{f.descricao}</option>)}
            </select>
          </label>
          <label>
            Tipo da compra
            <select value={op.tipoCompra} disabled={travado} onChange={(e) => mudar({ tipoCompra: e.target.value as Oportunidade['tipoCompra'] })}>
              <option value="normal">Compra</option>
              <option value="boitel">Boitel</option>
            </select>
          </label>
        </fieldset>
      </section>

      <section className="painel">
        <h3>Custos e cotação</h3>
        <p className="sub">Comissão, frete e SENAR entram no custo total real. A B3 e a distância alimentam o valor máximo da calculadora.</p>
        <fieldset disabled={!podeEditar} className="grade-campos">
          <div className="campo-comissao" data-campo="comissao">
            <label>
              Comissão
              <select value={tipoCom} disabled={!!campos.comissaoTipo} onChange={(e) => {
                const t = e.target.value as TipoComissao;
                // sem limpar o R$/@, o total vazio voltaria a valer como 'por @'
                mudar({ comissaoTipo: t, ...(t === 'total' && { comissaoPorArroba: undefined }) });
              }}>
                <option value="total">Valor total (R$)</option>
                <option value="cabeca">Por cabeça (R$)</option>
                <option value="arroba">Por @ (R$)</option>
                <option value="percentual">% do valor dos animais</option>
              </select>
            </label>
            <label>
              {{ total: 'R$ total', cabeca: 'R$ por cabeça', arroba: 'R$ por @', percentual: '% do valor' }[tipoCom]}
              {tipoCom === 'cabeca' ? (
                <CampoNumero somenteLeitura={!!campos.comissaoTipo} rotulo="Comissão por cabeça" valor={op.comissaoPorCabeca} aoMudar={(n) => mudar({ comissaoPorCabeca: n })} placeholder="0,00" />
              ) : tipoCom === 'arroba' ? (
                <CampoNumero somenteLeitura={!!campos.comissaoTipo} rotulo="Comissão por @" valor={op.comissaoPorArroba} aoMudar={(n) => mudar({ comissaoTipo: 'arroba', comissaoPorArroba: n })} placeholder="0,00" />
              ) : tipoCom === 'percentual' ? (
                <CampoNumero somenteLeitura={!!campos.comissaoTipo} rotulo="Comissão em %" valor={op.comissaoPercentual} escala={100} aoMudar={(n) => mudar({ comissaoPercentual: n })} placeholder="0,00" />
              ) : (
                <CampoNumero somenteLeitura={!!campos.comissaoTipo} rotulo="Comissão total" valor={op.comissaoTotal} aoMudar={(n) => mudar({ comissaoTotal: n })} placeholder="0,00" />
              )}
            </label>
            {tipoCom !== 'total' && (
              <small className="dica">Total calculado: {brl(ind.comissaoTotal)} ({brl(ind.comissaoPorCabeca)}/cab)</small>
            )}
          </div>
          <label data-campo="freteTotal">
            Frete total (R$)
            <CampoNumero somenteLeitura={!!campos.freteTotal} valor={op.freteTotal} aoMudar={(n) => mudar({ freteTotal: n })} placeholder="0,00" />
          </label>
          <label>
            Outros custos (R$)
            <CampoNumero somenteLeitura={!!campos.outrosCustos} valor={op.outrosCustos} aoMudar={(n) => mudar({ outrosCustos: n })} placeholder="0,00" />
          </label>
          <label data-campo="precoB3">
            Preço da @ na B3 (R$)
            <CampoNumero somenteLeitura={!!campos.precoB3} valor={op.precoB3} aoMudar={(n) => mudar({ precoB3: n })} placeholder="Vencimento do mês de abate" />
          </label>
          <label>
            Distância origem → fazenda (km)
            <CampoNumero somenteLeitura={!!campos.distanciaKm} valor={op.distanciaKm} aoMudar={(n) => mudar({ distanciaKm: n })} casas={0} placeholder="0" />
          </label>
        </fieldset>
      </section>

      <section className="cards" aria-label="Indicadores">
        <Card titulo="Peso Médio Arrobas" valor={num(ind.pesoMedioArrobas, 3)} />
        <Card titulo="Média Valor Negociado" valor={brl(ind.mediaValorNegociado)} sub="valor dos animais ÷ total de @" />
        <Card titulo="Valor Total da Arroba" valor={brl(ind.valorTotalArroba)} sub="custo total real ÷ total de @" destaque />
        <Card titulo="Custo total real" valor={brl(ind.custoTotalReal)} sub={`animais ${brl(ind.valorAnimais)}`} />
        <Card titulo="Cabeças · Total de @" valor={`${num(ind.cabecas, 0)} · ${num(ind.totalArrobas)}`} />
        <Card titulo="SENAR (0,20%)" valor={brl(ind.senarTotal)} sub="custo nosso, por linha" />
        <Card titulo="Comissão por cabeça" valor={brl(ind.comissaoPorCabeca)} sub={`total ${brl(ind.comissaoTotal)}`} />
        <Card titulo="Frete" valor={`${brl(ind.fretePorCabeca)}/cab`} sub={`${brl(ind.fretePorArroba)}/@`} />
      </section>

      {cotacoes?.map((c) => <PainelPrevistoRealizado key={c.id} op={op} cotacao={c} irmas={cotacoes} animais={animais} nova={nova} />)}

      <section className="painel" data-campo="itens">
        <div className="titulo-acoes">
          <h3>Itens</h3>
          {!itensTravados && <button className="btn-sec" onClick={novaEra}>+ Era</button>}
        </div>
        <p className="sub">
          {pesados
            ? `Peso médio real do mapa de pesagem (${pesados} animais), por categoria e carga.`
            : 'Antes da pesagem o cálculo usa o peso médio estimado de cada linha.'}
        </p>
        {pesados > 0 && (
          <div className={'alerta conferencia ' + (errosLinhas.length ? '' : 'ok')}>
            <span>
              Criados na oportunidade: <strong>{previstoXPesado(op, animais).previsto}</strong> ·
              {' '}animais pesados: <strong>{pesados}</strong> · soma das linhas: <strong>{somaLinhas}</strong>
              {errosLinhas.length ? '' : ' · as linhas conferem com a pesagem.'}
            </span>
            {errosLinhas.length > 0 && <ul>{errosLinhas.map((e) => <li key={e}>{e}</li>)}</ul>}
            {!itensTravados && (
              <button className="btn-sec" onClick={() => mudar({ itens: itensAjustados(op, animais) })}>
                Ajustar linhas pela pesagem
              </button>
            )}
            {!itensTravados && errosLinhas.length > 0 && (
              <small className="dica">Uma linha por categoria e carga, com a quantidade pesada. Raça, RC e R$/@ vêm das linhas atuais.</small>
            )}
          </div>
        )}
        <div className="tabela-rolagem">
          <table className="itens">
            <thead>
              <tr>
                <th>Categoria GTA</th><th>Raça</th><th>Qualidade</th><th className="n">Qtd</th><th className="n">Carga</th>
                <th className="n">RC %</th><th className="n">Peso médio kg</th><th className="n">R$/@ B3</th>
                <th className="n">R$/@ negociado</th><th className="n">Total @</th><th className="n">Valor</th>
                <th className="n">SENAR</th><th className="n">Máx. calculadora</th><th className="n" title="Margem projetada sem juros, mesma base da meta da calculadora">Margem s/ juros</th><th></th>
              </tr>
            </thead>
            <tbody>
              {op.itens.map((it, k) => {
                const l = v.linhas[k];
                const cat = cad.categorias.find((c) => c.codigo === it.categoriaGTA);
                const preso: Congelados = corrigindo ? {} : congeladosItem(salva ?? undefined, it.id);
                return (
                  <tr key={it.id} className={l.cotacao.acimaDoMaximo ? 'acima' : ''}>
                    <td>
                      <select value={it.categoriaGTA} disabled={itensTravados} onChange={(e) => mudarItem(k, { categoriaGTA: e.target.value, castrado: undefined })}>
                        {cad.categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
                      </select>
                      {cat?.sexo === 'M' && (
                        <label className="check mini">
                          <input type="checkbox" checked={!!it.castrado} disabled={itensTravados} onChange={(e) => mudarItem(k, { castrado: e.target.checked || undefined })} />
                          castrado
                        </label>
                      )}
                    </td>
                    <td>
                      <select value={it.raca} disabled={itensTravados || !!preso.raca} onChange={(e) => mudarItem(k, { raca: e.target.value })}>
                        {cad.racas.map((r) => <option key={r.codigo} value={r.codigo}>{r.descricao}</option>)}
                      </select>
                    </td>
                    <td>
                      <select value={it.qualidade ?? ''} disabled={itensTravados} onChange={(e) => mudarItem(k, { qualidade: (e.target.value || undefined) as QualidadeAnimal | undefined })}>
                        <option value="">—</option>
                        {QUALIDADES.map((q) => <option key={q}>{q}</option>)}
                      </select>
                    </td>
                    <td data-campo={`itens.${k}.quantidade`}><CampoNumero rotulo="Quantidade" inteiro valor={it.quantidade} aoMudar={(n) => mudarItem(k, { quantidade: n ?? 0 })} somenteLeitura={itensTravados} className="curto" /></td>
                    <td><CampoNumero rotulo="Carga" inteiro valor={it.carga} aoMudar={(n) => mudarItem(k, { carga: n })} somenteLeitura={itensTravados} className="curto" /></td>
                    <td data-campo={`itens.${k}.rc`}><CampoNumero rotulo="RC" valor={it.rc} escala={100} casas={1} aoMudar={(n) => mudarItem(k, { rc: n ?? 0 })} somenteLeitura={itensTravados || !!preso.rc} className="curto" /></td>
                    <td>
                      {l.calculo.pesado ? (
                        <span className="calc">{num(l.calculo.pesoMedioKg)}</span>
                      ) : (
                        <CampoNumero rotulo="Peso médio estimado" valor={it.pesoMedioEstimadoKg} aoMudar={(n) => mudarItem(k, { pesoMedioEstimadoKg: n })} somenteLeitura={itensTravados} />
                      )}
                    </td>
                    <td><CampoNumero rotulo="R$/@ B3" valor={it.valorArrobaReferencia} aoMudar={(n) => mudarItem(k, { valorArrobaReferencia: n })} somenteLeitura={itensTravados || !!preso.valorArrobaReferencia} /></td>
                    <td data-campo={`itens.${k}.valorArrobaNegociado`}><CampoNumero rotulo="R$/@ negociado" valor={it.valorArrobaNegociado} aoMudar={(n) => mudarItem(k, { valorArrobaNegociado: n })} somenteLeitura={itensTravados || !!preso.valorArrobaNegociado} className="forte" /></td>
                    <td className="n calc">{num(l.calculo.arrobas)}</td>
                    <td className="n calc">{brl(l.calculo.valor)}</td>
                    <td className="n calc">{brl(l.calculo.senar)}</td>
                    <td className="n calc" title={l.cotacao.resultado ? `${l.cotacao.categoria} · ${num(l.arrobaCalculadora)} @ · ${l.cotacao.resultado.fonteDesempenho}` : 'Informe peso e B3'}>
                      {l.cotacao.valorMaximo != null ? brl(l.cotacao.valorMaximo) : '—'}
                      {l.cotacao.categoria && <small>{l.cotacao.categoria}</small>}
                    </td>
                    <td className={'n calc ' + (l.cotacao.acimaDoMaximo ? 'ruim' : '')}>
                      {l.cotacao.margemComNegociado != null ? pct(l.cotacao.margemComNegociado) : '—'}
                      {l.cotacao.margemComReferencia != null && <small>na ref. {pct(l.cotacao.margemComReferencia)}</small>}
                      {l.cotacao.resultado && <small>meta {pct(l.cotacao.resultado.margem)}</small>}
                    </td>
                    <td>
                      {!itensTravados && !preso.valorArrobaNegociado && op.itens.length > 1 && (
                        <button className="btn-icone" aria-label={`Remover linha ${k + 1}`} onClick={() => mudar({ itens: op.itens.filter((_, j) => j !== k) })}>×</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {v.acimaDoMaximo && (
          <div className={'alerta ' + (aprovacaoOk ? 'ok' : '')} data-campo="aprovacaoGestor">
            {aprovacaoOk ? (
              <>Valor acima do máximo da calculadora aprovado pelo Gestor em {dataHoraBR(op.aprovacaoGestor?.em)}.</>
            ) : (
              <>
                Há linha com R$/@ negociado acima do valor máximo da calculadora. Precisa da aprovação do Gestor.
                {ehGestor && <button className="btn-sec" onClick={aprovarGestor}>Aprovar como Gestor</button>}
              </>
            )}
          </div>
        )}
      </section>

      <section className="painel" data-campo="compraNegociada">
        <h3>Compra Negociada</h3>
        <div className="segmentado" role="radiogroup" aria-label="Compra Negociada">
          {([[null, 'Em aberto'], [true, 'Sim'], [false, 'Não']] as const).map(([val, rot]) => (
            <button
              key={rot}
              role="radio"
              aria-checked={op.compraNegociada === val}
              className={op.compraNegociada === val ? 'ativo' : ''}
              disabled={!podeEditar || nova || (op.compraNegociada === true && !ehGestor)}
              onClick={() => marcarNegociada(val)}
            >
              {rot}
            </button>
          ))}
        </div>
        {nova && <p className="sub">Crie a oportunidade antes de marcar a negociação.</p>}
        {!nova && op.compraNegociada === null && <p className="sub">Ao marcar Sim, o que já está preenchido congela: preço, custos, partes e condição de pagamento.</p>}
        {op.compraNegociada !== true && (
          <label data-campo="motivoReprovacao">
            Motivo de não ter negociado
            <input value={op.motivoReprovacao ?? ''} disabled={!podeEditar} onChange={(e) => mudar({ motivoReprovacao: e.target.value || undefined })} placeholder="Preencha só se a compra não foi negociada" />
          </label>
        )}
      </section>

      <section className="painel">
        <h3>Anexos</h3>
        <p className="sub">Aceita Excel, PDF, Word e fotos.</p>
        <ul className="anexos">
          {op.anexos.map((a) => (
            <li key={a.id}>
              <button className="link" onClick={() => abrirAnexo(banco, a)}>{a.nome}</button>
              <span>{tamanhoArquivo(a.tamanho)} · {dataHoraBR(a.enviadoEm)}</span>
              {podeAnexar && (op.compraNegociada !== true || corrigindo || !salva?.anexos.some((x) => x.id === a.id)) && <button className="btn-icone" aria-label={`Remover ${a.nome}`} onClick={() => mudar({ anexos: op.anexos.filter((x) => x.id !== a.id) })}>×</button>}
            </li>
          ))}
          {!op.anexos.length && <li className="sub">Nenhum anexo.</li>}
        </ul>
        {podeAnexar && (
          <label className="btn-sec arquivo">
            + Anexar arquivo
            <input type="file" multiple accept={ANEXOS_ACEITOS} onChange={(e) => { void anexar(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </section>

      {podeAnexar && alterado && (
        <div className="barra-salvar">
          <span>Alterações não salvas</span>
          <button className="btn" onClick={() => salvar()}>{nova ? 'Criar oportunidade' : 'Salvar'}</button>
        </div>
      )}
    </div>
  );
}

/** Cálculo da calculadora (previsto) conferido com a oportunidade como está agora (realizado). */
function PainelPrevistoRealizado(p: { op: Oportunidade; cotacao: Cotacao; irmas: Cotacao[]; animais: AnimalPesado[]; nova: boolean }) {
  const { cotacao: c } = p;
  const pr = previstoXRealizado(c, p.op, p.animais, p.irmas);
  const dif = pr.valorArroba.diferenca;
  const linhas: [string, string, string][] = [
    ['Cabeças', c.quantidade ? num(c.quantidade, 0) : '—', num(pr.cabecas.realizado, 0)],
    [pr.pesado ? '@ por cabeça (pesagem)' : '@ por cabeça (estimada)', num(pr.arroba.previsto), num(pr.arroba.realizado)],
    ['B3 (R$/@)', num(pr.precoB3.previsto), num(pr.precoB3.realizado)],
    ['R$/@ (máx. calculadora × negociado)', brl(pr.valorArroba.previsto), brl(pr.valorArroba.realizado)],
    ['Margem s/ juros (meta × projetada)', pct(pr.margem.meta), pct(pr.margem.realizado)],
  ];
  return (
    <section className="painel">
      <h3>Previsto (calculadora) × realizado{p.irmas.length > 1 && `: ${c.categoria}`}</h3>
      <p className="sub">
        Cálculo salvo em {dataBR(c.criadoEm)} · {c.categoria} · abate previsto em {dataBR(c.dataAbatePrevista)}
        {p.nova && ' · a oportunidade nova já vem com fazenda, B3, distância, comissão e a linha deste cálculo.'}
      </p>
      <div className="tabela-rolagem">
        <table>
          <thead>
            <tr><th></th><th className="n">Previsto</th><th className="n">Realizado</th></tr>
          </thead>
          <tbody>
            {linhas.map(([rot, prev, real]) => (
              <tr key={rot}><td>{rot}</td><td className="n calc">{prev}</td><td className="n calc">{real}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {dif != null && (
        <p className={dif > 0 ? 'alerta' : 'ok'}>
          {dif > 0
            ? `Negociado ${brl(dif)}/@ acima do previsto pela calculadora.`
            : `Negociado ${brl(-dif)}/@ abaixo do previsto: os valores se mantêm.`}
          {pr.valorMaximoAtual != null && ` Máximo recalculado agora (peso e B3 atuais): ${brl(pr.valorMaximoAtual)}/@.`}
        </p>
      )}
    </section>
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
