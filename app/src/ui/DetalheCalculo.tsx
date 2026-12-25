import type { ReactNode } from 'react';
import { dataEntrada, dataAbate } from '../dominio/compra/cotacao';
import { contratoB3 } from '../dominio/compra/datas';
import type { ResultadoCalculo } from '../dominio/precificacao/motor';
import { brl, dataBR, num, pct } from './formato';

type Linha = [rotulo: string, valor: string, total?: boolean];

function Bloco(p: { titulo: string; linhas: Linha[] }) {
  return (
    <div>
      <h4>{p.titulo}</h4>
      <ul>
        {p.linhas.map(([r, v, t]) => <li key={r} className={t ? 'total' : ''}><span>{r}</span><b>{v}</b></li>)}
      </ul>
    </div>
  );
}

function Abrir(p: { titulo: string; children: ReactNode }) {
  return (
    <details className="detalhe-calculo">
      <summary>{p.titulo}</summary>
      {p.children}
    </details>
  );
}

const kg = (n: number) => num(n) + ' kg';
const menos = (n: number) => '− ' + brl(n);

/** "+" de premissas zootécnicas e "+" do passo a passo do cálculo, iguais à calculadora Formação de Preço 2027. */
export function DetalheCalculo(p: { r: ResultadoCalculo; dataEmbarque: string; cabecas?: number }) {
  const { r } = p;
  const abate = dataAbate(p.dataEmbarque, r.dias);
  const contrato = contratoB3(abate);
  return (
    <>
      <Abrir titulo="Premissas zootécnicas desta combinação">
        <div className="blocos-calculo">
          <Bloco titulo="Desempenho" linhas={[
            ['Origem do desempenho', r.fonteDesempenho],
            ['GMD Recria', num(r.gmdR) + ' kg/dia'],
            ['Consumo Recria', pct(r.consR) + ' do PV (MS)'],
            ['Custo dieta Conf. Recria', 'R$ ' + num(r.dietaR, 4) + '/kg MS'],
            ['GMD Engorda', num(r.gmdE) + ' kg/dia'],
            ['Consumo Engorda', pct(r.consE) + ' do PV (MS)'],
            ['Custo dieta Engorda', 'R$ ' + num(r.dietaE, 4) + '/kg MS'],
          ]} />
          <Bloco titulo="Manejo e margem" linhas={[
            ['Rendimento de carcaça', pct(r.rc)],
            ['Quebra na viagem', pct(r.quebra)],
            ['Peso alvo fim da Recria', kg(r.pesoAlvo)],
            ['Dias de Engorda', r.diasEngorda + ' dias'],
            ['Meta de margem', pct(r.margem)],
            ['Origem da margem', r.margemFonte],
          ]} />
        </div>
      </Abrir>
      <Abrir titulo="Detalhamento do cálculo zootécnico e financeiro">
        <div className="blocos-calculo">
          <Bloco titulo="Ciclo do animal" linhas={[
            ['Peso de compra', kg(r.pesoCompra)],
            [`Peso de chegada (quebra ${pct(r.quebra)})`, kg(r.pesoChegada)],
            ['Peso alvo fim da Recria', kg(r.pesoAlvo)],
            ['Dias de Conf. Recria', r.diasRecria + ' dias'],
            ['Peso entrada na Engorda', kg(r.pesoEngorda)],
            ['Dias de Engorda', r.diasEngorda + ' dias'],
            ['Peso de abate', kg(r.pesoAbate)],
            [`@ de abate (RC ${pct(r.rc)})`, num(r.arrobaAbate) + ' @'],
            ['Data do embarque', dataBR(p.dataEmbarque)],
            ['Data de entrada (embarque + 7 dias)', dataBR(dataEntrada(p.dataEmbarque))],
            [`Data de abate (entrada + ${r.dias} dias)`, dataBR(abate), true],
          ]} />
          <Bloco titulo="Custo de produção por cabeça" linhas={[
            ['Alimentação Conf. Recria', brl(r.custoRecria)],
            ['Alimentação Engorda', brl(r.custoEngorda)],
            ['Custo indireto', brl(r.custoIndireto)],
            ['Sanitário + recepção', brl(r.custoSanit)],
            ['Mortalidade', brl(r.custoMort)],
            ['Manejo e rastreabilidade', brl(r.custoManejo)],
            ['Custo de produção', brl(r.custoProducao), true],
            ['Diária', brl(r.diaria) + '/cab/dia'],
            ['@ produzida', num(r.arrobaProduzida) + ' @'],
            ['Custo da @ produzida', brl(r.custoArrobaProd) + '/@'],
          ]} />
          <Bloco titulo="Formação do preço" linhas={[
            ['Contrato B3 (mês de abate)', `${contrato.codigo} · ${contrato.rotulo}`],
            [`Valor de venda (B3 + ${pct(r.agio)})`, brl(r.venda) + '/@'],
            ['Receita bruta', brl(r.receita)],
            [`Imposto sobre a venda (${pct(r.impostoPct)})`, menos(r.imposto)],
            [`Meta de lucro (${pct(r.margem)})`, menos(r.metaLucro)],
            ['Custo de produção ', menos(r.custoProducao)],
            [`Comissão (${brl(r.comissao)} × ${num(r.arroba)} @)`, menos(r.comissao * r.arroba)],
            [r.cab > 0 ? `Frete (${num(r.km, 0)} km × ${brl(r.taxaFrete)} ÷ ${num(r.cab, 0)} cab.)` : 'Frete (informe km e cab./carreta)', menos(r.fretePorArroba * r.arroba)],
            [`Sobra ÷ ${num(r.arroba)} @ compradas`, brl(r.valorMax) + '/@', true],
            ['Equivale a', brl(r.valorKg) + '/kg vivo'],
            ['Relação compra / venda', pct(r.relacao)],
          ]} />
          <Bloco titulo="Custo financeiro e margem líquida" linhas={[
            ['Juros de captação', `${pct(r.jurosMes)} ao mês · ${r.dias} dias`],
            ['Juros sobre a compra', `${brl(r.jurosCab)}/cab · ${brl(r.jurosArroba)}/@`],
            ['Custo total por animal', brl(r.custoTotalCab)],
            ['Lucro antes dos juros', brl(r.lucroAntes) + '/cab'],
            ['Lucro líquido após juros', brl(r.lucroLiq) + '/cab', true],
            ['Margem líquida', `${pct(r.margemLiq)} · ${pct(r.margemLiqMes)}/mês`],
            ...(p.cabecas ? [[`Juros do lote (${num(p.cabecas, 0)} cab.)`, brl(r.jurosCab * p.cabecas)] as Linha] : []),
          ]} />
        </div>
      </Abrir>
    </>
  );
}
