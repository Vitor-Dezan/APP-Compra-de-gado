// CÓPIA LITERAL do motor de cálculo da calculadora "Formação de Preço 2027"
// (artifact da Jotabasso). Serve só como referência nos testes: o motor
// TypeScript (../motor.ts) tem que dar exatamente o mesmo resultado.
// NÃO altere as funções abaixo; se a calculadora mudar, copie de novo.

var fmtNum0 = new Intl.NumberFormat("pt-BR", {maximumFractionDigits:0});
function num0(n){ return fmtNum0.format(n); }
var FAZENDAS = [
  {id:"Verde",    nome:"Fazenda Verde",     curto:"Verde"},
  {id:"Serrinha", nome:"Fazenda Serrinha",  curto:"Serrinha"},
  {id:"JB",       nome:"Fazenda Jotabasso", curto:"Jotabasso"}
];
function nomeFazenda(id){ var f = FAZENDAS.filter(function(x){ return x.id === id; })[0]; return f ? f.nome : id; }

var REGRAS_COMBINACAO = {"Nelore|Macho inteiro": "Macho Nelore", "Nelore|Macho castrado": "Macho Nelore", "Nelore|Fêmea": "Fêmea", "Cruzado|Macho inteiro": "Macho Composto", "Cruzado|Macho castrado": "Macho Composto", "Cruzado|Fêmea": "Fêmea", "Angus|Macho inteiro": "Angus Macho", "Angus|Macho castrado": "Angus", "Angus|Fêmea": "Angus"};
export function regraDe(raca, sexo){
  return REGRAS_COMBINACAO[raca + "|" + sexo] || null;
}

// ROUND do Excel (meio para longe do zero)
export function arred(x){ return (x < 0 ? -1 : 1) * Math.round(Math.abs(x)); }

// Premissas!K:O — custo anual ÷ cabeças movimentadas ÷ diária média
export function custosDia(f){
  var k = (f.cabMacho || 0) + (f.cabAngus || 0);
  var l = k ? (f.cabMacho * f.diariaMacho + f.cabAngus * f.diariaAngus) / k : 0;
  var ok = k && l;
  return {
    cab: k, diariaMedia: l,
    indireto:    ok ? f.indiretos / k / l : 0,
    mortalidade: ok ? f.mortalidade / k / l : 0,
    manejo:      ok ? f.manejo / k / l : 0
  };
}

export function cabecasPadrao(B, arroba){ return arred(B.geral.carretaBase - B.geral.carretaPorArroba * arroba); }

export function desempenhoDe(B, fazenda, regra, arrobaChegada){
  var D = B.desempenho[fazenda + "|" + regra];
  if(!D) return null;
  var faixa = arred(arrobaChegada);
  var FX = B.faixas[fazenda + "|" + regra + "|" + faixa];
  var P = FX || D;
  return {
    gmdR:P.gmdR, consR:P.consR, gmdE:P.gmdE, consE:P.consE, rc:P.rc, dietaR:D.dietaR, dietaE:D.dietaE,
    faixa: FX ? faixa : null,
    fonte: FX ? "Histórico da faixa de " + faixa + " @ de chegada (" + num0(FX.cab) + " cab.)"
              : "Média " + nomeFazenda(fazenda) + " · " + regra + " — " + (D.fonte || "premissa")
  };
}

export function margemPadrao(B, fazenda, regra, arroba, dias){
  var g = B.geral, mt = B.margens[fazenda + "|" + regra], a = arred(arroba);
  var v = mt ? mt["a" + a] : undefined;
  if(typeof v === "number") return {valor:v, fonte:"Premissa " + nomeFazenda(fazenda) + " · " + regra + " · " + a + " @"};
  return {valor: g.margemMes * dias / (g.diasMes || 30.4),
          fonte: fmtPctTxt(g.margemMes) + " ao mês × (" + dias + " dias ÷ " + String(g.diasMes || 30.4).replace(".", ",") + ")"};
}
function fmtPctTxt(n){ return (n * 100).toFixed(2).replace(".", ",") + "%"; }

export function calcular(B, i){
  var g = B.geral, R = B.regras[i.regra], F = B.fazendas[i.fazenda];
  if(!R || !F || !B.desempenho[i.fazenda + "|" + i.regra]) return null;
  var cd = custosDia(F);

  var pesoCompra   = i.arroba * g.kgArroba;
  var pesoChegada  = pesoCompra * (1 - F.quebra);
  var arrobaChegada= pesoChegada / g.kgArroba;
  var D            = desempenhoDe(B, i.fazenda, i.regra, arrobaChegada);
  var diasRecria   = Math.max(0, arred((R.pesoAlvo - pesoChegada) / D.gmdR));
  var pesoEngorda  = Math.max(pesoChegada, R.pesoAlvo);
  var diasEngorda  = R.diasEngorda;
  var pesoAbate    = pesoEngorda + D.gmdE * diasEngorda;
  var dias         = diasRecria + diasEngorda;
  var arrobaAbate  = pesoAbate * D.rc / g.kgCarcaca;

  var custoRecria   = diasRecria  * ((pesoChegada + pesoEngorda) / 2) * D.consR * D.dietaR;
  var custoEngorda  = diasEngorda * ((pesoEngorda + pesoAbate) / 2)   * D.consE * D.dietaE;
  var custoIndireto = dias * cd.indireto;
  var custoSanit    = dias * F.sanitario + F.recepcao;
  var custoMort     = dias * cd.mortalidade;
  var custoManejo   = dias * cd.manejo;
  var custoProducao = custoRecria + custoEngorda + custoIndireto + custoSanit + custoMort + custoManejo;
  var arrobaProduzida = arrobaAbate - arrobaChegada;

  var diasMes    = g.diasMes || 30.4;
  var mp         = margemPadrao(B, i.fazenda, i.regra, i.arroba, dias);
  var margemAuto = mp.valor;
  var margem     = (i.margem === null || i.margem === undefined) ? margemAuto : i.margem;
  var venda      = i.b3 * (1 + i.agio);
  var receita    = venda * arrobaAbate;
  var imposto    = receita * F.imposto;
  var metaLucro  = margem * (receita - imposto);
  var fretePorArroba = i.cab > 0 ? (i.km * F.frete / i.cab) / i.arroba : 0;
  var semMargem  = receita - imposto - custoProducao - i.comissao * i.arroba - fretePorArroba * i.arroba;
  var valorMax   = arred((semMargem - metaLucro) / i.arroba);
  var valorCab   = valorMax * i.arroba;

  var jurosMes   = g.juros || 0;
  var jurosCab   = valorCab * (Math.pow(1 + jurosMes, dias / diasMes) - 1);
  var receitaLiq = receita - imposto;
  var lucroAntes = receitaLiq - (valorCab + i.comissao * i.arroba + fretePorArroba * i.arroba + custoProducao);
  var lucroLiq   = lucroAntes - jurosCab;
  var margemLiq  = receitaLiq ? lucroLiq / receitaLiq : 0;

  return {
    fazenda:i.fazenda, regra:i.regra, arroba:i.arroba, b3:i.b3, agio:i.agio, comissao:i.comissao, km:i.km, cab:i.cab,
    pesoCompra:pesoCompra, pesoChegada:pesoChegada, arrobaChegada:arrobaChegada, quebra:F.quebra,
    pesoAlvo:R.pesoAlvo, diasRecria:diasRecria, pesoEngorda:pesoEngorda, diasEngorda:diasEngorda,
    pesoAbate:pesoAbate, dias:dias, arrobaAbate:arrobaAbate, rc:D.rc,
    gmdR:D.gmdR, gmdE:D.gmdE, consR:D.consR, consE:D.consE, dietaR:D.dietaR, dietaE:D.dietaE,
    faixaDesempenho:D.faixa, fonteDesempenho:D.fonte,
    custoRecria:custoRecria, custoEngorda:custoEngorda, custoIndireto:custoIndireto, custoSanit:custoSanit,
    custoMort:custoMort, custoManejo:custoManejo, custoProducao:custoProducao, diaria:dias ? custoProducao / dias : 0,
    arrobaProduzida:arrobaProduzida, custoArrobaProd:arrobaProduzida ? custoProducao / arrobaProduzida : 0,
    margemAuto:margemAuto, margemFonte:mp.fonte, margem:margem, margemMes:dias ? margem / (dias / diasMes) : 0,
    venda:venda, receita:receita, imposto:imposto, impostoPct:F.imposto, metaLucro:metaLucro,
    taxaFrete:F.frete, fretePorArroba:fretePorArroba,
    equilibrio: arrobaAbate ? (custoProducao + valorCab) / arrobaAbate : 0,
    valorMax:valorMax, valorKg:valorMax / g.kgArroba, valorCab:valorCab,
    relacao: venda ? valorMax / venda : 0,
    custoTotalArroba: valorMax + i.comissao + fretePorArroba,
    jurosMes:jurosMes, jurosCab:jurosCab, jurosArroba:i.arroba ? jurosCab / i.arroba : 0,
    custoTotalCab: valorCab + i.comissao * i.arroba + fretePorArroba * i.arroba + custoProducao + jurosCab,
    lucroAntes:lucroAntes, lucroLiq:lucroLiq, margemLiq:margemLiq,
    margemLiqMes: dias ? margemLiq / (dias / diasMes) : 0
  };
}
