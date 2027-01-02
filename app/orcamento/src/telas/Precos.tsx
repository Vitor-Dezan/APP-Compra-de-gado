import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { mercadoUsado, type Mercado, type Precos as Tabela } from '../../../src/dominio/orcamento/mercado';
import { lerPrecos } from '../../../src/dominio/orcamento/planilha-plano';
import { contaDoAno, contaPorCabeca, curvaB3, precoCompra, precoVenda } from '../../../src/dominio/orcamento/precos';
import { CATEGORIAS } from '../../../src/dominio/orcamento/rebanho';
import { BASE_PADRAO, cabecasPadrao } from '../../../src/dominio/precificacao/motor';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { CampoNumero } from '../../../src/ui/CampoNumero';
import { brl, dataBR, num, pct } from '../../../src/ui/formato';
import { Erros, Escolha, Numeros, Titulo } from '../../../venda/src/ui';
import { MESES, NOME, trocar, useOrcamento } from '../estado';

const nomeDe = (m: Mercado) => `${NOME[m.fazenda]}, ${CATEGORIAS.find((c) => c.id === m.categoria)!.nome.toLowerCase()}`;
const rs = (v: number | undefined) => (v ? num(v, 0) : '—');
const sinal = (v: number, casas = 0) => (v > 0 ? '+' : '') + num(v, casas);

/** Boi gordo de SP, base, ágio e frete; daí saem a compra, a venda e quanto dá para pagar. */
export default function Precos() {
  const { o, edita, mudar } = useOrcamento();
  const fechamentos = useLiveQuery(() => banco.fechamentosB3.toArray(), []);
  const [erros, setErros] = useState<string[]>([]);
  const [aberto, setAberto] = useState('');
  const p = o.precos;
  const muda = (x: Partial<Tabela>) => mudar({ precos: { ...p, ...x } });
  const mudaM = (id: string, x: Partial<Mercado>) => muda({ mercados: trocar(p.mercados, id, x) });
  const b3 = curvaB3(fechamentos ?? [], o.ano);
  const temB3 = b3.some(Boolean);
  const emprestado = b3.flatMap((x, i) => (x && x.origem !== 'ano' ? [MESES[i]] : []));
  const ultima = b3.reduce((d, x) => (x?.data && x.data > d ? x.data : d), '');
  const usados = p.mercados.filter((m) => mercadoUsado(o, m));
  const m = usados.find((x) => x.id === aberto) ?? usados[0];
  const media = (v: number[]) => { const t = v.filter((x) => x > 0); return t.length ? t.reduce((s, x) => s + x, 0) / t.length : 0; };
  const daPlanilha = async (f: File) => {
    setErros([]);
    try { const x = lerPrecos(await lerExcel(f)); if (!x) { setErros(['Não achei a linha "Valor venda @ de SP" nesta planilha.']); return; } mudar({ precos: x }); } catch (e) { setErros(errosDe(e)); }
  };
  return (
    <>
      <Titulo titulo="Preços" sub="Boi gordo, base, ágio e frete, e quanto dá para pagar por animal" />
      <section className="painel">
        <h2>Boi gordo em São Paulo (R$/@)</h2>
        <p className="sub">{temB3 ? `B3 até ${dataBR(ultima)}.` : 'Ainda não há fechamento da B3 guardado.'}{emprestado.length > 0 && ` Em ${emprestado.join(', ')} a B3 deste ano ainda não tem preço: vale o mesmo mês do ano passado ou, sem ele, a média.`}</p>
        {edita && <div className="botoes">{temB3 && <button type="button" className="btn-sec" onClick={() => (!p.sp.some((v) => v > 0) || confirm('Trocar os preços orçados pelos da B3?')) && muda({ sp: b3.map((x) => Math.round(x!.preco * 100) / 100) })}>Usar os preços da B3</button>}
          <label className="arquivo btn-sec">Trazer preços da planilha<input type="file" accept=".xlsx" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void daPlanilha(f); }} /></label></div>}
        <Erros e={erros} />
        <fieldset disabled={!edita} className="so-ver"><div className="tabela-rolagem"><table className="tabela-orcamento editar">
          <thead><tr><th>R$/@</th>{MESES.map((x) => <th key={x} className="n">{x}</th>)}<th className="n">Média</th></tr></thead>
          <tbody><tr><th>Orçado</th>{p.sp.map((v, i) => <td key={i}><CampoNumero rotulo={`Boi gordo orçado em ${MESES[i]}`} casas={0} valor={v || undefined} aoMudar={(x) => muda({ sp: p.sp.map((y, j) => (j === i ? x ?? 0 : y)) })} /></td>)}<td className="n">{rs(media(p.sp))}</td></tr>
            {temB3 && <><tr><th>B3</th>{b3.map((x, i) => <td key={i} className={'n' + (x?.origem !== 'ano' ? ' apagado' : '')}>{x ? num(x.preco, 0) : '—'}</td>)}<td className="n">{rs(media(b3.map((x) => x?.preco ?? 0)))}</td></tr>
              <tr><th>B3 menos orçado</th>{b3.map((x, i) => <td key={i} className="n">{x && p.sp[i] ? sinal(x.preco - p.sp[i]) : '—'}</td>)}<td className="n" /></tr></>}</tbody>
        </table></div></fieldset>
      </section>

      <section className="painel">
        <h2>Base, ágio e frete</h2>
        <p className="sub">A base é a diferença do estado para São Paulo; se o estado vale menos, use sinal de menos. O ágio da compra é sobre o boi gordo do estado.</p>
        <fieldset disabled={!edita} className="so-ver"><div className="tabela-rolagem"><table className="tabela-editar mercados">
          <thead><tr><th>Fazenda e categoria</th><th>Base (R$/@)</th><th>Bônus na venda (%)</th><th>Ágio na compra (%)</th><th>Quebra (%)</th><th>Distância (km)</th><th>Frete (R$/km)</th><th>Cab. por carreta</th><th>Comissão (R$/@)</th></tr></thead>
          <tbody>{usados.map((x) => { const d = o.desempenhos.find((y) => y.fazenda === x.fazenda && y.categoria === x.categoria), F = BASE_PADRAO.fazendas[x.fazenda], r = nomeDe(x); return <tr key={x.id}><td>{NOME[x.fazenda]}<small>{CATEGORIAS.find((c) => c.id === x.categoria)!.nome}</small></td>
            <td><CampoNumero rotulo={`${r}: base`} valor={x.base} aoMudar={(v) => mudaM(x.id, { base: v ?? 0 })} /></td>
            <td><CampoNumero rotulo={`${r}: bônus na venda`} escala={100} casas={1} valor={x.bonus} aoMudar={(v) => mudaM(x.id, { bonus: v ?? 0 })} /></td>
            <td><CampoNumero rotulo={`${r}: ágio na compra`} escala={100} casas={1} valor={x.agio} aoMudar={(v) => mudaM(x.id, { agio: v ?? 0 })} /></td>
            <td><CampoNumero rotulo={`${r}: quebra da viagem`} escala={100} casas={1} valor={x.quebra} aoMudar={(v) => mudaM(x.id, { quebra: Math.min(0.5, Math.max(0, v ?? 0)) })} /></td>
            <td><CampoNumero rotulo={`${r}: distância média`} casas={0} valor={x.km} aoMudar={(v) => mudaM(x.id, { km: v })} /></td>
            <td><CampoNumero rotulo={`${r}: frete por km`} valor={x.rsKm} placeholder={F ? num(F.frete, 2) : ''} aoMudar={(v) => mudaM(x.id, { rsKm: v })} /></td>
            <td><CampoNumero rotulo={`${r}: cabeças por carreta`} inteiro valor={x.cabCarreta} placeholder={d ? num(cabecasPadrao(BASE_PADRAO, d.pesoInicial / 30 / (1 - x.quebra)), 0) : ''} aoMudar={(v) => mudaM(x.id, { cabCarreta: v })} /></td>
            <td><CampoNumero rotulo={`${r}: comissão`} valor={x.comissao} aoMudar={(v) => mudaM(x.id, { comissao: v })} /></td></tr>; })}</tbody>
        </table></div></fieldset>
        <p className="nota">Em branco, o frete por km e as cabeças por carreta são os da calculadora, que aparecem em cinza.</p>
      </section>

      <section className="painel">
        <h2>Quanto dá para pagar (R$/@)</h2>
        <p className="sub">O máximo que ainda deixa a meta de margem da calculadora, com as dietas e o desempenho deste orçamento e a venda no mês do abate. Se o abate cair no ano que vem, vale o preço do mesmo mês deste ano.</p>
        <div className="tabela-rolagem"><table className="tabela-orcamento sem-total">
          <thead><tr><th>R$/@</th>{MESES.map((x) => <th key={x} className="n">{x}</th>)}</tr></thead>
          {usados.map((x) => { const c = MESES.map((_, i) => contaPorCabeca(o, BASE_PADRAO, x, i)); return <tbody key={x.id}>
            <tr className="grupo"><th colSpan={13}>{nomeDe(x)}</th></tr>
            <tr><th>Venda no mês</th>{MESES.map((_, i) => <td key={i} className="n">{rs(precoVenda(p, x, i))}</td>)}</tr>
            <tr><th>Compra orçada</th>{MESES.map((_, i) => <td key={i} className="n">{rs(precoCompra(p, x, i))}</td>)}</tr>
            <tr className="previsao"><th>Máximo a pagar</th>{c.map((y, i) => <td key={i} className="n">{rs(y?.maximo)}</td>)}</tr>
            <tr><th>Folga</th>{c.map((y, i) => <td key={i} className={'n' + (y && y.maximo < y.compraArroba ? ' negativo' : '')}>{y ? sinal(y.maximo - y.compraArroba) : '—'}</td>)}</tr></tbody>; })}
        </table></div>
        <p className="nota">Folga em vermelho: o preço orçado de compra passa do máximo e a margem fica abaixo da meta.</p>
      </section>

      {m && (() => { const c = contaDoAno(o, BASE_PADRAO, m); return <section className="painel">
        <h2>Conta por cabeça</h2>
        <div className="linha-pedido"><Escolha r="Fazenda e categoria" v={m.id} m={setAberto} op={usados.map((x) => ({ id: x.id, nome: nomeDe(x) }))} />
          <Escolha r="Meta de margem (categoria da calculadora)" v={m.regra} travado={!edita} m={(v) => mudaM(m.id, { regra: v })} op={Object.keys(BASE_PADRAO.regras).filter((r) => BASE_PADRAO.desempenho[`${m.fazenda}|${r}`]).map((r) => ({ id: r, nome: r }))} /></div>
        {!c ? <p className="sub">Faltam o preço do boi gordo ou o desempenho desta categoria.</p> : <>
          <Numeros itens={[['Resultado por cabeça', brl(c.resultado)], ['Margem', pct(c.margem, 1), `meta ${pct(c.meta, 1)}`], ['Máximo a pagar', `${brl(c.maximo)}/@`, `orçado ${brl(c.compraArroba)}/@`], ['Pela calculadora', c.maximoCalculadora == null ? '—' : `${brl(c.maximoCalculadora)}/@`, 'com o desempenho histórico']]} />
          <div className="tabela-rolagem"><table><thead><tr><th>Por cabeça, na média do ano</th><th>Como se forma</th><th className="n">R$</th></tr></thead><tbody>
            {([['Venda', `${num(c.arrobaVenda, 2)} @ × ${brl(c.vendaArroba)}`, c.receita], ['Compra', `${num(c.arrobaCompra, 2)} @ × ${brl(c.compraArroba)}`, -c.compra], ['Alimentação', `${num(c.dias, 0)} dias, das dietas do orçamento`, -c.alimentacao], ['Frete da compra', m.km == null ? 'falta a distância' : `${num(m.km, 0)} km`, -c.frete], ['Comissão', '', -c.comissao], ['Outros custos', 'indiretos, sanitário, mortalidade e manejo, da calculadora', -c.outros], ['Imposto', 'sobre a venda, da calculadora', -c.imposto]] as [string, string, number][]).map(([a, b, v]) => <tr key={a}><td>{a}</td><td>{b}</td><td className="n">{num(v || 0, 2)}</td></tr>)}
            <tr><td><b>Resultado</b></td><td /><td className="n"><b>{num(c.resultado, 2)}</b></td></tr></tbody></table></div></>}
      </section>; })()}
    </>
  );
}
