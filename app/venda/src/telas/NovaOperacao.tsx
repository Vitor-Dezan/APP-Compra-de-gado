import { NOME_VALOR, type OperacaoNova } from '../../../src/dominio/venda/solicitacao';
import { pregoesDaTrava } from '../../../src/dominio/venda/derivativo';
import { ARROBAS_POR_CONTRATO, vencimentoTrava } from '../../../src/dominio/venda/trava';
import type { Ferramenta, Trava } from '../../../src/dominio/venda/plataforma';
import { num } from '../../../src/ui/formato';
import { Escolha, Numero, Texto } from '../ui';

/** Níveis da operação em que a trava entra depois da rolagem. Cada ferramenta pede só o que usa. */
export function NiveisDaNova(p: { f?: Ferramenta; v: OperacaoNova; m: (x: OperacaoNova) => void; mes?: string; data: string; contratos: number; /** o valor e o custo já estão na tela */ soNiveis?: boolean }) {
  const { f, v } = p;
  if (!f || f === 'ndf') return null;
  const m = (x: Partial<OperacaoNova>) => p.m({ ...v, ...x });
  const fim = p.mes ? vencimentoTrava(p.mes) : undefined;
  const pregoes = f === 'acumulador' ? pregoesDaTrava({ data: p.data, mesVencimento: p.mes ?? '', inicio: v.inicio, expiracao: v.expiracao } as Trava).length : 0;
  const porcao = (v.porDia ?? (pregoes ? p.contratos / pregoes : 0)) * ARROBAS_POR_CONTRATO;
  return <>
    {!p.soNiveis && <Numero r={NOME_VALOR[f]} v={v.valor} m={(x) => m({ valor: x })} dica={f === 'termo' ? 'Se já estiver combinado com o frigorífico.' : undefined} />}
    {f === 'acumulador' && <>
      <Numero r="Gatilho (R$/@)" v={v.gatilho} m={(x) => m({ gatilho: x })} dica="Fechou nele ou abaixo: o dia não fixa." />
      <Texto r="Primeiro pregão" tipo="date" v={v.inicio} perto={p.data} m={(x) => m({ inicio: x })} dica={v.inicio ? undefined : 'Vazio, vale o dia da execução.'} />
      <Texto r="Último pregão" tipo="date" v={v.expiracao} perto={fim} m={(x) => m({ expiracao: x })} dica={v.expiracao ? undefined : 'Vazio, vale o último dia do mês.'} />
      <Numero r="Porção por pregão (@)" v={porcao || undefined} m={(x) => m({ porDia: x ? x / ARROBAS_POR_CONTRATO : undefined })} dica={porcao ? `${v.porDia ? 'Digitada. Apague para voltar à conta.' : `${num(p.contratos * ARROBAS_POR_CONTRATO, 0)} @ ÷ ${num(pregoes, 0)} pregões.`} Na dobra, ${num(2 * porcao, 2)} @.` : 'Calculada com os contratos e as datas.'} />
    </>}
    {f === 'knockin' && <>
      <Numero r="Call vendida (R$/@)" v={v.call} m={(x) => m({ call: x })} dica="Preço máximo, só se a barreira for tocada." />
      <Numero r="Barreira KI (R$/@)" v={v.barreira} m={(x) => m({ barreira: x })} dica="Acima da call." />
      <Texto r="Expiração" tipo="date" v={v.expiracao} perto={fim} m={(x) => m({ expiracao: x })} dica={v.expiracao ? undefined : 'Vazia, vale o último dia do mês.'} />
    </>}
    {f !== 'termo' && <>
      <Escolha r="Preço do dia na B3" v={v.fechamento ?? 'ajuste'} m={(x) => m({ fechamento: x as OperacaoNova['fechamento'] })} op={[{ id: 'ajuste', nome: 'Preço de ajuste' }, { id: 'ultimo', nome: 'Último negócio' }]} />
      {!p.soNiveis && <Numero r="Custo da estrutura (R$/@)" v={v.custoOpcao} m={(x) => m({ custoOpcao: x })} />}
    </>}
  </>;
}
