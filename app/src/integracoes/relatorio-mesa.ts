/** PDF que vai para a mesa: o que executar na B3, com espaço para devolver o preço. */
import { ARROBAS_POR_CONTRATO } from '../dominio/venda/trava';
import { NOME_PEDIDO, pernas, porDiferenca, resumoDaMesa, saldoDaMesa, textoAcumulador, textoOrdem, valorDaNova, type SolicitacaoMesa } from '../dominio/venda/solicitacao';
import { codigoB3 } from '../dominio/venda/derivativo';
import { nomeFerramenta } from '../dominio/venda/plataforma';
import { dataBR, num } from '../ui/formato';

const MARROM: [number, number, number] = [59, 38, 16];
const CARAMELO: [number, number, number] = [132, 84, 27];
const CREME: [number, number, number] = [251, 244, 225];
const VERDE: [number, number, number] = [79, 112, 73];
const CINZA: [number, number, number] = [96, 96, 96];
const mesBR = (m: string) => m.split('-').reverse().join('/');
const quantos = (s: SolicitacaoMesa) => saldoDaMesa(s) || s.contratos;

export async function pdfMesa(lista: SolicitacaoMesa[], p: { hoje: string; quem: string }): Promise<ArrayBuffer> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const L = 12;
  const largura = doc.internal.pageSize.getWidth(), altura = doc.internal.pageSize.getHeight();
  doc.setFillColor(...MARROM).rect(0, 0, largura, 20, 'F');
  doc.setTextColor(...CREME).setFont('helvetica', 'bold').setFontSize(14).text('Solicitação de operações à mesa', L, 10);
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Pecuária Jotabasso · ${dataBR(p.hoje)} · Solicitado por ${p.quem}`, L, 16);
  doc.text(`${lista.length} ${lista.length === 1 ? 'pedido' : 'pedidos'} · ${num(lista.reduce((n, s) => n + quantos(s), 0), 0)} contratos`, largura - L, 16, { align: 'right' });
  let y = 28;
  const estilo = { styles: { fontSize: 8, cellPadding: 1.5, textColor: MARROM, valign: 'middle' as const }, headStyles: { fillColor: MARROM, textColor: CREME }, margin: { left: L, right: L, bottom: 14 }, theme: 'grid' as const, rowPageBreak: 'avoid' as const };
  const titulo = (t: string) => {
    if (y > altura - 40) { doc.addPage(); y = 16; }
    doc.setTextColor(...CARAMELO).setFont('helvetica', 'bold').setFontSize(11).text(t, L, y);
  };
  const fim = () => { y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9; };

  titulo('Resumo por banco');
  autoTable(doc, { ...estilo, startY: y + 2, tableWidth: 150, head: [['Banco', 'O que fazer', 'Contratos', 'Arrobas']], columnStyles: { 0: { cellWidth: 38 }, 2: { halign: 'right', cellWidth: 22 }, 3: { halign: 'right', cellWidth: 24 } },
    body: resumoDaMesa(lista).map((r) => [r.banco, r.texto, num(r.contratos, 0), num(r.arrobas, 0)]) });
  fim();

  for (const tipo of ['liquidacao', 'rolagem'] as const) {
    const seus = lista.filter((s) => s.tipo === tipo);
    if (!seus.length) continue;
    const rola = tipo === 'rolagem';
    const soma = seus.reduce((n, s) => n + quantos(s), 0);
    titulo(`${NOME_PEDIDO[tipo]}: ${seus.length} ${seus.length === 1 ? 'pedido' : 'pedidos'}`);
    const grupo = (content: string, colSpan: number, cor = MARROM) => ({ content, colSpan, styles: { halign: 'center' as const, fillColor: cor } });
    // somam a largura útil da folha, 273 mm
    const larguras = rola ? [8, 18, 17, 17, 15, 13, 17, 19, 18, 15, 11, 13, 17, 17, 16, 11, 15, 16] : [10, 34, 24, 26, 20, 20, 17, 18, 24, 22, 20, 17, 21];
    const direita = rola ? [5, 9, 10, 11] : [5, 6, 7];
    autoTable(doc, { ...estilo, startY: y + 2, styles: { ...estilo.styles, fontSize: rola ? 7 : 8, cellPadding: rola ? 1.1 : 1.5 }, showFoot: 'lastPage',
      footStyles: { fillColor: CREME, textColor: MARROM, fontStyle: 'bold' },
      head: [
        [grupo('Pedido', 2), grupo('Sai (operação de hoje)', 4, CARAMELO), ...(rola ? [grupo('Entra (operação nova)', 4, VERDE)] : []), grupo('Ordem', 4), grupo('A mesa preenche', rola ? 4 : 3, CINZA)],
        ['Nº', 'Lote', 'Operação', 'Banco', 'Contrato', 'Travado', ...(rola ? ['Operação', 'Banco', 'Contrato', 'Valor'] : []), 'Contr.', 'Arrobas', 'Ordem', 'Executar', 'Data', 'Contr.', ...(rola ? ['Saída', 'Entrada'] : ['Preço'])],
      ],
      columnStyles: Object.fromEntries(larguras.map((cellWidth, k) => [k, { cellWidth, ...(direita.includes(k) && { halign: 'right' as const }), ...(k === 1 && { fontStyle: 'bold' as const }), ...(k >= larguras.length - (rola ? 4 : 3) && { fillColor: [255, 255, 255] as [number, number, number] }) }])),
      body: seus.map((s) => [String(s.numero), s.lote ?? s.lotes ?? '-', nomeFerramenta(s.ferramenta), s.contraparte || 'A definir', `${codigoB3(s.mes)}\n${mesBR(s.mes)}`, num(s.valorTravado, 2),
        ...(rola ? [s.novaFerramenta ? nomeFerramenta(s.novaFerramenta) : 'A definir', s.novoBanco || 'A definir', !s.novoMes ? 'A definir' : s.novaFerramenta === 'termo' ? `Fora da mesa\n${mesBR(s.novoMes)}` : `${codigoB3(s.novoMes)}\n${mesBR(s.novoMes)}`, valorDaNova(s).replace('R$ ', '')] : []),
        num(quantos(s), 0), num(quantos(s) * ARROBAS_POR_CONTRATO, 0), textoOrdem(s), dataBR(s.executarEm), '', '', '', ...(rola ? [porDiferenca(s) ? '' : '-'] : [])]),
      foot: [[{ content: 'Total', colSpan: rola ? 10 : 6 }, { content: num(soma, 0), styles: { halign: 'right' } }, { content: num(soma * ARROBAS_POR_CONTRATO, 0), styles: { halign: 'right' } }, { content: '', colSpan: rola ? 6 : 5 }]] });
    fim();
  }

  // níveis das estruturas, números do acumulador e observações ficam fora da tabela, para ela continuar limpa
  const notas = lista.flatMap((s) => {
    const quem = [String(s.numero), s.lote ?? s.lotes ?? '-'];
    return [
      ...pernas(s).filter((p) => !p.lado).map((p) => [...quem, p.fase === 'sair' ? 'Como sair' : 'Nova operação', p.texto]),
      ...(s.acumulador ? [[...quem, 'Acumulador de hoje', textoAcumulador(s.acumulador)]] : []),
      ...(s.observacao ? [[...quem, 'Observação', s.observacao]] : []),
    ];
  });
  if (notas.length) {
    titulo('Detalhes e observações');
    autoTable(doc, { ...estilo, startY: y + 2, head: [['Nº', 'Lote', 'Assunto', 'Informação']], columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 34, fontStyle: 'bold' }, 2: { cellWidth: 38 } }, body: notas });
    fim();
  }
  if (y > altura - 16) { doc.addPage(); y = 16; }
  doc.setTextColor(...MARROM).setFont('helvetica', 'normal').setFontSize(9).text('Preencha as colunas em branco e devolva. "A definir" ainda não foi combinado e será confirmado antes do fechamento. O preço só entra no sistema depois da execução.', L, y);
  const paginas = doc.getNumberOfPages();
  for (let k = 1; k <= paginas; k++) doc.setPage(k).setFontSize(8).setTextColor(...CARAMELO).text(`${k} / ${paginas}`, largura - L, altura - 6, { align: 'right' });
  return doc.output('arraybuffer');
}
