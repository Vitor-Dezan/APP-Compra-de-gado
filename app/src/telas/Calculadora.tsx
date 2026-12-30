import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { salvarCotacao } from '../dados/cotacoes';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import { CATEGORIAS_GTA, rotuloBP } from '../dominio/compra/cadastros-padrao';
import {
  acharFornecedor,
  calcularCotacao,
  categoriaGTAPadrao,
  impedeJuntar,
  previstoXRealizado,
  type PrevistoRealizado,
} from '../dominio/compra/cotacao';
import { contratoB3, hojeISO } from '../dominio/compra/datas';
import type { AnimalPesado, Cotacao, Oportunidade } from '../dominio/compra/tipos';
import { FAZENDAS, nomeFazenda } from '../dominio/precificacao/motor';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';
import { useCadastros } from '../ui/cadastros';
import { DetalheCalculo } from '../ui/DetalheCalculo';
import { brl, dataBR, num, pct } from '../ui/formato';

/** aceita "345,50", "1.234,56" e "345.50" */
function lerNumero(s: string): number {
  const t = s.trim().replace(/\s/g, '');
  if (!t) return NaN;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
}

const sexoGTA = (s: Cotacao['sexo']) => (s === 'Fêmea' ? 'F' : 'M');

interface LinhaHistorico {
  c: Cotacao;
  op?: Oportunidade;
  pr?: PrevistoRealizado;
}

export default function Calculadora() {
  const nav = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const [fornecedor, setFornecedor] = useState('');
  const [erro, setErro] = useState('');
  const [fazenda, setFazenda] = useState<Cotacao['fazendaId']>('Verde');
  const [raca, setRaca] = useState<Cotacao['raca']>('Nelore');
  const [sexo, setSexo] = useState<Cotacao['sexo']>('Macho inteiro');
  const [arroba, setArroba] = useState('12');
  const [b3, setB3] = useState('345,50');
  const [comissao, setComissao] = useState('0');
  const [km, setKm] = useState('0');
  const [cab, setCab] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [catGTA, setCatGTA] = useState(categoriaGTAPadrao('Macho inteiro'));
  const [embarque, setEmbarque] = useState(hojeISO);
  const [aviso, setAviso] = useState('');
  const [salvaId, setSalvaId] = useState<string | null>(null);
  /** cálculos que vão para a mesma oportunidade */
  const [marcados, setMarcados] = useState<string[]>([]);

  const qtd = lerNumero(quantidade);
  const calc = calcularCotacao({
    fazendaId: fazenda,
    raca,
    sexo,
    categoriaGTA: catGTA,
    quantidade: qtd > 0 ? Math.round(qtd) : undefined,
    arroba: lerNumero(arroba),
    precoB3: lerNumero(b3),
    comissaoPorArroba: lerNumero(comissao) || 0,
    distanciaKm: lerNumero(km) || 0,
    cabecasPorCarreta: lerNumero(cab) || undefined,
    dataCompra: embarque || hojeISO(),
  });
  const r = calc?.resultado;
  const bp = acharFornecedor(fornecedor, cad.fornecedores);
  const freteFora = lerNumero(km) > 0 && !(lerNumero(cab) > 0);
  const categoriasDoSexo = CATEGORIAS_GTA.filter((c) => c.sexo === sexoGTA(sexo));

  /** qualquer mudança depois de salvar é um cálculo novo */
  function mexeu<T>(f: (v: T) => void) {
    return (v: T) => {
      f(v);
      setSalvaId(null);
      setAviso('');
      setErro('');
    };
  }
  function mudarSexo(s: Cotacao['sexo']) {
    setSexo(s);
    if (CATEGORIAS_GTA.find((c) => c.codigo === catGTA)?.sexo !== sexoGTA(s)) setCatGTA(categoriaGTAPadrao(s));
  }

  async function salvar() {
    if (!calc) return;
    if (!fornecedor.trim()) { setErro('Informe o fornecedor: é por ele que você acha este cálculo na oportunidade.'); return; }
    setErro('');
    const c = await salvarCotacao(banco, u, { ...calc.cotacao, fornecedorNome: bp?.nome ?? fornecedor.trim().replace(/\s+/g, ' ').toUpperCase(), fornecedorBP: bp?.numeroBP });
    setSalvaId(c.id);
    const antes = juntos.filter((x) => x.id !== c.id);
    setMarcados(impedeJuntar([...antes, c]) ? [c.id] : [...antes.map((x) => x.id), c.id]);
    setAviso('Cálculo salvo. Se o produtor tem outra categoria, calcule a próxima: todas vão para uma oportunidade só.');
  }
  /** mantém produtor, fazenda, B3, frete e data; muda só o animal */
  function outraCategoria() {
    setSalvaId(null);
    setAviso('');
    setQuantidade('');
    document.getElementById('raca-calc')?.focus();
  }

  const historico = useLiveQuery(async (): Promise<LinhaHistorico[]> => {
    const cot = await banco.cotacoes.orderBy('criadoEm').reverse().toArray();
    const ids = cot.map((c) => c.oportunidadeId).filter((x): x is string => !!x);
    const ops = new Map<string, Oportunidade>();
    for (const o of await banco.oportunidades.bulkGet(ids)) if (o) ops.set(o.id, o);
    const mapas = ids.length ? await banco.mapas.where('oportunidadeId').anyOf(ids).toArray() : [];
    const animais = mapas.length ? await banco.animais.where('mapaId').anyOf(mapas.map((m) => m.id)).toArray() : [];
    const porOp = new Map<string, AnimalPesado[]>();
    for (const a of animais) {
      const opId = mapas.find((m) => m.id === a.mapaId)?.oportunidadeId;
      if (opId) porOp.set(opId, [...(porOp.get(opId) ?? []), a]);
    }
    return cot.map((c) => {
      const op = c.oportunidadeId ? ops.get(c.oportunidadeId) : undefined;
      return { c, op, pr: op ? previstoXRealizado(c, op, porOp.get(op.id) ?? [], cot.filter((x) => x.oportunidadeId === op.id)) : undefined };
    });
  }, []) ?? [];
  const juntos = marcados.flatMap((id) => historico.find((l) => l.c.id === id && !l.op)?.c ?? []);
  const naoJunta = juntos.length > 1 ? impedeJuntar(juntos) : null;
  const marcar = (id: string) => setMarcados(marcados.includes(id) ? marcados.filter((x) => x !== id) : [...marcados, id]);
  const criar = () => nav('/oportunidades/nova?cotacao=' + juntos.map((c) => c.id).join(','));
  const resumoJuntos = juntos.length > 0 && podeMexer(u, 'oportunidade') && (
    <div className="juntar-calculos" role="status">
      <div>
        <b>{juntos.length === 1 ? '1 cálculo escolhido' : `${juntos.length} cálculos para uma oportunidade só`}</b>
        <ul>{juntos.map((c) => <li key={c.id}>{c.fornecedorNome ?? 'Sem fornecedor'}: {c.categoria}, {num(c.arroba)} @{c.quantidade ? `, ${c.quantidade} cab.` : ''}, máximo {brl(c.valorMaximo)}/@ <button type="button" className="link" aria-label={`Tirar ${c.categoria}`} onClick={() => marcar(c.id)}>Tirar</button></li>)}</ul>
        {naoJunta && <p className="alerta">{naoJunta}</p>}
      </div>
      <button type="button" className="btn" disabled={!!naoJunta} onClick={criar}>{juntos.length > 1 ? 'Criar uma oportunidade com todos' : 'Criar oportunidade'}</button>
    </div>
  );

  const podeCriar = podeMexer(u, 'oportunidade');
  const colunas: Coluna<LinhaHistorico>[] = [
    ...(podeCriar ? [{
      id: 'juntar', titulo: 'Juntar', texto: () => '',
      celula: (l: LinhaHistorico) => (l.op ? null : <input type="checkbox" className="marca-juntar" aria-label={`Juntar ${l.c.fornecedorNome ?? ''} ${l.c.categoria}`} checked={marcados.includes(l.c.id)} onChange={() => marcar(l.c.id)} />),
    }] : []),
    { id: 'data', titulo: 'Data', texto: (l) => dataBR(l.c.criadoEm) },
    {
      id: 'fornecedor', titulo: 'Fornecedor', texto: (l) => [l.c.fornecedorNome, l.c.fornecedorBP && 'BP ' + l.c.fornecedorBP].filter(Boolean).join(' · ') || '—',
      celula: (l) => <span className="duplo forte"><span>{l.c.fornecedorNome ?? 'Sem fornecedor'}</span>{l.c.fornecedorNome && <small>{l.c.fornecedorBP ? 'BP ' + l.c.fornecedorBP : 'Ainda sem BP'}</small>}</span>,
    },
    { id: 'fazenda', titulo: 'Fazenda', texto: (l) => nomeFazenda(l.c.fazendaId) },
    { id: 'cat', titulo: 'Categoria', texto: (l) => l.c.categoria },
    { id: 'qtd', titulo: 'Cab.', numero: true, texto: (l) => (l.c.quantidade ? String(l.c.quantidade) : '—') },
    { id: 'arroba', titulo: '@ compra', numero: true, texto: (l) => num(l.c.arroba) },
    { id: 'b3', titulo: 'B3', numero: true, texto: (l) => num(l.c.precoB3) },
    { id: 'max', titulo: 'Previsto R$/@', numero: true, texto: (l) => num(l.c.valorMaximo) },
    { id: 'abate', titulo: 'Abate previsto', texto: (l) => dataBR(l.c.dataAbatePrevista) },
    {
      id: 'op', titulo: 'Oportunidade',
      texto: (l) => (l.op ? String(l.op.numero) : ''),
      celula: (l) => l.op
        ? <Link to={'/oportunidades/' + l.op.id}>nº {l.op.numero}</Link>
        : podeCriar
          ? <button type="button" className="btn-sec pequeno" onClick={() => nav('/oportunidades/nova?cotacao=' + l.c.id)}>Criar oportunidade</button>
          : '—',
    },
    { id: 'real', titulo: 'Realizado R$/@', numero: true, texto: (l) => num(l.pr?.valorArroba.realizado) },
    {
      id: 'dif', titulo: 'Diferença', numero: true,
      texto: (l) => num(l.pr?.valorArroba.diferenca),
      celula: (l) => {
        const d = l.pr?.valorArroba.diferenca;
        return <span className={d != null && d > 0 ? 'ruim' : ''}>{num(d)}</span>;
      },
    },
    { id: 'margem', titulo: 'Margem realizada', numero: true, texto: (l) => pct(l.pr?.margem.realizado) },
  ];

  return (
    <>
      <section className="painel">
        <h2>Conferir o motor de preço</h2>
        <p className="sub">
          Mesmo cálculo da calculadora Formação de Preço 2027. Salve o cálculo para levá-lo à oportunidade e
          acompanhar o previsto × realizado.
        </p>
        <label>
          Fornecedor
          <input list="fornecedores-calc" value={fornecedor} placeholder="Nome ou nº BP" autoComplete="off" onChange={(e) => mexeu(setFornecedor)(e.target.value)} />
          <datalist id="fornecedores-calc">{cad.fornecedores.map((p) => <option key={p.numeroBP} value={rotuloBP(p.numeroBP, p.nome)} />)}</datalist>
        </label>
        {fornecedor.trim() && !bp && <p className="sub">Ainda sem BP. Você cadastra o número na hora de criar a oportunidade.</p>}
        <label>
          Fazenda
          <select value={fazenda} onChange={(e) => mexeu(setFazenda)(e.target.value as Cotacao['fazendaId'])}>
            {FAZENDAS.map((f) => (
              <option key={f.id} value={f.id}>{f.nome}</option>
            ))}
          </select>
        </label>
        <div className="linha2">
          <label>
            Raça
            <select id="raca-calc" value={raca} onChange={(e) => mexeu(setRaca)(e.target.value as Cotacao['raca'])}>
              <option>Nelore</option>
              <option>Cruzado</option>
              <option>Angus</option>
            </select>
          </label>
          <label>
            Sexo
            <select value={sexo} onChange={(e) => mexeu(mudarSexo)(e.target.value as Cotacao['sexo'])}>
              <option>Macho inteiro</option>
              <option>Macho castrado</option>
              <option>Fêmea</option>
            </select>
          </label>
        </div>
        <div className="linha2">
          <label>
            @ de compra (peso ÷ 30)
            <input inputMode="decimal" value={arroba} onChange={(e) => mexeu(setArroba)(e.target.value)} />
          </label>
          <label>
            B3 (R$/@)
            <input inputMode="decimal" value={b3} onChange={(e) => mexeu(setB3)(e.target.value)} />
          </label>
        </div>
        <div className="linha3">
          <label>
            Comissão R$/@
            <input inputMode="decimal" value={comissao} onChange={(e) => mexeu(setComissao)(e.target.value)} />
          </label>
          <label>
            Distância km
            <input inputMode="decimal" value={km} onChange={(e) => mexeu(setKm)(e.target.value)} />
          </label>
          <label>
            Cab./carreta
            <input inputMode="numeric" value={cab} onChange={(e) => mexeu(setCab)(e.target.value)} />
          </label>
        </div>
        {freteFora && <p className="alerta">Informe as cabeças por carreta. Sem elas o frete não entra na conta e o valor máximo fica alto demais.</p>}
        <div className="linha3">
          <label>
            Categoria da GTA
            <select value={catGTA} onChange={(e) => mexeu(setCatGTA)(e.target.value)}>
              {categoriasDoSexo.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
            </select>
          </label>
          <label>
            Cabeças (opcional)
            <input inputMode="numeric" value={quantidade} onChange={(e) => mexeu(setQuantidade)(e.target.value)} />
          </label>
          <label>
            Data do embarque
            <input type="date" value={embarque} onChange={(e) => mexeu(setEmbarque)(e.target.value)} />
          </label>
        </div>

        <div className="resultado">
          <div className="rotulo">Valor máximo a pagar · {calc?.cotacao.categoria ?? '—'}</div>
          {r && calc ? (
            <>
              <div className="valor">{brl(r.valorMax)}<small>/@</small></div>
              <ul>
                <li><span>Valor por cabeça</span><span>{brl(r.valorCab)}</span></li>
                <li><span>Meta de margem</span><span>{pct(r.margem)}</span></li>
                <li><span>Dias na fazenda</span><span>{r.dias}</span></li>
                <li><span>Data prevista de abate (embarque + 7 + {r.dias} dias)</span><span>{dataBR(calc.cotacao.dataAbatePrevista)}</span></li>
                <li><span>Contrato B3 do mês de abate</span><span>{contratoB3(calc.cotacao.dataAbatePrevista).codigo} · {contratoB3(calc.cotacao.dataAbatePrevista).rotulo}</span></li>
                <li><span>@ de abate</span><span>{num(r.arrobaAbate)}</span></li>
                <li><span>Frete por @</span><span>{brl(r.fretePorArroba)}</span></li>
                <li><span>Desempenho</span><span className="fonte">{r.fonteDesempenho}</span></li>
              </ul>
            </>
          ) : (
            <div className="vazio">Informe a @ e o preço da B3.</div>
          )}
        </div>
        {r && calc && <DetalheCalculo r={r} dataEmbarque={calc.cotacao.dataCompra} cabecas={calc.cotacao.quantidade} />}
        <div className="botoes">
          <button className="btn" disabled={!calc || !!salvaId} onClick={salvar}>
            {salvaId ? 'Cálculo salvo' : 'Salvar cálculo'}
          </button>
          {salvaId && podeCriar && (
            <button className="btn-sec" onClick={outraCategoria}>+ Outra categoria deste produtor</button>
          )}
        </div>
        {erro && <p className="alerta" role="alert">{erro}</p>}
        {aviso && <p className="ok" role="status">{aviso}</p>}
        {resumoJuntos}
      </section>

      <section className="painel">
        <h3>Histórico: previsto (calculadora) × realizado (oportunidade negociada)</h3>
        <p className="sub">
          Previsto = valor máximo da calculadora no dia do cálculo. Realizado = média do valor negociado na
          oportunidade (com o peso da pesagem, quando houver).
          {podeCriar && ' Para juntar várias categorias do mesmo produtor, marque os cálculos em Juntar.'}
        </p>
        {resumoJuntos}
        <TabelaPaginada
          linhas={historico}
          colunas={colunas}
          chave={(l) => l.c.id}
          titulo="Cálculos salvos"
          buscaPlaceholder="Fornecedor, fazenda ou oportunidade"
          nomeExportacao="previsto-x-realizado"
          vazio="Nenhum cálculo salvo ainda."
        />
      </section>
    </>
  );
}
