import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { rolarTrava } from '../../../src/dados/venda';
import { contratosAbertos, contratosDoLote, FERRAMENTAS, nomesDeLote, normalizarLote, precoFinalTrava, resultadoTrava, type Ferramenta, type Trava } from '../../../src/dominio/venda/plataforma';
import { ARROBAS_POR_CONTRATO, conferirMes } from '../../../src/dominio/venda/trava';
import { brl, dataBR, num } from '../../../src/ui/formato';
import { bancosUsados, mesBR } from '../dados';
import { niveisDaNova, NOME_VALOR, type OperacaoNova } from '../../../src/dominio/venda/solicitacao';
import { NiveisDaNova } from './NovaOperacao';
import { Erros, Escolha, EscolhaBanco, Numero, Texto } from '../ui';

/**
 * Rolar o derivativo: encerra os contratos no vencimento atual e abre a trava
 * nova no mês do embarque. Com `lote`, dá para rolar só a parte dele quando a
 * trava é dividida entre vários lotes.
 */
export function Rolagem(p: { t: Trava; hoje: string; lote?: string; embarque?: string; equilibrio?: number | null; aoRolar: (id: string) => void; aoCancelar?: () => void }) {
  const u = useUsuario();
  const { t } = p;
  const abertos = contratosAbertos(t);
  const divididos = nomesDeLote(t.lote);
  const podeSeparar = !!p.lote && divididos.length > 1 && divididos.includes(normalizarLote(p.lote));
  const doLote = Math.min(abertos, Math.round(contratosDoLote(t, p.lote)));
  const mesEmbarque = p.embarque?.slice(0, 7) ?? '';
  const [so, setSo] = useState(podeSeparar);
  const [r, setR] = useState({
    data: p.hoje, contratos: (podeSeparar ? doLote : abertos) as number | undefined, saida: undefined as number | undefined,
    mes: mesEmbarque > t.mesVencimento ? mesEmbarque : '', valor: undefined as number | undefined,
    base: t.base, angus: t.angus, bonificacoes: t.bonificacoes, custoOpcao: undefined as number | undefined, ferramenta: t.ferramenta, contraparte: t.contraparte,
  });
  const [niveis, setNiveis] = useState<OperacaoNova>({});
  const bancos = bancosUsados(useLiveQuery(() => banco.travas.toArray(), []) ?? []);
  const [erros, setErros] = useState<string[]>([]);
  const m = (x: Partial<typeof r>) => { setR({ ...r, ...x }); setErros([]); };

  const ajuste = r.contratos && r.saida && t.ferramenta !== 'termo'
    ? resultadoTrava({ ...t, liquidacoes: [{ id: '', data: r.data, contratos: r.contratos, preco: r.saida, tipo: 'rolagem' }] }) : null;
  const nova = { mesVencimento: r.mes, valorTravado: r.valor ?? 0, base: r.base, angus: r.angus, bonificacoes: r.bonificacoes, ferramenta: r.ferramenta, contraparte: r.contraparte, ...niveisDaNova(r.ferramenta, niveis), custoOpcao: r.custoOpcao };
  const final = r.valor ? precoFinalTrava({ ...t, ...nova }) : null;
  const comAjuste = final != null && ajuste != null ? final + ajuste / (r.contratos! * ARROBAS_POR_CONTRATO) : null;
  const mes = r.mes && p.embarque ? conferirMes(r.mes, p.embarque) : null;

  async function gravar() {
    setErros([]);
    try {
      p.aoRolar(await rolarTrava(banco, u, t.id, { data: r.data, contratos: r.contratos ?? 0, precoSaida: r.saida, soLote: so ? p.lote : undefined, nova }));
    } catch (e) { setErros(errosDe(e)); }
  }
  return (
    <div className="rolagem">
      {podeSeparar && <><p className="sub">Esta trava é dividida entre {divididos.join(' e ')}.</p>
        <div className="segmentado">
          <button type="button" className={so ? 'ativo' : ''} onClick={() => { setSo(true); m({ contratos: doLote }); }}>Rolar só {p.lote} ({num(doLote, 0)})</button>
          <button type="button" className={so ? '' : 'ativo'} onClick={() => { setSo(false); m({ contratos: abertos }); }}>Rolar todos ({num(abertos, 0)})</button>
        </div></>}
      <h3>Sair do vencimento {mesBR(t.mesVencimento)}</h3>
      <div className="grade-campos">
        <Texto r="Data da rolagem" tipo="date" v={r.data} m={(v) => m({ data: v ?? '' })} />
        <Numero r="Contratos a rolar" inteiro v={r.contratos} m={(v) => m({ contratos: v })} dica={`${num(abertos, 0)} em aberto. Pode ser parcial.`} />
        {t.ferramenta !== 'termo' && <Numero r="Preço de saída (R$/@)" v={r.saida} m={(v) => m({ saida: v })} dica={`Mercado de ${mesBR(t.mesVencimento)} hoje. Travado a ${brl(t.valorTravado)}.`} />}
      </div>
      <h3>Entrar no novo vencimento</h3>
      <div className="grade-campos">
        <Texto r="Novo vencimento" tipo="month" v={r.mes} m={(v) => m({ mes: v ?? '' })} />
        <Numero r={NOME_VALOR[r.ferramenta]} v={r.valor} m={(v) => m({ valor: v })} />
        <Escolha r="Nova operação" v={r.ferramenta} m={(v) => { setNiveis({}); m({ ferramenta: v as Ferramenta }); }} op={FERRAMENTAS} />
        <EscolhaBanco r="Novo banco" v={r.contraparte} m={(v) => m({ contraparte: v })} bancos={bancos} termo={r.ferramenta === 'termo'} />
        <NiveisDaNova soNiveis f={r.ferramenta} v={niveis} m={(x) => { setNiveis(x); setErros([]); }} mes={r.mes || undefined} data={r.data} contratos={r.contratos ?? 0} />
        <Numero r="Nova base (%)" pct v={r.base} m={(v) => m({ base: v })} />
        <Numero r="Nova bonificação Angus (%)" pct v={r.angus} m={(v) => m({ angus: v })} />
        <Numero r="Novas bonificações (R$/@)" v={r.bonificacoes} m={(v) => m({ bonificacoes: v })} />
        <Numero r="Novo custo da opção (R$/@)" v={r.custoOpcao} m={(v) => m({ custoOpcao: v })} />
      </div>
      {mes && mes !== 'casada' && <p className={'avaliacao ' + (mes === 'rolar' ? 'ruim' : 'atencao')}><b>{mes === 'rolar' ? '▲' : '●'} {mesBR(r.mes)}</b> {mes === 'rolar' ? 'ainda vence antes' : 'vence depois'} do embarque de {dataBR(p.embarque)}.</p>}
      {ajuste != null && <p className={'avaliacao ' + (ajuste < 0 ? 'atencao' : 'bom')}><b>{brl(Math.abs(ajuste))}</b> {ajuste < 0 ? 'a pagar no ajuste da saída.' : 'a receber no ajuste da saída.'}</p>}
      {final != null && <p className={'avaliacao ' + (p.equilibrio && (comAjuste ?? final) < p.equilibrio ? 'ruim' : 'bom')}><b>{brl(final)}/@</b> é o valor final da nova trava.{comAjuste != null && <> Somando o ajuste da saída, fica {brl(comAjuste)}/@.</>}{p.equilibrio ? <> Ponto de equilíbrio do lote: {brl(p.equilibrio)}/@.</> : null}</p>}
      <Erros e={erros} />
      <div className="acoes-rodape">
        <button type="button" className="btn" onClick={() => void gravar()}>Rolar trava</button>
        {p.aoCancelar && <button type="button" className="btn-sec" onClick={p.aoCancelar}>Cancelar</button>}
      </div>
    </div>
  );
}
