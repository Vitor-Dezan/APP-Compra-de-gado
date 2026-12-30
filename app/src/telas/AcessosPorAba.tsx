import { ehGestor, nivel, NIVEL_DO_CARGO, NOME_NIVEL, PROCESSOS, type Acessos, type Nivel } from '../dominio/acessos';
import type { Usuario } from '../dominio/compra/tipos';

/** O que a pessoa vê e mexe em cada aba. Parte do cargo; aqui se ajusta só para ela. */
export default function AcessosPorAba({ u, aoMudar }: { u: Usuario; aoMudar: (a: Acessos) => void }) {
  if (ehGestor(u)) return <><h4>O que pode mexer em cada aba</h4><p className="sub">O Gestor vê e mexe em tudo, aprova preço acima do máximo, corrige o que está congelado e cria usuários.</p></>;
  const acessos = (u.acessos ?? {}) as Acessos;
  const padrao = { perfis: u.perfis };
  const mudar = (id: (typeof PROCESSOS)[number]['id'], n: Nivel) => {
    const { [id]: _, ...resto } = acessos;
    const doCargo = Math.max(0, ...u.perfis.map((c) => NIVEL_DO_CARGO[c][id]));
    aoMudar(n === doCargo ? resto : { ...resto, [id]: n });
  };
  return (
    <>
      <h4>O que pode mexer em cada aba</h4>
      <p className="sub">Já vem preenchido pelo cargo. Mude só o que for diferente para esta pessoa.</p>
      {(['Compra', 'Venda'] as const).map((app) => (
        <div className="tabela-rolagem" key={app}>
          <table className="tabela-acessos">
            <thead><tr><th>{app} de Gado</th>{NOME_NIVEL.map((n) => <th key={n}>{n}</th>)}</tr></thead>
            <tbody>{PROCESSOS.filter((p) => p.app === app).map((p) => {
              const atual = nivel(u, p.id);
              return <tr key={p.id}>
                <td><b>{p.nome}</b>{atual !== nivel(padrao, p.id) && <span className="chip"> ajustado</span>}<small>{p.faz}</small></td>
                {([0, 1, 2] as const).map((n) => <td key={n}>{p.niveis.includes(n) ? <input type="radio" name={'acesso-' + p.id} aria-label={`${p.nome}: ${NOME_NIVEL[n]}`} checked={atual === n} onChange={() => mudar(p.id, n)} /> : <span className="apagado">—</span>}</td>)}
              </tr>;
            })}</tbody>
          </table>
        </div>
      ))}
      <p className="sub">Quem vê o caixa também vê as travas e os lotes, e quem vê as travas também vê os lotes, porque uma tela usa os dados da outra.</p>
      {Object.keys(acessos).length > 0 && <button type="button" className="btn-sec" onClick={() => aoMudar({})}>Voltar ao padrão do cargo</button>}
    </>
  );
}
