import { nomeFrigorifico } from '../../../src/dominio/venda/frigorificos';
import { useState } from 'react';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { excluirVenda, salvarVenda } from '../../../src/dados/venda';
import { ESTADOS, feriadosEntre, textoPrazo } from '../../../src/dominio/calendario';
import { somarDias } from '../../../src/dominio/compra/datas';
import { contaLote, FAZENDAS_VENDA } from '../../../src/dominio/venda/plataforma';
import { DIAS_SEMANA, diaSemana, diasDeEmbarque, estadoDaFazenda, ID_DIAS, SEMANAS, textoDias, textoSemanas, type AvisoEmbarque } from '../../../src/dominio/venda/dia-embarque';
import { dataBR } from '../../../src/ui/formato';
import { nomeFazenda, type DadosVenda } from '../dados';
import { Erros, Escolha, Numero, Texto } from '../ui';

/** segunda a domingo */
const ORDEM = [1, 2, 3, 4, 5, 6, 0];
const DIAS_A_FRENTE = 120;

/** Feriados à frente, nacionais e dos estados das fazendas, com os lotes que embarcariam no dia. */
function Feriados({ d }: { d: DadosVenda }) {
  const ate = somarDias(d.hoje, DIAS_A_FRENTE);
  const usados = [...new Set(FAZENDAS_VENDA.flatMap((f) => estadoDaFazenda(d.avisosEmbarque, f) ?? []))];
  const lista = [...new Map([undefined, ...usados].flatMap((uf) => feriadosEntre(d.hoje, ate, uf)).map((f) => [f.data + (f.uf ?? ''), f])).values()].sort((a, b) => a.data.localeCompare(b.data));
  const lotes = d.lotes.filter((l) => !l.embarcadoEm).map((l) => ({ l, data: contaLote(l).dataEmbarque }));
  return <ul className="lista-avisos">{lista.map((f) => {
    const nele = lotes.filter((x) => x.data === f.data && (!f.uf || estadoDaFazenda(d.avisosEmbarque, x.l.fazenda) === f.uf)).map((x) => x.l.nome);
    return <li key={f.data + (f.uf ?? '')}><span><b>{dataBR(f.data)}, {diaSemana(f.data)}: {f.nome}</b><small>{f.uf ? `Só em ${f.uf}` : 'Nacional'}{nele.length > 0 && <span className="dia-ruim"> · ▲ embarque de {nele.join(', ')}</span>}</small></span></li>;
  })}</ul>;
}

/** Dias da semana em que se embarca, feriados, avisos por semana do mês e prazo de recebimento dos frigoríficos. */
export function AvisosEmbarque({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const [tipo, setTipo] = useState<'embarque' | 'recebimento'>('embarque');
  const [novo, setNovo] = useState<Partial<AvisoEmbarque>>({});
  const [prazo, setPrazo] = useState<{ dias?: number; uteis: boolean }>({ uteis: true });
  const [erros, setErros] = useState<string[]>([]);
  const geral = d.avisosEmbarque.find((a) => a.id === ID_DIAS);
  const dias = diasDeEmbarque(d.avisosEmbarque);
  const lista = d.avisosEmbarque.filter((a) => a.id !== ID_DIAS).sort((a, b) => Number(!!a.recebimento) - Number(!!b.recebimento) || (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));
  const frigorificos = [...new Set([...d.frigorificos.map(nomeFrigorifico), ...d.lotes.flatMap((l) => l.frigorifico ?? [])])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const m = (x: Partial<AvisoEmbarque>) => setNovo({ ...novo, ...x });
  const gravar = async (f: () => Promise<void>) => { try { await f(); setErros([]); } catch (e) { setErros(errosDe(e)); } };
  const alternar = (v: number[] | undefined, k: number) => (v?.includes(k) ? v.filter((y) => y !== k) : [...(v ?? []), k].sort());
  const mudarGeral = (x: Partial<AvisoEmbarque>) => gravar(() => salvarVenda(banco, u, 'avisosEmbarque', { ...geral, ...x, id: ID_DIAS }));
  const mudarDia = (k: number) => {
    const x = alternar(dias, k);
    if (x.length) void mudarGeral({ dias: x }); else setErros(['Deixe pelo menos um dia de embarque.']);
  };
  const incluir = () => {
    if (tipo === 'recebimento') {
      if (!prazo.dias || prazo.dias < 0) { setErros(['Informe em quantos dias o frigorífico paga.']); return; }
      // um prazo por frigorífico: o novo troca o antigo
      const antigo = d.avisosEmbarque.find((a) => a.recebimento && (a.frigorifico ?? '') === (novo.frigorifico ?? ''));
      void gravar(async () => { await salvarVenda(banco, u, 'avisosEmbarque', { ...antigo, id: antigo?.id ?? novoId(), frigorifico: novo.frigorifico, recebimento: { dias: prazo.dias!, uteis: prazo.uteis } }); setNovo({}); setPrazo({ uteis: prazo.uteis }); });
      return;
    }
    const e = [!novo.texto?.trim() && 'Escreva o aviso.', !novo.semana?.length && !novo.semanas?.length && 'Marque os dias da semana ou a semana do mês.'].filter((x): x is string => !!x);
    if (e.length) { setErros(e); return; }
    void gravar(async () => { await salvarVenda(banco, u, 'avisosEmbarque', { ...novo, texto: novo.texto!.trim(), id: novoId() }); setNovo({}); });
  };
  const escolhaFrigorifico = <Escolha r="Frigorífico" v={novo.frigorifico} vazio="Todos" m={(v) => m({ frigorifico: v || undefined })} op={frigorificos.map((x) => ({ id: x, nome: x }))} />;
  const quando = (a: AvisoEmbarque) => (a.de && !a.semana?.length && !a.semanas?.length ? (a.ate && a.ate !== a.de ? `${dataBR(a.de)} a ${dataBR(a.ate)}` : dataBR(a.de)) : textoSemanas(a));
  return (
    <section className="painel" data-campo="avisos-embarque">
      <h2>Avisos de embarque e recebimento</h2>
      <p className="sub">Embarques de {textoDias(dias)}. Data fora destes dias, em feriado ou com aviso cadastrado aparece marcada nos lotes.</p>
      <div className="dias-semana" role="group" aria-label="Dias de embarque">{ORDEM.map((k) => <label key={k} className="check"><input type="checkbox" checked={dias.includes(k)} onChange={() => mudarDia(k)} />{DIAS_SEMANA[k]}</label>)}</div>
      {!!lista.length && <><h3>Avisos cadastrados</h3><ul className="lista-avisos">{lista.map((a) => <li key={a.id}>
        {a.recebimento ? <span><b>{a.frigorifico ? `${a.frigorifico} paga` : 'Todos os frigoríficos pagam'} em {textoPrazo(a.recebimento)}</b><small>Recebimento, contado do embarque{a.frigorifico ? '' : '. Vale para quem não tem prazo próprio'}</small></span>
          : <span><b>{a.texto}</b><small>{[quando(a), a.frigorifico, a.fazenda && nomeFazenda(a.fazenda)].filter(Boolean).join(' · ')}</small></span>}
        <button type="button" className="link" aria-label={`Excluir o aviso ${a.texto ?? a.frigorifico ?? ''}`} onClick={() => void gravar(() => excluirVenda(banco, u, 'avisosEmbarque', a.id))}>Excluir</button>
      </li>)}</ul></>}
      <h3>Novo aviso</h3>
      <div className="segmentado">{([['embarque', 'Embarque'], ['recebimento', 'Recebimento']] as const).map(([k, r]) => <button type="button" key={k} aria-pressed={tipo === k} className={tipo === k ? 'ativo' : ''} onClick={() => { setTipo(k); setErros([]); }}>{r}</button>)}</div>
      {tipo === 'embarque' ? <div className="grade-campos">
        <Texto r="Aviso" v={novo.texto} m={(v) => m({ texto: v })} dica="Ex.: frigorífico não abate, manutenção, estrada interditada." />
        {escolhaFrigorifico}
        <Escolha r="Fazenda" v={novo.fazenda} vazio="Todas" m={(v) => m({ fazenda: v || undefined })} op={FAZENDAS_VENDA.map((x) => ({ id: x, nome: nomeFazenda(x) }))} />
        <fieldset className="escolhas-aviso"><legend>Dias da semana</legend><div className="dias-semana">{ORDEM.map((k) => <label key={k} className="check"><input type="checkbox" checked={!!novo.semana?.includes(k)} onChange={() => m({ semana: alternar(novo.semana, k) })} />{DIAS_SEMANA[k]}</label>)}</div></fieldset>
        <fieldset className="escolhas-aviso"><legend>Semana do mês (sem marcar, vale para todas)</legend><div className="dias-semana">{SEMANAS.map((s) => <label key={s.n} className="check"><input type="checkbox" checked={!!novo.semanas?.includes(s.n)} onChange={() => m({ semanas: alternar(novo.semanas, s.n) })} /><span>{s.nome} <small>({s.dias})</small></span></label>)}</div></fieldset>
      </div> : <div className="grade-campos">
        {escolhaFrigorifico}
        <Numero r="Paga em quantos dias" inteiro v={prazo.dias} m={(v) => setPrazo({ ...prazo, dias: v })} dica="Contados do embarque. Muda o recebimento previsto dos lotes e o caixa." />
        <Escolha r="Tipo de dia" v={prazo.uteis ? 'uteis' : 'corridos'} m={(v) => setPrazo({ ...prazo, uteis: v === 'uteis' })} op={[{ id: 'uteis', nome: 'Dias úteis' }, { id: 'corridos', nome: 'Dias corridos' }]} />
      </div>}
      <Erros e={erros} />
      <button type="button" className="btn-sec" onClick={incluir}>{tipo === 'embarque' ? 'Incluir aviso' : 'Salvar prazo'}</button>
      <h3>Feriados</h3>
      <p className="sub">Nacionais e do estado de cada fazenda, nos próximos {DIAS_A_FRENTE} dias. Feriado de município não entra.</p>
      <div className="grade-campos">{FAZENDAS_VENDA.map((f) => <Escolha key={f} r={nomeFazenda(f)} v={estadoDaFazenda(d.avisosEmbarque, f)} vazio="Escolha o estado" m={(v) => void mudarGeral({ dias, estados: { ...geral?.estados, [f]: v } })} op={ESTADOS.map((x) => ({ id: x, nome: x }))} />)}</div>
      <Feriados d={d} />
    </section>
  );
}
