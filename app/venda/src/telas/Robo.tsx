import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import type { CampoSisbov } from '../../../src/integracoes/multbovinos-lotes';
import { num } from '../../../src/ui/formato';
import { bancoRobo, conferirArquivo, desligarArquivo, ligarArquivo, permitirArquivo, podeLigarArquivo, roboParado } from '../robo';
import { Erros } from '../ui';

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
const useLigacao = () => useLiveQuery(() => bancoRobo.ligacao.get('multbovinos').then((x) => x ?? null), []);

/** Só aparece quando a atualização automática precisa da pessoa. */
export function AvisoRobo() {
  const u = useUsuario();
  const l = useLigacao();
  if (!l) return null;
  if (l.semPermissao) return <div className="aviso-robo" role="status"><span>O navegador pediu sua permissão para ler o relatório do Multbovinos.</span><button type="button" className="btn-sec" onClick={() => void permitirArquivo(u)}>Permitir</button></div>;
  if (l.problema || roboParado(l)) return <div className="aviso-robo" role="status"><span>Os lotes do Multbovinos não estão atualizando. {l.problema ?? `O último relatório é de ${quando(l.visto!)}.`}</span><Link className="btn-sec" to="/importar">Ver</Link></div>;
  return null;
}

export function PainelRobo({ sisbov }: { sisbov: CampoSisbov }) {
  const u = useUsuario();
  const l = useLigacao();
  const [erros, setErros] = useState<string[]>([]);
  const [lendo, setLendo] = useState(false);
  const fazer = (f: () => Promise<unknown>) => async () => { setErros([]); setLendo(true); try { await f(); } catch (x) { setErros(errosDe(x)); } setLendo(false); };
  if (l === undefined) return null;
  return <div className="robo">
    <h3>Atualização automática</h3>
    {l ? <>
      <p className="sub">Ligada ao arquivo {l.arquivo.name}. O site confere ao abrir e a cada 5 minutos, e atualiza os lotes quando o robô gera um relatório novo.</p>
      {l.lido && <p className="ok" role="status">Relatório de {quando(l.lido)}: {num(l.lotes, 0)} lotes e {num(l.animais, 0)} animais. {num(l.atualizados, 0)} lotes atualizados{l.novos ? ` e ${num(l.novos, 0)} ainda sem planejamento` : ''}.</p>}
      {l.semPermissao && <p className="info">O navegador precisa da sua permissão. Escolha permitir em todas as visitas, se aparecer essa opção.</p>}
      {l.problema && <Erros e={[l.problema]} />}
      {!l.problema && roboParado(l) && <Erros e={['O robô não gera um relatório novo há mais de 2 dias. Veja o arquivo registro.txt na pasta dele.']} />}
      <Erros e={erros} />
      <div className="botoes">
        {l.semPermissao ? <button type="button" className="btn" onClick={fazer(() => permitirArquivo(u))}>Permitir</button>
          : l.podeForcar ? <button type="button" className="btn-sec" disabled={lendo} onClick={fazer(() => conferirArquivo(u, 'aceitar'))}>Usar este relatório mesmo assim</button>
          : <button type="button" className="btn-sec" disabled={lendo} onClick={fazer(() => conferirArquivo(u, 'reler'))}>{lendo ? 'Lendo…' : 'Atualizar agora'}</button>}
        <button type="button" className="link" onClick={fazer(desligarArquivo)}>Desligar</button>
      </div>
    </> : podeLigarArquivo() ? <>
      <p className="sub">Se o robô já gera o relatório neste computador, ligue o arquivo lotes_multbovinos.xlsx uma vez. Depois os lotes se atualizam sozinhos.</p>
      <Erros e={erros} />
      <button type="button" className="btn-sec" disabled={lendo} onClick={fazer(() => ligarArquivo(u, sisbov))}>Ligar arquivo do robô</button>
    </> : <p className="sub">Para ligar o arquivo do robô, abra este site no Chrome ou no Edge do computador onde o robô roda.</p>}
  </div>;
}
