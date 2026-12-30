import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import {
  animaisDaOportunidade,
  concluirPesagem,
  corrigirAnimal,
  excluirAnimal,
  mapaDaOportunidade,
  podePesar,
  registrarAnimais,
  type NovoAnimal,
} from '../dados/pesagem';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import { pesagemCongelada } from '../dominio/compra/congelar';
import { AvisoCongelado } from '../ui/Congelado';
import { animaisAtivos, proximoIdUsual } from '../dominio/compra/calculos';
import { lerArquivoBalanca, pesoMedioDaCategoria, previstoXPesado, resumoPesagem, type LeituraBalanca } from '../dominio/compra/pesagem';
import { ROTULO_STATUS } from '../dominio/compra/status';
import type { AnimalPesado, Sexo } from '../dominio/compra/tipos';
import { validarAnimal, type AlertaPesagem } from '../dominio/compra/validacoes';
import { useCadastros } from '../ui/cadastros';
import { CampoNumero } from '../ui/CampoNumero';
import { dataHoraBR, num } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';

/** Últimas escolhas ficam guardadas: a categoria só troca quando o operador mudar. */
const CHAVE_ULTIMA = 'compra-gado.pesagem.ultima';
interface Ultima { categoriaGTA: string; carga: number; sexo?: Sexo }
const NENHUM: AnimalPesado[] = [];

export default function TelaPesagem() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const u = useUsuario();
  const cad = useCadastros();
  const op = useLiveQuery(() => banco.oportunidades.get(id), [id]);
  const mapa = useLiveQuery(() => mapaDaOportunidade(banco, id), [id]);
  const animais = useLiveQuery(() => animaisDaOportunidade(banco, id), [id]) ?? NENHUM;
  const ativos = useMemo(() => animaisAtivos(animais), [animais]);
  const resumo = useMemo(() => (op ? resumoPesagem(op, animais) : null), [op, animais]);
  const pxp = useMemo(() => previstoXPesado(op ?? { itens: [] }, animais), [op, animais]);

  // as categorias das linhas da oportunidade; "Outra era" abre a lista toda (a linha nasce sozinha)
  const [corrigindo, setCorrigindo] = useState(false);
  const [todasEras, setTodasEras] = useState(false);
  const categorias = useMemo(() => {
    const daOp = new Set(op?.itens.map((i) => i.categoriaGTA));
    return cad.categorias.filter((c) => daOp.has(c.codigo));
  }, [op, cad.categorias]);
  const outras = useMemo(() => cad.categorias.filter((c) => !categorias.includes(c)), [cad.categorias, categorias]);

  const [ultima, setUltima] = useState<Ultima | null>(null);
  const [idUsual, setIdUsual] = useState('');
  const [idEditado, setIdEditado] = useState(false);
  const [pesoTexto, setPesoTexto] = useState('');
  const peso = pesoDoTexto(pesoTexto);
  const [obs, setObs] = useState('');
  const [alertas, setAlertas] = useState<AlertaPesagem[]>([]);
  const [confirmar, setConfirmar] = useState(false);
  const [editando, setEditando] = useState<AnimalPesado | null>(null);
  const [aviso, setAviso] = useState('');
  const [importacao, setImportacao] = useState<{ leituras: LeituraBalanca[]; ignoradas: number; nome: string } | null>(null);
  const campoPeso = useRef<HTMLInputElement>(null);
  const gravando = useRef(false);

  // última categoria/carga/sexo: do aparelho ou, na primeira vez, da 1ª linha da oportunidade
  useEffect(() => {
    if (!op || ultima) return;
    let salva: Ultima | null = null;
    try { salva = JSON.parse(localStorage.getItem(CHAVE_ULTIMA + '.' + op.id) ?? 'null'); } catch { /* sem dado salvo */ }
    const ultimoAnimal = ativos.at(-1);
    if (salva && !cad.categorias.some((c) => c.codigo === salva!.categoriaGTA)) salva = null;
    setUltima(salva ?? {
      categoriaGTA: ultimoAnimal?.categoriaGTA ?? op.itens[0]?.categoriaGTA ?? 'M13-24',
      carga: ultimoAnimal?.carga ?? 1,
    });
  }, [op, ultima, ativos, cad.categorias]);

  useEffect(() => {
    if (op && ultima) localStorage.setItem(CHAVE_ULTIMA + '.' + op.id, JSON.stringify(ultima));
  }, [op, ultima]);

  // ID usual sugerido: sequência do último pesado (editável)
  useEffect(() => {
    if (!editando && !idEditado) setIdUsual(proximoIdUsual(animais, '1'));
  }, [animais, editando, idEditado]);

  if (op === undefined) return <section className="painel"><p>Carregando…</p></section>;
  if (!op || !resumo || !ultima) return <section className="painel"><p>Oportunidade não encontrada. <Link to="/oportunidades">Voltar</Link></p></section>;

  // negociada com a pesagem concluída: os pesos só mudam na correção do Gestor
  const presa = podePesar(op) && pesagemCongelada(op, mapa ?? undefined);
  const pode = podeMexer(u, 'pesagem') && podePesar(op) && (!presa || corrigindo);
  const cat = cad.categorias.find((c) => c.codigo === ultima.categoriaGTA);
  const sexo: Sexo = ultima.sexo ?? cat?.sexo ?? 'M';
  const descCat = (cod: string) => cad.categorias.find((c) => c.codigo === cod)?.descricao ?? cod;

  /** Sempre dentro do toque: assim o celular mantém o teclado aberto entre um animal e outro. */
  const focarPeso = () => campoPeso.current?.focus({ preventScroll: true });

  function limpar() {
    setPesoTexto('');
    setObs('');
    setAlertas([]);
    setConfirmar(false);
    setEditando(null);
    setIdEditado(false);
    focarPeso();
  }

  async function gravar() {
    if (!pode || !op || gravando.current) return;
    focarPeso();
    const novo: NovoAnimal = {
      idUsual,
      categoriaGTA: ultima!.categoriaGTA,
      sexo: sexo !== cat?.sexo ? sexo : undefined,
      pesoVivoKg: peso ?? 0,
      carga: ultima!.carga,
      observacao: obs.trim() || undefined,
    };
    const a = validarAnimal({ ...novo, sexoObservado: sexo }, animais, cad.categorias, editando?.id,
      pesoMedioDaCategoria(op, novo.categoriaGTA));
    setAlertas(a);
    if (a.some((x) => x.bloqueia)) return;
    // alerta (peso fora da faixa/média, sexo diferente): Enter de novo confirma
    if (a.length && !confirmar) {
      setConfirmar(true);
      return;
    }
    // limpa já, sem esperar gravar, para o próximo peso entrar em seguida
    const corrigido = editando;
    const texto = { peso: pesoTexto, obs };
    gravando.current = true;
    limpar();
    try {
      if (corrigido) await corrigirAnimal(banco, u, corrigido.id, novo);
      else await registrarAnimais(banco, u, op.id, [novo]);
      setAviso(corrigido ? `Animal ${novo.idUsual} corrigido.` : `Animal ${novo.idUsual} gravado: ${num(novo.pesoVivoKg, Number.isInteger(novo.pesoVivoKg) ? 0 : 1)} kg.`);
    } catch (e) {
      setPesoTexto(texto.peso);
      setObs(texto.obs);
      setEditando(corrigido);
      setIdUsual(novo.idUsual);
      setIdEditado(true);
      setAviso('');
      setAlertas([{ tipo: 'peso_fora_faixa', mensagem: 'Não gravou: ' + (e as Error).message, bloqueia: true }]);
    } finally {
      gravando.current = false;
    }
  }

  function editar(a: AnimalPesado) {
    if (!pode) return;
    setEditando(a);
    setIdUsual(a.idUsual);
    setPesoTexto(String(a.pesoVivoKg).replace('.', ','));
    setObs(a.observacao ?? '');
    setUltima({ categoriaGTA: a.categoriaGTA, carga: a.carga, sexo: a.sexo });
    setAlertas([]);
    setConfirmar(false);
    setAviso('');
    campoPeso.current?.scrollIntoView({ block: 'center' });
    focarPeso();
    setTimeout(() => campoPeso.current?.select(), 0);
  }

  async function excluir() {
    if (!editando || !confirm(`Excluir o animal ${editando.idUsual} (${num(editando.pesoVivoKg, 0)} kg)? Fica registrado no log.`)) return;
    await excluirAnimal(banco, u, editando.id);
    setAviso(`Animal ${editando.idUsual} excluído.`);
    limpar();
  }

  async function lerArquivo(f: File | undefined) {
    if (!f) return;
    const r = lerArquivoBalanca(await f.text(), cad.categorias.map((c) => c.codigo));
    setImportacao({ leituras: r.leituras, ignoradas: r.ignoradas.length, nome: f.name });
  }

  async function importar() {
    if (!importacao || !op) return;
    const lista: NovoAnimal[] = [];
    const recusados: string[] = [];
    let base = [...animais];
    for (const l of importacao.leituras) {
      const id = l.idUsual ?? proximoIdUsual(base, '1');
      const novo: NovoAnimal = {
        idUsual: id,
        pesoVivoKg: l.pesoVivoKg,
        categoriaGTA: l.categoriaGTA ?? ultima!.categoriaGTA,
        carga: l.carga ?? ultima!.carga,
        origemPeso: 'balanca_arquivo',
      };
      const bloqueio = validarAnimal(novo, base, cad.categorias, undefined, pesoMedioDaCategoria(op, novo.categoriaGTA)).find((x) => x.bloqueia);
      if (bloqueio) {
        recusados.push(`${id}: ${bloqueio.mensagem}`);
        continue;
      }
      lista.push(novo);
      base = [...base, { ...novo, id: 'tmp' + base.length, mapaId: '', pesadoEm: '', pesadoPor: '' }];
    }
    if (lista.length) await registrarAnimais(banco, u, op.id, lista);
    setImportacao(null);
    setAviso(`${lista.length} animais importados de ${importacao.nome}.` + (recusados.length ? ` Recusados: ${recusados.join('; ')}` : ''));
  }

  async function concluir() {
    if (!op) return;
    // sem janela de confirmação: conclui e volta direto para a oportunidade
    const diferenca = pxp.pesado !== pxp.previsto
      ? ` Foram pesados ${pxp.pesado} animais (oportunidade criada com ${pxp.previsto}).`
      : '';
    await concluirPesagem(banco, u, op.id);
    // volta para a oportunidade, já com as linhas ajustadas pelo mapa
    navigate('/oportunidades/' + op.id, {
      state: { aviso: 'Pesagem concluída. As linhas foram ajustadas pelo mapa de pesagem.' + diferenca },
    });
  }

  const colunas: Coluna<AnimalPesado>[] = [
    { id: 'id', titulo: 'ID usual', texto: (a) => a.idUsual },
    { id: 'cat', titulo: 'Categoria', texto: (a) => descCat(a.categoriaGTA) + (a.sexo ? ` (${a.sexo === 'M' ? 'macho' : 'fêmea'})` : '') },
    { id: 'peso', titulo: 'Peso kg', texto: (a) => num(a.pesoVivoKg, Number.isInteger(a.pesoVivoKg) ? 0 : 1), numero: true },
    { id: 'carga', titulo: 'Carga', texto: (a) => String(a.carga), numero: true },
    { id: 'obs', titulo: 'Observação', texto: (a) => a.observacao ?? '' },
    { id: 'quando', titulo: 'Pesado em', texto: (a) => dataHoraBR(a.pesadoEm), visivel: false },
    { id: 'origem', titulo: 'Origem', texto: (a) => (a.origemPeso === 'balanca_arquivo' ? 'arquivo da balança' : 'digitado'), visivel: false },
  ];

  return (
    <div className="tela-pesagem">
      <section className="painel">
        <Link to={'/oportunidades/' + op.id} className="voltar">Voltar para a Oportunidade nº {op.numero}</Link>
        <h2>Mapa de pesagem</h2>
        <p className="sub">
          {cad.nomeBP(op.fornecedorBP)} · <span className={'chip st-' + op.status}>{ROTULO_STATUS[op.status]}</span>
          {mapa?.concluidoEm && <> · concluída em {dataHoraBR(mapa.concluidoEm)}</>}
        </p>
        {presa && <AvisoCongelado campos={{ pesos: { rotulo: 'Pesos', motivo: 'a compra já foi negociada com esta pesagem' } }} gestor={u.perfis.includes('gestor')} corrigindo={corrigindo} aoCorrigir={() => setCorrigindo(true)} dica="Só o Gestor corrige os pesos." />}
        {!pode && !presa && (
          <p className="info">
            {podePesar(op) ? 'Só o perfil Balanceiro (ou Gestor) pesa. Troque o perfil no topo.' : 'Esta oportunidade não aceita mais pesagem.'}
          </p>
        )}
      </section>

      <section className="cards" aria-label="Totais da pesagem">
        <div className={'card' + (pxp.pesado > pxp.previsto ? ' alerta-card' : '')}>
          <span>Cabeças pesadas</span>
          <strong>{pxp.pesado} / {pxp.previsto}</strong>
          <small>
            pesadas / criadas na oportunidade
            {pxp.pesado !== pxp.previsto && (
              <> · <b>{pxp.pesado > pxp.previsto ? `+${pxp.pesado - pxp.previsto} a mais` : `faltam ${pxp.previsto - pxp.pesado}`}</b></>
            )}
          </small>
        </div>
        <div className="card por-categoria">
          <span>Por categoria</span>
          {pxp.porCategoria.map((c) => (
            <div key={c.categoriaGTA} className={c.pesado > c.previsto ? 'acima' : ''}>
              {descCat(c.categoriaGTA)} <b className="num">{c.pesado} / {c.previsto}</b>
            </div>
          ))}
          <small>pesadas / criadas</small>
        </div>
        <div className="card"><span>Peso médio</span><strong>{num(resumo.pesoMedio, 1)} kg</strong></div>
        <div className="card destaque"><span>Total de Arrobas</span><strong>{num(resumo.totalArrobas)}</strong><small>peso vivo × RC ÷ 15</small></div>
        <div className="card"><span>Peso Médio Arrobas</span><strong>{num(resumo.pesoMedioArrobas, 3)}</strong></div>
      </section>

      {pode && (
        <section className="painel balanca">
          <h3>{editando ? `Corrigir animal ${editando.idUsual}` : 'Pesar animal'}</h3>
          <div className="linha-curral">
            <label>
              Carga
              <CampoNumero inteiro rotulo="Carga" valor={ultima.carga} aoMudar={(n) => setUltima({ ...ultima, carga: n && n > 0 ? n : 1 })} />
            </label>
            <label className="cat">
              Categoria
              <select value={ultima.categoriaGTA} onChange={(e) => {
                if (e.target.value === 'outra') { setTodasEras(true); return; }
                setUltima({ ...ultima, categoriaGTA: e.target.value, sexo: undefined });
                focarPeso();
              }}>
                {categorias.map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
                {(todasEras ? outras : outras.filter((c) => c.codigo === ultima.categoriaGTA)).map((c) => <option key={c.codigo} value={c.codigo}>{c.descricao}</option>)}
                {!todasEras && outras.length > 0 && <option value="outra">Outra era…</option>}
              </select>
              {todasEras && <small className="dica">Todas as eras liberadas. A linha nova entra sozinha na oportunidade.</small>}
            </label>
            <div className="campo-sexo">
              <span>Sexo</span>
              <div className="segmentado" role="radiogroup" aria-label="Sexo">
                {(['M', 'F'] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={sexo === s} className={sexo === s ? 'ativo' : ''}
                    onPointerDown={(e) => e.preventDefault()} onClick={() => { setUltima({ ...ultima, sexo: s === cat?.sexo ? undefined : s }); focarPeso(); }}>
                    {s === 'M' ? 'Macho' : 'Fêmea'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <form className="linha-curral" onSubmit={(e) => { e.preventDefault(); void gravar(); }}>
            <label>
              ID usual
              <input value={idUsual} inputMode="numeric" onChange={(e) => { setIdUsual(e.target.value); setIdEditado(true); setConfirmar(false); }} />
            </label>
            <label className="peso">
              Peso vivo (kg)
              <PesoInput texto={pesoTexto} aoMudar={(t) => { setPesoTexto(t); setConfirmar(false); }} entrada={campoPeso} />
            </label>
            <label className="obs">
              Observação
              <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" />
            </label>
            <div className="acoes-curral">
              <button className="btn grande" type="submit" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>{confirmar ? 'Gravar assim mesmo' : editando ? 'Salvar correção' : 'Gravar (Enter)'}</button>
              {editando && <button type="button" className="btn-sec" onClick={limpar}>Cancelar</button>}
              {editando && <button type="button" className="btn-sec perigo" onClick={excluir}>Excluir</button>}
            </div>
          </form>
          {alertas.length > 0 && (
            <ul className={alertas.some((a) => a.bloqueia) ? 'erros' : 'alertas-peso'} role="alert">
              {alertas.map((a) => <li key={a.mensagem}>{a.mensagem}</li>)}
              {confirmar && <li><strong>Confira e aperte Enter de novo para gravar.</strong></li>}
            </ul>
          )}
          {aviso && <p className="ok" role="status">{aviso}</p>}

          <details className="importar">
            <summary>Importar arquivo da balança</summary>
            <p className="sub">
              CSV ou TXT. Uma linha por animal: só o peso, ou ID e peso, ou com cabeçalho (ID; Peso; Categoria; Carga).
              Sem categoria/carga no arquivo, usa as escolhidas acima.
            </p>
            <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => { void lerArquivo(e.target.files?.[0]); e.target.value = ''; }} />
            {importacao && (
              <div className="alerta ok">
                {importacao.leituras.length} pesos lidos em {importacao.nome}
                {importacao.ignoradas > 0 && ` (${importacao.ignoradas} linhas ignoradas)`}.
                <button className="btn-sec" onClick={importar} disabled={!importacao.leituras.length}>Importar</button>
                <button className="btn-sec" onClick={() => setImportacao(null)}>Cancelar</button>
              </div>
            )}
          </details>
        </section>
      )}

      <section className="painel">
        <div className="titulo-acoes">
          <h3>Animais pesados</h3>
          {pode && !mapa?.concluidoEm && resumo.cabecas > 0 && <button className="btn" onClick={concluir}>Concluir pesagem</button>}
          {mapa?.concluidoEm && <Link className="btn" to={'/oportunidades/' + op.id}>Ajustar linhas na oportunidade ›</Link>}
        </div>
        {pode && <p className="sub">Toque num animal para corrigir ou excluir.</p>}
        <TabelaPaginada
          linhas={[...ativos].reverse()}
          colunas={colunas}
          chave={(a) => a.id}
          aoAbrir={pode ? editar : undefined}
          nomeExportacao={`mapa-pesagem-${op.numero}`}
          buscaPlaceholder="ID usual, categoria, carga"
          vazio="Nenhum animal pesado ainda."
        />
      </section>

      {resumo.cabecas > 0 && (
        <section className="painel">
          <h3>Por carga e categoria</h3>
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr><th>Carga</th><th>Categoria</th><th className="n">Cabeças</th><th className="n">Peso médio kg</th><th className="n">Total de Arrobas</th></tr>
              </thead>
              <tbody>
                {resumo.grupos.map((g) => (
                  <tr key={g.carga + g.categoriaGTA}>
                    <td>{g.carga}</td><td>{descCat(g.categoriaGTA)}</td>
                    <td className="n">{g.cabecas}</td><td className="n">{num(g.pesoMedio, 1)}</td><td className="n">{num(g.arrobas)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {resumo.porCarga.map((c) => (
                  <tr key={'c' + c.carga} className="subtotal">
                    <td colSpan={2}>Carga {c.carga}</td><td className="n">{c.cabecas}</td><td></td><td className="n">{num(c.arrobas)}</td>
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/** Campo do peso: teclado numérico, aceita vírgula, Enter grava (submete o formulário). */
function PesoInput(p: { texto: string; aoMudar: (t: string) => void; entrada: React.RefObject<HTMLInputElement | null> }) {
  return (
    <input
      ref={p.entrada}
      className="num peso-grande"
      inputMode="decimal"
      enterKeyHint="next"
      autoComplete="off"
      autoFocus
      aria-label="Peso vivo em kg"
      value={p.texto}
      onChange={(e) => p.aoMudar(e.target.value.replace(/[^\d,.]/g, '').replace('.', ','))}
    />
  );
}

function pesoDoTexto(t: string): number | undefined {
  const n = Number(t.replace(',', '.'));
  return t && Number.isFinite(n) ? n : undefined;
}
