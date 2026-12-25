import { novoId } from '../../dados/oportunidades';
import { cabecasDaCarreta, saldoCarretas, sugerirCarretas } from '../../dominio/compra/carretas';
import type { Carreta, Oportunidade } from '../../dominio/compra/tipos';
import { CampoNumero } from '../../ui/CampoNumero';
import { num } from '../../ui/formato';

/** Quantos animais de cada categoria vão em cada carreta. Placa e motorista são opcionais. */
export function AbaCarretas(p: {
  op: Oportunidade;
  carretas: Carreta[];
  cabPorCarreta: number;
  podeEditar: boolean;
  descCat: (c: string) => string;
  aoMudar: (c: Carreta[]) => void;
}) {
  const { carretas, podeEditar } = p;
  const saldo = saldoCarretas(p.op.itens, carretas);
  const categorias = [...new Set(p.op.itens.map((i) => i.categoriaGTA))];
  const total = carretas.reduce((s, c) => s + cabecasDaCarreta(c), 0);
  const falta = saldo.reduce((s, x) => s + x.falta, 0);

  const mudar = (id: string, m: Partial<Carreta>) => p.aoMudar(carretas.map((c) => (c.id === id ? { ...c, ...m } : c)));
  const proximaCategoria = (c?: Carreta) =>
    categorias.find((x) => !c?.linhas.some((l) => l.categoriaGTA === x) && (saldo.find((s) => s.categoriaGTA === x)?.falta ?? 0) > 0) ??
    categorias.find((x) => !c?.linhas.some((l) => l.categoriaGTA === x));
  function novaCarreta() {
    const cat = proximaCategoria();
    p.aoMudar([...carretas, {
      id: novoId(),
      numero: carretas.reduce((m, c) => Math.max(m, c.numero), 0) + 1,
      linhas: cat ? [{ categoriaGTA: cat, quantidade: 0 }] : [],
    }]);
  }

  return (
    <>
      <h3>Animais por carreta</h3>
      <p className="sub">
        Uma linha por categoria em cada carreta. Placa e motorista são opcionais.
        {p.cabPorCarreta > 0 && <> Pelo peso médio, a calculadora estima {num(p.cabPorCarreta, 0)} cab. por carreta.</>}
      </p>
      <div className="tabela-rolagem">
        <table>
          <thead><tr><th>Categoria</th><th className="n">Negociado</th><th className="n">Nas carretas</th><th className="n">Falta</th></tr></thead>
          <tbody>
            {saldo.map((s) => (
              <tr key={s.categoriaGTA}>
                <td>{p.descCat(s.categoriaGTA)}</td><td className="n">{s.negociado}</td><td className="n">{s.distribuido}</td>
                <td className={'n ' + (s.falta < 0 ? 'negativo' : s.falta === 0 ? 'positivo' : '')}>{s.falta < 0 ? `passou ${-s.falta}` : s.falta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grade-cartoes">
        {carretas.map((c) => (
          <div className="cartao" key={c.id}>
            <div className="cabeca">
              <strong>Carreta {c.numero} · {cabecasDaCarreta(c)} cab.</strong>
              {podeEditar && <button type="button" className="btn-icone" aria-label={`Remover carreta ${c.numero}`} onClick={() => p.aoMudar(carretas.filter((x) => x.id !== c.id))}>×</button>}
            </div>
            <fieldset disabled={!podeEditar}>
              {c.linhas.map((l, k) => (
                <div className="linha-cat" key={k}>
                  <select aria-label="Categoria do animal" value={l.categoriaGTA} onChange={(e) => mudar(c.id, { linhas: c.linhas.map((x, j) => (j === k ? { ...x, categoriaGTA: e.target.value } : x)) })}>
                    {categorias.map((x) => <option key={x} value={x}>{p.descCat(x)}</option>)}
                  </select>
                  <CampoNumero inteiro rotulo="Quantidade de animais" valor={l.quantidade || undefined} placeholder="0" aoMudar={(n) => mudar(c.id, { linhas: c.linhas.map((x, j) => (j === k ? { ...x, quantidade: n ?? 0 } : x)) })} />
                  {podeEditar && <button type="button" className="btn-icone" aria-label="Remover categoria" onClick={() => mudar(c.id, { linhas: c.linhas.filter((_, j) => j !== k) })}>×</button>}
                </div>
              ))}
              {podeEditar && proximaCategoria(c) && (
                <button type="button" className="link" onClick={() => mudar(c.id, { linhas: [...c.linhas, { categoriaGTA: proximaCategoria(c)!, quantidade: 0 }] })}>+ Categoria</button>
              )}
              <div className="par" style={{ marginTop: 10 }}>
                <label>Placa (opcional)<input value={c.placa ?? ''} onChange={(e) => mudar(c.id, { placa: e.target.value.toUpperCase() || undefined })} /></label>
                <label>Motorista (opcional)<input value={c.motorista ?? ''} onChange={(e) => mudar(c.id, { motorista: e.target.value || undefined })} /></label>
              </div>
            </fieldset>
          </div>
        ))}
      </div>
      {!carretas.length && <p className="sub">Nenhuma carreta lançada.</p>}
      {podeEditar && (
        <div className="botoes">
          <button type="button" className="btn-sec" onClick={novaCarreta}>+ Carreta</button>
          {!carretas.length && (
            <button type="button" className="btn-sec" onClick={() => p.aoMudar(sugerirCarretas(p.op.itens, p.cabPorCarreta || 75, novoId))}>
              {p.op.itens.every((i) => i.carga != null) ? 'Montar pelas cargas da pesagem' : 'Montar automaticamente'}
            </button>
          )}
        </div>
      )}
      {carretas.length > 0 && (
        <p className="sub">{carretas.length} carreta{carretas.length > 1 ? 's' : ''} · {total} animais{falta > 0 ? ` · faltam ${falta}` : ''}</p>
      )}
    </>
  );
}
