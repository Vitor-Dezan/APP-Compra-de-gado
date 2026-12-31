/** A história de uma trava desde a compra do gado: o que já aconteceu e o que está previsto, em ordem de data. */
import { acharLote, embarquesDaLinha, NOME_PEDIDO, NOME_SITUACAO, type EmbarqueFeito, type SolicitacaoMesa } from './solicitacao';
import { nomeFerramenta, nomesDeLote, normalizarLote, type Lote, type Posicao, type Trava } from './plataforma';
import { vencimentoTrava } from './trava';

export interface Passo { data: string; titulo: string; detalhe: string; rota?: string; previsto: boolean; solicitacaoId?: string }

const n = (x: number, casas = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const mes = (m: string) => m.split('-').reverse().join('/');
/** o carimbo é em horário universal: à noite, o dia de lá já é o seguinte */
export const diaLocal = (iso: string) => (iso.length > 10 ? new Date(iso).toLocaleDateString('sv-SE') : iso);
const contratos = (x: number) => `${x.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${x === 1 ? 'contrato' : 'contratos'}`;
const junta = (...x: (string | false | undefined | null | 0)[]) => x.filter(Boolean).join(', ');

/** Da primeira trava até a escolhida, seguindo as rolagens para trás. */
export function correnteDaTrava(t: Trava, travas: Trava[]): Trava[] {
  const c = [t];
  for (let a = travas.find((x) => x.id === t.rolagemDe); a && !c.includes(a); a = travas.find((x) => x.id === a!.rolagemDe)) c.unshift(a);
  return c;
}

export function historiaDaOperacao(p: { trava: Trava; lote?: string; travas: Trava[]; posicoes: Posicao[]; lotes: Lote[]; feitos: EmbarqueFeito[]; solicitacoes: SolicitacaoMesa[]; hoje: string }): Passo[] {
  const { trava: t, hoje } = p;
  const nomes = p.lote ? [normalizarLote(p.lote)] : nomesDeLote(t.lote);
  const corrente = correnteDaTrava(t, p.travas);
  const seus = acharLote(nomes, p.lotes);
  const passos: Omit<Passo, 'previsto'>[] = [];

  // ligada pelo vínculo; sem ele, pelo número do pedido; por último, pelo nome do lote (as da planilha)
  const ligadas = new Set([...corrente.map((x) => x.posicaoId), ...seus.map((l) => l.posicaoId)].filter(Boolean));
  const pedidos = new Set(corrente.map((x) => x.pedido).filter(Boolean));
  const compras = [(c: Posicao) => ligadas.has(c.id), (c: Posicao) => pedidos.has(c.pedido), (c: Posicao) => nomesDeLote(c.lote).some((x) => nomes.includes(x))]
    .map((bate) => p.posicoes.filter(bate)).find((x) => x.length) ?? [];
  for (const c of compras) passos.push({ data: c.dataLancada, titulo: 'Compra do gado', rota: `/compras/${encodeURIComponent(c.id)}`,
    detalhe: junta(c.pedido && `pedido ${c.pedido}`, c.fornecedor, `${n(c.cabecas)} cabeças`, `${c.sexo} ${c.raca}`, c.arrobaMedia && `${n(c.arrobaMedia, 1)} @ por cabeça`, c.valorCompra && `R$ ${n(c.valorCompra, 2)}/@`) });
  for (const l of seus) { const m = l.multbovinos; if (m?.dataEntrada) passos.push({ data: m.dataEntrada, titulo: 'Chegada na fazenda', rota: `/lotes/${l.id}`, detalhe: junta(l.nome, m.pesoInicialKg && `${n(m.pesoInicialKg)} kg`) }); }
  for (const l of seus) if (l.engordaData) passos.push({ data: l.engordaData, titulo: 'Entrada na engorda', rota: `/lotes/${l.id}`, detalhe: junta(l.nome, `${n(l.cabecas)} cabeças`, l.engordaPesoKg && `${n(l.engordaPesoKg)} kg`) });

  corrente.forEach((x, i) => {
    passos.push({ data: x.data, titulo: i ? `Trava nova da rolagem, para ${mes(x.mesVencimento)}` : `Trava para ${mes(x.mesVencimento)}`, rota: `/travas/${x.id}`,
      detalhe: junta(nomeFerramenta(x.ferramenta), x.contraparte, contratos(x.contratos), `R$ ${n(x.valorTravado, 2)}/@`) });
    for (const q of x.liquidacoes) {
      const dele = q.loteRolado ?? q.lote;
      if (dele && nomes.length && !nomes.includes(normalizarLote(dele))) continue;
      passos.push({ data: q.data, titulo: q.tipo === 'rolagem' ? 'Saída da trava, na rolagem' : 'Liquidação', rota: `/travas/${x.id}`, detalhe: junta(dele, contratos(q.contratos), q.preco != null && `R$ ${n(q.preco, 2)}/@`) });
    }
  });

  for (const s of p.solicitacoes) {
    if (s.travaId !== t.id || (s.lote && nomes.length && !nomes.includes(s.lote))) continue;
    passos.push({ data: diaLocal(s.criadoEm ?? s.executarEm), titulo: `Solicitação ${s.numero}: ${NOME_PEDIDO[s.tipo].toLowerCase()}`, solicitacaoId: s.id,
      detalhe: junta(contratos(s.contratos), s.novoMes && `para ${mes(s.novoMes)}`, NOME_SITUACAO[s.situacao].toLowerCase(), s.motivo) });
  }
  passos.push({ data: vencimentoTrava(t.mesVencimento), titulo: 'Vencimento da trava', rota: `/travas/${t.id}`, detalhe: mes(t.mesVencimento) });
  for (const e of embarquesDaLinha({ trava: t, lote: p.lote }, p.lotes, p.feitos))
    passos.push({ data: e.data, titulo: e.feito ? 'Embarque' : 'Embarque programado', ...(e.loteId && { rota: `/lotes/${e.loteId}` }), detalhe: junta(e.nome, e.frigorificos.join(' e ') || 'frigorífico a definir') });

  return passos.map((x) => ({ ...x, previsto: x.data > hoje })).sort((a, b) => a.data.localeCompare(b.data));
}
