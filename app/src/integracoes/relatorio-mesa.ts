/** PDF que vai para a mesa: o que executar na B3, com espaço para devolver o preço. */
import { ARROBAS_POR_CONTRATO } from '../dominio/venda/trava';
import { NOME_PEDIDO, oQueFazer, porDiferenca, resumoDaMesa, saldoDaMesa, textoAcumulador, textoOrdem, type SolicitacaoMesa } from '../dominio/venda/solicitacao';
import { nomeFerramenta } from '../dominio/venda/plataforma';
import { brl, dataBR, num } from '../ui/formato';

const MARROM: [number, number, number] = [59, 38, 16];
const CARAMELO: [number, number, number] = [132, 84, 27];
const CREME: [number, number, number] = [251, 244, 225];

export async function pdfMesa(lista: SolicitacaoMesa[], p: { hoje: string; quem: string }): Promise<ArrayBuffer> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const L = 12;
  const largura = doc.internal.pageSize.getWidth(), altura = doc.internal.pageSize.getHeight();
  doc.setFillColor(...MARROM).rect(0, 0, largura, 20, 'F');
  doc.setTextColor(...CREME).setFont('helvetica', 'bold').setFontSize(14).text('Solicitação de operações à mesa', L, 10);
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Pecuária Jotabasso · ${dataBR(p.hoje)} · Solicitado por ${p.quem}`, L, 16);
  let y = 28;
  const estilo = { styles: { fontSize: 8, cellPadding: 1.5, textColor: MARROM, valign: 'middle' as const }, headStyles: { fillColor: MARROM, textColor: CREME }, margin: { left: L, right: L, bottom: 14 }, theme: 'grid' as const, rowPageBreak: 'avoid' as const };
  const titulo = (t: string) => {
    if (y > altura - 40) { doc.addPage(); y = 16; }
    doc.setTextColor(...CARAMELO).setFont('helvetica', 'bold').setFontSize(11).text(t, L, y);
  };
  const fim = () => { y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9; };

  titulo('Resumo por banco');
  autoTable(doc, { ...estilo, startY: y + 2, head: [['Banco', 'Operação', 'Contratos', 'Arrobas']], columnStyles: { 0: { cellWidth: 60 }, 2: { halign: 'right', cellWidth: 28 }, 3: { halign: 'right', cellWidth: 32 } },
    body: resumoDaMesa(lista).map((r) => [r.banco, r.texto, num(r.contratos, 0), num(r.arrobas, 0)]) });
  fim();

  for (const tipo of ['liquidacao', 'rolagem'] as const) {
    const seus = lista.filter((s) => s.tipo === tipo);
    if (!seus.length) continue;
    const rola = tipo === 'rolagem';
    titulo(`${NOME_PEDIDO[tipo]}: ${seus.length} ${seus.length === 1 ? 'pedido' : 'pedidos'}`);
    autoTable(doc, { ...estilo, startY: y + 2,
      head: [['Nº', 'Lote', 'Banco e trava', 'O que fazer', 'Contratos', 'Ordem', 'Executar em', 'Data feita', 'Contratos feitos', rola ? 'Preço de saída' : 'Preço', ...(rola ? ['Preço de entrada'] : [])]],
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 28 }, 2: { cellWidth: 42 }, 4: { halign: 'right', cellWidth: 19 }, 5: { cellWidth: 26 }, 6: { cellWidth: 20 }, 7: { cellWidth: 18 }, 8: { cellWidth: 19 }, 9: { cellWidth: 20 }, 10: { cellWidth: 20 } },
      body: seus.map((s) => {
        const n = saldoDaMesa(s) || s.contratos;
        return [String(s.numero), s.lote ?? s.lotes ?? '-', `${s.contraparte}${porDiferenca(s) && s.novoBanco && s.novoBanco !== s.contraparte ? ` para ${s.novoBanco}` : ''}\n${nomeFerramenta(s.ferramenta)} a ${brl(s.valorTravado)}/@${s.acumulador ? `\n${textoAcumulador(s.acumulador)}` : ''}`,
          oQueFazer(s).join('\n') + (s.observacao ? `\nObs.: ${s.observacao}` : ''), `${num(n, 0)}\n${num(n * ARROBAS_POR_CONTRATO, 0)} @`, textoOrdem(s), dataBR(s.executarEm), '', '', '', ...(rola ? [''] : [])];
      }) });
    fim();
  }
  if (y > altura - 16) { doc.addPage(); y = 16; }
  doc.setTextColor(...MARROM).setFont('helvetica', 'normal').setFontSize(9).text('Preencha as colunas em branco e devolva. O preço só entra no sistema depois da execução.', L, y);
  const paginas = doc.getNumberOfPages();
  for (let k = 1; k <= paginas; k++) doc.setPage(k).setFontSize(8).setTextColor(...CARAMELO).text(`${k} / ${paginas}`, largura - L, altura - 6, { align: 'right' });
  return doc.output('arraybuffer');
}
