import { nomeFrigorifico } from '../../../src/dominio/venda/frigorificos';
import { useState } from 'react';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { novoId } from '../../../src/dados/oportunidades';
import { useUsuario } from '../../../src/dados/sessao';
import { excluirVenda, salvarVenda } from '../../../src/dados/venda';
import { FAZENDAS_VENDA } from '../../../src/dominio/venda/plataforma';
import { DIAS_SEMANA, diasDeEmbarque, ID_DIAS, textoDias, type AvisoEmbarque } from '../../../src/dominio/venda/dia-embarque';
import { dataBR } from '../../../src/ui/formato';
import { nomeFazenda, type DadosVenda } from '../dados';
import { Erros, Escolha, Texto } from '../ui';

/** Dias da semana em que se embarca e avisos por data, frigorífico ou fazenda. */
export function AvisosEmbarque({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const [novo, setNovo] = useState<Partial<AvisoEmbarque>>({});
  const [erros, setErros] = useState<string[]>([]);
  const dias = diasDeEmbarque(d.avisosEmbarque);
  const lista = d.avisosEmbarque.filter((a) => a.id !== ID_DIAS).sort((a, b) => (a.de ?? '').localeCompare(b.de ?? ''));
  const frigorificos = [...new Set([...d.frigorificos.map(nomeFrigorifico), ...d.lotes.flatMap((l) => l.frigorifico ?? [])])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const m = (x: Partial<AvisoEmbarque>) => setNovo({ ...novo, ...x });
  const gravar = async (f: () => Promise<void>) => { try { await f(); setErros([]); } catch (e) { setErros(errosDe(e)); } };
  const mudarDia = (k: number) => void gravar(async () => {
    const x = dias.includes(k) ? dias.filter((y) => y !== k) : [...dias, k].sort();
    if (!x.length) { setErros(['Deixe pelo menos um dia de embarque.']); throw new Error('Deixe pelo menos um dia de embarque.'); }
    await salvarVenda(banco, u, 'avisosEmbarque', { ...d.avisosEmbarque.find((a) => a.id === ID_DIAS), id: ID_DIAS, dias: x });
  });
  const incluir = () => {
    const e = [!novo.texto?.trim() && 'Escreva o aviso.', !novo.de && 'Informe a data.', novo.de && novo.ate && novo.ate < novo.de && 'A data final é antes da inicial.'].filter((x): x is string => !!x);
    if (e.length) { setErros(e); return; }
    void gravar(async () => { await salvarVenda(banco, u, 'avisosEmbarque', { ...novo, texto: novo.texto!.trim(), id: novoId() }); setNovo({}); });
  };
  return (
    <section className="painel" data-campo="avisos-embarque">
      <h2>Avisos de embarque</h2>
      <p className="sub">Embarques de {textoDias(dias)}. Data fora destes dias, ou com aviso cadastrado, aparece marcada nos lotes.</p>
      <div className="dias-semana" role="group" aria-label="Dias de embarque">{[1, 2, 3, 4, 5, 6, 0].map((k) => <label key={k} className="check"><input type="checkbox" checked={dias.includes(k)} onChange={() => mudarDia(k)} />{DIAS_SEMANA[k]}</label>)}</div>
      {!!lista.length && <ul className="lista-avisos">{lista.map((a) => <li key={a.id}>
        <span><b>{a.texto}</b><small>{[a.ate && a.ate !== a.de ? `${dataBR(a.de)} a ${dataBR(a.ate)}` : dataBR(a.de), a.frigorifico, a.fazenda && nomeFazenda(a.fazenda)].filter(Boolean).join(' · ')}</small></span>
        <button type="button" className="link" onClick={() => void gravar(() => excluirVenda(banco, u, 'avisosEmbarque', a.id))}>Excluir</button>
      </li>)}</ul>}
      <h3>Novo aviso</h3>
      <div className="grade-campos">
        <Texto r="Aviso" v={novo.texto} m={(v) => m({ texto: v })} dica="Ex.: feriado, frigorífico parado, estrada interditada." />
        <Texto r="Data" tipo="date" v={novo.de} m={(v) => m({ de: v })} />
        <Texto r="Até (opcional)" tipo="date" v={novo.ate} m={(v) => m({ ate: v })} />
        <Escolha r="Frigorífico" v={novo.frigorifico} vazio="Todos" m={(v) => m({ frigorifico: v || undefined })} op={frigorificos.map((x) => ({ id: x, nome: x }))} />
        <Escolha r="Fazenda" v={novo.fazenda} vazio="Todas" m={(v) => m({ fazenda: v || undefined })} op={FAZENDAS_VENDA.map((x) => ({ id: x, nome: nomeFazenda(x) }))} />
      </div>
      <Erros e={erros} />
      <button type="button" className="btn-sec" onClick={incluir}>Incluir aviso</button>
    </section>
  );
}
