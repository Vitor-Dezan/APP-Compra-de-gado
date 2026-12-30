import { useEffect, useRef, useState } from 'react';
import { hojeISO } from '../../src/dominio/compra/datas';
import { feriadoDe } from '../../src/dominio/calendario';
import { dataBR } from '../../src/ui/formato';

const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const outroMes = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

/** Calendário que já abre no mês da data escolhida ou, sem ela, no da prevista. Digitar a data também vale. */
export function CampoData(p: { r: string; v?: string; m: (v: string | undefined) => void; perto?: string; aviso?: (data: string) => string | undefined; travado?: boolean; titulo?: string; dica?: string }) {
  const inicio = () => (p.v || p.perto || hojeISO()).slice(0, 7);
  const [mes, setMes] = useState<string>();
  const caixa = useRef<HTMLDivElement>(null);
  const aberto = mes != null;
  useEffect(() => {
    if (!aberto) return;
    caixa.current?.querySelector('.calendario')?.scrollIntoView({ block: 'nearest' });
    const fora = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) setMes(undefined); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMes(undefined); caixa.current?.querySelector('input')?.focus(); } };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  const escolher = (d?: string) => { p.m(d); setMes(undefined); };
  const vazios = mes ? new Date(mes + '-01T12:00:00Z').getUTCDay() : 0;
  const total = mes ? new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0)).getUTCDate() : 0;
  // no celular o teclado de data abriria por cima do calendário
  const toque = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return (
    <div className="campo-data" ref={caixa}>
      <label title={p.titulo}>{p.r}
        <input type="date" value={p.v ?? ''} disabled={p.travado} readOnly={toque} aria-haspopup="dialog" aria-expanded={aberto}
          onClick={(e) => { e.preventDefault(); if (!p.travado) setMes(inicio()); }}
          onKeyDown={(e) => { if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); setMes(inicio()); } else if (e.key === 'Tab') setMes(undefined); }}
          onChange={(e) => { p.m(e.target.value || undefined); if (aberto && e.target.value > '2000') setMes(e.target.value.slice(0, 7)); }} />
        {p.dica && <small>{p.dica}</small>}
      </label>
      {mes && <div className="calendario" role="dialog" aria-label={`Calendário: ${p.r}`}>
        <div className="mes-calendario">
          <button type="button" aria-label="Mês anterior" onClick={() => setMes(outroMes(mes, -1))}>‹</button>
          <b>{MES[Number(mes.slice(5)) - 1]} de {mes.slice(0, 4)}</b>
          <button type="button" aria-label="Próximo mês" onClick={() => setMes(outroMes(mes, 1))}>›</button>
        </div>
        <div className="dias-calendario">
          {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x, k) => <span key={k} aria-hidden="true">{x}</span>)}
          {Array.from({ length: total }, (_, k) => {
            const d = `${mes}-${String(k + 1).padStart(2, '0')}`;
            const a = p.aviso ? p.aviso(d) : feriadoDe(d)?.nome;
            return <button type="button" key={d} style={k ? undefined : { gridColumnStart: vazios + 1 }} title={a} aria-label={`${dataBR(d)}${d === p.perto ? ', data prevista' : ''}${a ? `. ${a}` : ''}`} aria-pressed={d === p.v}
              className={(d === p.v ? 'escolhido ' : '') + (d === p.perto ? 'previsto ' : '') + (a ? 'com-aviso ' : '') + (d === hojeISO() ? 'hoje' : '')} onClick={() => escolher(d)}>{k + 1}</button>;
          })}
        </div>
        <div className="pe-calendario">
          {p.perto && <button type="button" className="link" onClick={() => escolher(p.perto)}>Usar a prevista, {dataBR(p.perto)}</button>}
          {p.v && <button type="button" className="link" onClick={() => escolher(undefined)}>Limpar</button>}
        </div>
      </div>}
    </div>
  );
}
