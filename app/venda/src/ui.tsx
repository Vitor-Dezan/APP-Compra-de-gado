import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CampoNumero } from '../../src/ui/CampoNumero';
import { useCongelado } from '../../src/ui/Congelado';
import { num } from '../../src/ui/formato';
import { FERRAMENTAS, type Ferramenta, type MesExposicao } from '../../src/dominio/venda/plataforma';
import { mesCurto } from './dados';
import { CampoData } from './CampoData';
import { ultimaLista } from './rastro';

/** `perto` = data prevista: o calendário abre nela. `aviso` marca os dias com algum aviso. */
export function Texto(p: { r: string; v?: string; m: (v: string | undefined) => void; tipo?: string; lista?: string[]; largo?: boolean; dica?: string; travado?: boolean; c?: string; perto?: string; aviso?: (data: string) => string | undefined }) {
  const preso = useCongelado(p.c);
  if (p.tipo === 'date') return <CampoData r={p.r} v={p.v} m={p.m} perto={p.perto} aviso={p.aviso} dica={p.dica} travado={p.travado || !!preso} titulo={preso && `Congelado: ${preso.motivo}`} />;
  const id = 'l-' + p.r.replace(/\W+/g, '');
  return (
    <label className={p.largo ? 'largo' : ''}>{p.r}
      <input type={p.tipo ?? 'text'} value={p.v ?? ''} list={p.lista ? id : undefined} disabled={p.travado || !!preso} title={preso && `Congelado: ${preso.motivo}`} onChange={(e) => p.m(e.target.value || undefined)} />
      {p.lista && <datalist id={id}>{p.lista.map((x) => <option key={x} value={x} />)}</datalist>}
      {p.dica && <small>{p.dica}</small>}
    </label>
  );
}
export function Numero(p: { r: string; v?: number; m: (v: number | undefined) => void; casas?: number; inteiro?: boolean; pct?: boolean; dica?: string; c?: string; travado?: boolean }) {
  const preso = useCongelado(p.c);
  return <label title={preso && `Congelado: ${preso.motivo}`}>{p.r}<CampoNumero somenteLeitura={!!preso || !!p.travado} rotulo={p.r} valor={p.v} aoMudar={p.m} casas={p.casas} inteiro={p.inteiro} escala={p.pct ? 100 : 1} />{p.dica && <small>{p.dica}</small>}</label>;
}
export function Escolha(p: { r: string; v?: string; m: (v: string) => void; op: { id: string; nome: string }[]; vazio?: string; c?: string; travado?: boolean }) {
  const preso = useCongelado(p.c);
  return <label title={preso && `Congelado: ${preso.motivo}`}>{p.r}<select disabled={p.travado || !!preso} value={p.v ?? ''} onChange={(e) => p.m(e.target.value)}>{p.vazio != null && <option value="">{p.vazio}</option>}{p.op.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>;
}
/** Lista de bancos à vista, com a opção de escrever um que ainda não foi usado. No termo pode ficar para depois. */
export function EscolhaBanco(p: { r: string; v: string; m: (v: string) => void; bancos: string[]; termo?: boolean; c?: string }) {
  const preso = useCongelado(p.c);
  const [outro, setOutro] = useState(false);
  const r = p.termo ? `${p.r} ou frigorífico` : p.r;
  if (outro) return <label>{r}<input autoFocus aria-label={r} value={p.v} placeholder="Escreva o nome" onChange={(e) => p.m(e.target.value)} /><button type="button" className="link" onClick={() => { setOutro(false); if (!p.bancos.includes(p.v)) p.m(''); }}>Voltar para a lista</button></label>;
  return <label title={preso && `Congelado: ${preso.motivo}`}>{r}<select disabled={!!preso} value={p.v} onChange={(e) => { if (e.target.value === '+') { p.m(''); setOutro(true); } else p.m(e.target.value); }}>
    <option value="">{p.termo ? 'Definir depois' : 'Escolha o banco'}</option>
    {[...new Set([...p.bancos, p.v])].filter(Boolean).map((x) => <option key={x} value={x}>{x}</option>)}
    <option value="+">Outro banco…</option></select>{p.termo && <small>O frigorífico é escolhido em Lotes e embarques.</small>}</label>;
}
export function Erros({ e }: { e: string[] }) {
  return e.length ? <ul className="erros" role="alert">{e.map((x) => <li key={x}>{x}</li>)}</ul> : null;
}
export function Numeros({ itens }: { itens: [string, string, string?][] }) {
  return <dl className="numeros">{itens.map(([r, v, d]) => <div key={r}><dt>{r}</dt><dd>{v}</dd>{d && <small>{d}</small>}</div>)}</dl>;
}
/** O voltar leva para a lista de onde a pessoa veio; `voltar` é a de quem abriu a tela direto. */
export function Titulo(p: { voltar?: [string, string]; titulo: string; sub?: ReactNode; acoes?: ReactNode }) {
  const voltar = p.voltar && ultimaLista(p.voltar);
  return (
    <div className="titulo-tela">
      <div>{voltar && <Link className="voltar" to={voltar[0]} state={{ voltou: true }}>{voltar[1]}</Link>}<h1>{p.titulo}</h1>{p.sub && <p>{p.sub}</p>}</div>
      {p.acoes && <div className="botoes">{p.acoes}</div>}
    </div>
  );
}

/** Quanto já foi travado: barra e números. */
export function Progresso({ feito, total }: { feito: number; total: number }) {
  // diferença menor que meio contrato não é pendência
  const p = feito > 0 && feito >= total - 0.5 ? 1 : total > 0 ? feito / total : 0;
  return <span className="progresso"><span>{num(feito, feito % 1 ? 1 : 0)} de {num(total, total % 1 ? 1 : 0)}</span><i aria-hidden="true"><b className={p >= 1 ? 'cheio' : ''} style={{ width: `${p * 100}%` }} /></i></span>;
}
/** Texto principal e uma linha de apoio, como o identificador do Fiori. */
export const Duplo = ({ a, b, forte }: { a: ReactNode; b?: ReactNode; forte?: boolean }) => <span className={'duplo' + (forte ? ' forte' : '')}><span>{a}</span>{b && <small>{b}</small>}</span>;
export const Tipo = ({ f }: { f?: Ferramenta }) => { const x = FERRAMENTAS.find((y) => y.id === f); return x ? <span className="tipo-trava"><i style={{ background: x.cor }} />{x.nome}</span> : <span className="apagado">—</span>; };

const PARTES = [...FERRAMENTAS.map((f) => ({ ...f, id: f.id as string })), { id: 'sem', nome: 'Sem trava', cor: '' }];
const valorDe = (m: MesExposicao, id: string) => (id === 'sem' ? m.semTrava : m.travado[id as keyof MesExposicao['travado']]);

/** Arrobas por mês: o que está travado, por ferramenta, e o que falta. Clicar escolhe o mês. */
export function GraficoExposicao(p: { meses: MesExposicao[]; escolhido?: string; aoEscolher: (mes: string) => void }) {
  const [sobre, setSobre] = useState<string | null>(null);
  const alturas = p.meses.map((m) => m.totalTravado + m.semTrava);
  const bruto = Math.max(1, ...alturas) / 4;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((x) => x * pot).find((x) => x >= bruto)!;
  const teto = passo * 4;
  const usadas = PARTES.filter((s) => p.meses.some((m) => valorDe(m, s.id) > 0));
  return (
    <div className="grafico">
      <ul className="legenda">{usadas.map((s) => <li key={s.id}><i className={s.id === 'sem' ? 'sem' : ''} style={s.cor ? { background: s.cor } : undefined} />{s.nome}</li>)}</ul>
      <div className="plot">
        <div className="eixo" aria-hidden="true">{[4, 3, 2, 1, 0].map((k) => <span key={k}>{num((passo * k) / 1000, passo < 1000 ? 1 : 0)} mil</span>)}</div>
        <div className="colunas">
          <div className="linhas" aria-hidden="true">{[0, 1, 2, 3, 4].map((k) => <i key={k} />)}</div>
          {p.meses.map((m, i) => {
            const total = m.totalTravado + m.semTrava;
            const pctTravado = m.producao ? Math.min(1, m.totalTravado / m.producao) : 1;
            return (
              <button
                key={m.mes} type="button" className={'coluna' + (p.escolhido === m.mes ? ' ativa' : '')} aria-pressed={p.escolhido === m.mes}
                aria-label={`${mesCurto(m.mes)}: ${num(m.producao, 0)} arrobas a vender, ${num(m.totalTravado, 0)} travadas, ${num(m.semTrava, 0)} sem trava`}
                onClick={() => p.aoEscolher(m.mes)} onPointerEnter={() => setSobre(m.mes)} onPointerLeave={() => setSobre(null)} onFocus={() => setSobre(m.mes)} onBlur={() => setSobre(null)}
              >
                <span className="area">
                  <span className="pilha" style={{ height: `${(total / teto) * 100}%`, animationDelay: `${i * 40}ms` }}>
                    <b>{num(pctTravado * 100, 0)}%</b>
                    {[...PARTES].reverse().map((s) => { const v = valorDe(m, s.id); return v > 0 ? <i key={s.id} className={s.id === 'sem' ? 'sem' : ''} style={{ flexGrow: v, background: s.cor || undefined }} /> : null; })}
                  </span>
                </span>
                <span className="mes">{mesCurto(m.mes).slice(0, 3)}<span>/</span><b>{m.mes.slice(2, 4)}</b></span>
                {sobre === m.mes && (
                  <span className={'dica-grafico' + (i > p.meses.length / 2 ? ' esquerda' : '')} role="tooltip">
                    <strong>{num(m.producao, 0)} @ a vender</strong>
                    {PARTES.map((s) => { const v = valorDe(m, s.id); return v > 0 ? <span key={s.id}><i className={s.id === 'sem' ? 'sem' : ''} style={s.cor ? { background: s.cor } : undefined} /><b>{num(v, 0)}</b> {s.nome}</span> : null; })}
                    {m.excedente > 0 && <em>{num(m.excedente, 0)} @ travadas a mais</em>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p className="nota">Em cima de cada coluna, quanto da produção do mês já está travado.</p>
    </div>
  );
}
