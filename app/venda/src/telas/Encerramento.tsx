import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { desfazerLiquidacao, liquidarTrava } from '../../../src/dados/venda';
import { contratosAbertos, contratosDoLote, resultadoTrava, venceu, type Liquidacao, type Trava } from '../../../src/dominio/venda/plataforma';
import { emAndamento, impedeSolicitar, NOME_PEDIDO, NOME_SITUACAO, saldoDaMesa } from '../../../src/dominio/venda/solicitacao';
import { vencimentoTrava } from '../../../src/dominio/venda/trava';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { Erros, Numero, Texto } from '../ui';
import { Rolagem } from './Rolagem';

const NOME = { liquidacao: 'Liquidação', rolagem: 'Rolagem' };

/** O que já foi encerrado de uma trava. */
export function Encerrados({ t, desfazer }: { t: Trava; desfazer?: (x: Liquidacao) => void }) {
  if (!t.liquidacoes.length) return null;
  return <ul className="lista-ligada">{t.liquidacoes.map((x) => { const r = resultadoTrava({ ...t, liquidacoes: [x] }); return <li key={x.id}>
    <span>{dataBR(x.data)} · {NOME[x.tipo]} de {num(x.contratos, 0)} {x.contratos === 1 ? 'contrato' : 'contratos'}{x.preco ? ` a ${brl(x.preco)}` : ''}{x.lote ? `, lote ${x.lote}` : ''}</span><b className={r < 0 ? 'negativo' : ''}>{brl(r)}</b>
    {desfazer && <button type="button" className="link" onClick={() => { if (confirm('Desfazer este lançamento?')) desfazer(x); }}>Desfazer</button>}</li>; })}</ul>;
}

/** Liquidar ou rolar uma trava. Com `lote`, já sugere só a parte dele. */
export function Encerramento(p: { t: Trava; hoje: string; lote?: string; embarque?: string; equilibrio?: number | null; acaoInicial?: Liquidacao['tipo']; podeRolar?: boolean; aoRolar: (id: string) => void }) {
  const u = useUsuario();
  const { t } = p;
  const abertos = contratosAbertos(t);
  const daqui = p.lote ? Math.min(abertos, Math.round(contratosDoLote(t, p.lote))) || undefined : abertos;
  const inicio = () => ({ data: venceu(t, p.hoje) ? vencimentoTrava(t.mesVencimento) : p.hoje, contratos: daqui as number | undefined, preco: undefined as number | undefined });
  const naMesa = useLiveQuery(() => banco.solicitacoes.where('travaId').equals(t.id).filter(emAndamento).toArray(), [t.id]) ?? [];
  const pedir = (tipo: Liquidacao['tipo']) => `/mesa?trava=${encodeURIComponent(t.id)}&tipo=${tipo}${p.lote ? `&lote=${encodeURIComponent(p.lote)}` : ''}`;
  const [acao, setAcao] = useState(p.acaoInicial);
  const [l, setL] = useState(inicio);
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const previa = acao && l.contratos && l.preco ? resultadoTrava({ ...t, liquidacoes: [{ id: '', data: l.data, contratos: l.contratos, preco: l.preco, tipo: acao }] }) : null;
  const abrir = (k?: Liquidacao['tipo']) => { setAcao(k); setL(inicio()); setErros([]); setAviso(''); };
  async function tentar(f: () => Promise<unknown>, ok: string) {
    setErros([]); setAviso('');
    try { await f(); setAcao(undefined); setAviso(ok); } catch (x) { setErros(errosDe(x)); }
  }
  const botoes = ([['liquidacao', 'Liquidar'], ['rolagem', 'Rolar derivativo']] as const).filter(([k]) => k !== 'rolagem' || p.podeRolar !== false);
  return (
    <div className="encerramento">
      {abertos > 0 && t.mesVencimento && <p className="sub">{venceu(t, p.hoje) ? `Terminou em ${dataBR(vencimentoTrava(t.mesVencimento))}. Lance o preço de liquidação.` : `Termina em ${dataBR(vencimentoTrava(t.mesVencimento))}, último dia do mês.`}</p>}
      <Encerrados t={t} desfazer={(x) => void tentar(() => desfazerLiquidacao(banco, u, t.id, x.id), 'Lançamento desfeito.')} />
      {abertos > 0 && <div className="segmentado">{botoes.map(([k, r]) => <button type="button" key={k} aria-pressed={acao === k} className={acao === k ? 'ativo' : ''} onClick={() => abrir(acao === k ? undefined : k)}>{r}</button>)}</div>}
      {naMesa.map((s) => <p key={s.id} className="avaliacao atencao"><b>● Solicitação {s.numero}</b> {NOME_PEDIDO[s.tipo].toLowerCase()} de {num(saldoDaMesa(s), 0)} contratos{s.lote ? ` do ${s.lote}` : ''}: {NOME_SITUACAO[s.situacao].toLowerCase()}. <Link to="/mesa">Lance por lá</Link>, para o pedido ser baixado junto.</p>)}
      {abertos > 0 && !naMesa.length && !impedeSolicitar(t, 'liquidacao', p.hoje) && <p className="sub">A mesa ainda não executou? <Link to={pedir('liquidacao')}>Solicitar liquidação</Link>{p.podeRolar !== false && !impedeSolicitar(t, 'rolagem', p.hoje) && <> ou <Link to={pedir('rolagem')}>solicitar rolagem</Link></>}.</p>}
      {abertos > 0 && acao === 'rolagem' && <Rolagem key={abertos} t={t} hoje={p.hoje} lote={p.lote} embarque={p.embarque} equilibrio={p.equilibrio} aoCancelar={() => abrir()} aoRolar={(id) => { abrir(); p.aoRolar(id); }} />}
      {abertos > 0 && acao && acao !== 'rolagem' && <>
        <div className="grade-campos">
          <Texto r="Data do encerramento" tipo="date" v={l.data} m={(v) => setL({ ...l, data: v ?? '' })} />
          <Numero r="Contratos encerrados" inteiro v={l.contratos} m={(v) => setL({ ...l, contratos: v })} dica={`${num(abertos, 0)} em aberto. Pode ser parcial.`} />
          <Numero r="Preço de liquidação (R$/@)" v={l.preco} m={(v) => setL({ ...l, preco: v })} />
        </div>
        {previa != null && t.ferramenta !== 'termo' && <p className={'avaliacao ' + (previa < 0 ? 'atencao' : 'bom')}><b>{brl(previa)}</b> {previa < 0 ? 'a pagar. O mercado subiu; a venda física sai por preço maior. Leia os dois juntos.' : 'a receber.'}</p>}
        <div className="acoes-rodape">
          <button type="button" className="btn" onClick={() => void tentar(() => liquidarTrava(banco, u, t.id, { data: l.data, contratos: l.contratos ?? 0, preco: l.preco, tipo: acao, ...(p.lote && { lote: p.lote }) }), 'Encerramento gravado.')}>Gravar encerramento</button>
          <button type="button" className="btn-sec" onClick={() => abrir()}>Cancelar</button>
        </div></>}
      <Erros e={erros} />
      {aviso && <p className="ok" role="status">{aviso}</p>}
    </div>
  );
}
