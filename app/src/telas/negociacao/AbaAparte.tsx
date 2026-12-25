import { useMemo, useState } from 'react';
import { APARTE_PADRAO, ARROBAS_POR_CONTRATO, estimarAparte } from '../../dominio/compra/aparte';
import { hojeISO } from '../../dominio/compra/datas';
import type { AnimalPesado, Negociacao, Oportunidade, ParametrosAparte } from '../../dominio/compra/tipos';
import { baixarCSV } from '../../integracoes/arquivo';
import { CampoNumero } from '../../ui/CampoNumero';
import { brl, dataBR, num, pct } from '../../ui/formato';

/** Como o gado seria apartado na fazenda, quando cada baia sai e o que isso significa na B3. */
export function AbaAparte(p: {
  op: Oportunidade;
  neg: Negociacao;
  animais: AnimalPesado[];
  /** data do desembarque, se já aconteceu */
  dataEntradaReal?: string;
  podeEditar: boolean;
  descRaca: (c: string) => string;
  aoMudar: (m: Partial<Negociacao>) => void;
}) {
  const { op, neg, animais, dataEntradaReal } = p;
  // compra finalizada: dá para simular o aparte na tela, sem gravar
  const [simulado, setSimulado] = useState<ParametrosAparte>();
  const param = (p.podeEditar ? undefined : simulado) ?? neg.aparte ?? APARTE_PADRAO;
  const mudarParam = (m: Partial<ParametrosAparte>) => {
    const novo = { ...param, ...m };
    if (p.podeEditar) p.aoMudar({ aparte: novo });
    else setSimulado(novo);
  };
  const e = useMemo(
    () => estimarAparte({
      op, animais, dataEntradaReal, dataEmbarque: neg.dataEmbarque ?? hojeISO(),
      parametros: param, precosB3: neg.precosB3,
    }),
    [op, animais, dataEntradaReal, neg.dataEmbarque, param, neg.precosB3],
  );
  const maximo = Math.max(e.minimoLotes, Math.min(e.cabecas, e.minimoLotes + 11));
  const quantidade = param.quantidadeLotes && Math.min(maximo, Math.max(e.minimoLotes, param.quantidadeLotes));
  const lotadas = e.lotes.filter((l) => l.cabecas > param.cabecasPorBaia);
  const total = (f: (m: (typeof e.meses)[number]) => number) => e.meses.reduce((s, m) => s + f(m), 0);
  const semPreco = e.meses.some((m) => !m.precoB3);

  function exportar() {
    baixarCSV(`aparte-${op.numero}.csv`, [
      ['Baia', 'Sexo', 'Raça', 'ID usual', 'Peso de chegada estimado (kg)', 'Abate previsto', 'Contrato B3'],
      ...e.lotes.flatMap((l) => l.ids.map((a) => [String(l.numero), l.sexo, p.descRaca(l.raca), a.idUsual, num(a.pesoChegadaKg, 1), dataBR(l.dataAbate), l.contrato.codigo])),
    ]);
  }

  return (
    <>
      <h3>Estimativa do aparte na fazenda e do mês de venda</h3>
      <p className="sub">
        Separa por sexo e raça e divide em lotes, do mais pesado ao mais leve, pelo peso de chegada (origem − {pct(e.quebra)} de quebra). Cada baia usa o cálculo da
        calculadora com o seu peso médio: a mais pesada sai antes, a mais leve fica mais dias.
        {' '}Entrada {dataEntradaReal ? 'real' : 'prevista'} em {dataBR(e.dataEntrada)}
        {!dataEntradaReal && (neg.dataEmbarque ? ' (embarque + 7 dias).' : ' (sem data de embarque: contando a partir de hoje + 7 dias).')}
      </p>
      <div className="grade-campos">
        <label>Quantidade de apartes
          <select value={quantidade ?? ''} onChange={(ev) => mudarParam({ quantidadeLotes: Number(ev.target.value) || undefined })}>
            <option value="">Automático</option>
            {Array.from({ length: maximo - e.minimoLotes + 1 }, (_, k) => e.minimoLotes + k).filter(Boolean).map((k) => (
              <option key={k} value={k}>{k} {k === 1 ? 'lote' : 'lotes'}</option>
            ))}
          </select>
        </label>
        <label>Animais por baia (máx.)
          <CampoNumero inteiro valor={param.cabecasPorBaia} aoMudar={(n) => n && n > 0 && mudarParam({ cabecasPorBaia: n })} />
        </label>
        {!quantidade && (
          <label>Diferença entre a média dos lotes (kg)
            <CampoNumero inteiro valor={param.diferencaKg} aoMudar={(n) => n && n > 0 && mudarParam({ diferencaKg: n })} />
          </label>
        )}
      </div>
      {!p.podeEditar && <p className="sub">Aqui é só simulação: o que você mudar nestes campos não fica gravado nesta compra.</p>}
      {quantidade && e.minimoLotes > 1 && <p className="sub">O mínimo é {e.minimoLotes} lotes, porque machos, fêmeas e raças diferentes não ficam juntos.</p>}
      {quantidade && lotadas.length > 0 && (
        <p className="info">Com {quantidade} {quantidade === 1 ? 'lote' : 'lotes'}, {lotadas.length === 1 ? 'uma baia passa' : lotadas.length + ' baias passam'} de {param.cabecasPorBaia} animais (baia {lotadas.map((l) => l.numero).join(', ')}).</p>
      )}
      {e.estimados > 0 && (
        <p className="info">{e.estimados} de {e.cabecas} animais ainda sem pesagem individual: entraram todos com o peso médio da linha, então a separação entre leves e pesados só fica real depois do mapa de pesagem.</p>
      )}
      {e.semPeso > 0 && <p className="info">{e.semPeso} animais sem peso informado ficaram fora da estimativa.</p>}

      {!e.lotes.length ? <p className="sub">Informe quantidade e peso médio nas linhas da oportunidade para ver o aparte.</p> : (
        <>
          <h3>Venda por mês e trava na B3</h3>
          <p className="sub">
            Digite o preço da B3 do contrato de cada mês para ver o resultado. Equilíbrio é o preço da B3 que paga compra, SENAR, comissão, frete e
            custo de produção. 1 contrato BGI = {ARROBAS_POR_CONTRATO} @.
          </p>
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr>
                  <th>Contrato</th><th>Prontos entre</th><th className="n">Cab.</th><th className="n">@ de abate</th><th className="n">Contratos</th>
                  <th className="n">Preço B3 R$/@</th><th className="n">Equilíbrio</th><th className="n">Equil. c/ juros</th><th className="n">Lucro s/ juros</th><th className="n">Margem s/ juros</th><th className="n">Lucro c/ juros</th>
                </tr>
              </thead>
              <tbody>
                {e.meses.map((m) => (
                  <tr key={m.contrato.mes}>
                    <td><strong>{m.contrato.codigo}</strong><small>{m.contrato.rotulo}</small></td>
                    <td>{dataBR(m.primeira)}{m.ultima !== m.primeira && <> a {dataBR(m.ultima)}</>}<small>baia{m.lotes.length > 1 ? 's' : ''} {m.lotes.join(', ')}</small></td>
                    <td className="n">{m.cabecas}</td>
                    <td className="n calc">{num(m.arrobasAbate)}</td>
                    <td className="n calc">{num(m.contratos, 1)}</td>
                    <td className="n">
                      <CampoNumero rotulo={`Preço B3 ${m.contrato.rotulo}`} valor={m.precoB3 || undefined} somenteLeitura={!p.podeEditar}
                        aoMudar={(n) => { const pr = { ...neg.precosB3 }; if (n) pr[m.contrato.mes] = n; else delete pr[m.contrato.mes]; p.aoMudar({ precosB3: pr }); }} />
                      {neg.precosB3?.[m.contrato.mes] == null && <small>da oportunidade</small>}
                    </td>
                    <td className="n calc">{brl(m.equilibrio)}</td>
                    <td className="n calc">{brl(m.equilibrioComJuros)}</td>
                    <td className={'n calc ' + (m.lucro < 0 ? 'negativo' : 'positivo')}>{brl(m.lucro)}</td>
                    <td className="n calc">{pct(m.margem)}</td>
                    <td className={'n calc ' + (m.lucro - m.juros < 0 ? 'negativo' : 'positivo')}>{brl(m.lucro - m.juros)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="subtotal">
                  <td colSpan={2}>Total</td><td className="n">{total((m) => m.cabecas)}</td><td className="n calc">{num(total((m) => m.arrobasAbate))}</td>
                  <td className="n calc">{num(total((m) => m.contratos), 1)}</td><td colSpan={3}></td>
                  <td className="n calc">{brl(total((m) => m.lucro))}</td>
                  <td className="n calc">{pct(total((m) => m.receitaLiquida) ? total((m) => m.lucro) / total((m) => m.receitaLiquida) : null)}</td>
                  <td className="n calc">{brl(total((m) => m.lucro - m.juros))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {semPreco && <p className="info">Há mês sem preço da B3: o lucro dele aparece negativo até o preço ser informado.</p>}

          <h3>Baias ({e.lotes.length})</h3>
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr>
                  <th>Baia</th><th>Sexo</th><th>Raça</th><th className="n">Cab.</th><th className="n">Lotação</th><th className="n">Peso chegada (mín. – máx.)</th>
                  <th className="n">Média</th><th className="n">Desvio</th><th className="n">Dias</th><th>Abate previsto</th><th>Contrato</th><th className="n">Peso abate</th><th className="n">@/cab</th>
                </tr>
              </thead>
              <tbody>
                {e.lotes.map((l) => (
                  <tr key={l.numero}>
                    <td>{l.numero}</td><td>{l.sexo}</td><td>{p.descRaca(l.raca)}</td><td className="n">{l.cabecas}</td>
                    <td className="n">{pct(l.cabecas / param.cabecasPorBaia, 0)}</td>
                    <td className="n">{num(l.pesoMin, 0)} – {num(l.pesoMax, 0)} kg</td>
                    <td className="n">{num(l.pesoMedio, 1)}</td><td className="n">{num(l.desvio, 1)}</td>
                    <td className="n">{l.resultado.dias}</td><td>{dataBR(l.dataAbate)}</td><td>{l.contrato.codigo}</td>
                    <td className="n">{num(l.resultado.pesoAbate, 0)} kg</td><td className="n">{num(l.resultado.arrobaAbate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {e.lotes.some((l) => l.ids.length) && (
            <div className="acoes-rodape"><button type="button" className="btn-sec" onClick={exportar}>Exportar animais por baia</button></div>
          )}
          <p className="sub" style={{ marginTop: 10 }}>
            Estimativa: não desconta mortes nem muda se o animal trocar de baia. O lote de recepção continua sendo escolhido no desembarque.
          </p>
        </>
      )}
    </>
  );
}
