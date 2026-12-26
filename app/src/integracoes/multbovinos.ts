/**
 * Entrada de Gado INDIVIDUAL no Multbovinos (tipo COMPRA), com o peso de cada
 * animal na origem. Não há API nem modelo de importação confirmado: o layout
 * fica só aqui (COLUNAS e a montagem da linha) para trocar quando o modelo chegar.
 */
import { animaisPorLinha } from '../dominio/compra/aparte';
import { CATEGORIAS_GTA } from '../dominio/compra/cadastros-padrao';
import { dataLocal } from '../dominio/compra/datas';
import type { DadosCompra } from '../dominio/compra/fechamento';
import { totaisDesembarque } from '../dominio/compra/gta';
import type { ParceiroBP } from '../dominio/compra/tipos';

export const COLUNAS_MULTBOVINOS = [
  'Tipo de entrada', 'Documento', 'Data de entrada', 'ID usual', 'Sexo', 'Raça', 'Grau de sangue', 'Peso (kg)', 'Fornecedor', 'CPF/CNPJ', 'Lote', 'Pasto',
];
/** "NI" = não informado, como aparece nos relatórios do Multbovinos */
export const GRAU_SANGUE_NAO_INFORMADO = 'NI';

export interface ExportacaoMultbovinos {
  linhas: string[][];
  /** impedem exportar */
  bloqueios: string[];
  avisos: string[];
}

export function exportarMultbovinos(d: DadosCompra, fornecedor: ParceiroBP | undefined): ExportacaoMultbovinos {
  const { op, gtas, desembarques } = d;
  const bloqueios: string[] = [];
  const avisos: string[] = [];
  const desc = (c: string) => CATEGORIAS_GTA.find((x) => x.codigo === c)?.descricao ?? c;

  const pesados = animaisPorLinha(op, d.animais).filter((a) => a.animal);
  if (!pesados.length) bloqueios.push('Não há pesagem individual: a entrada precisa do peso de cada animal.');
  if (!op.numeroPedidoSAP) bloqueios.push('Informe o nº do pedido SAP (é o documento da entrada).');
  if (!gtas.length || gtas.some((g) => !desembarques.some((x) => x.gtaId === g.id))) bloqueios.push('Conclua o desembarque de todas as GTAs.');

  const fora = new Set([...(op.idsNaoRecebidos ?? []), ...desembarques.flatMap((x) => x.idsNaoRecebidos ?? [])]);
  const desconhecidos = [...fora].filter((id) => !pesados.some((a) => a.animal!.idUsual === id));
  if (desconhecidos.length) bloqueios.push(`ID não encontrado na pesagem: ${desconhecidos.join(', ')}.`);
  const totais = totaisDesembarque(gtas, desembarques);
  if (desembarques.length) {
    for (const t of totais) {
      const ausentes = t.mortos + t.faltantes;
      const marcados = pesados.filter((a) => a.item.categoriaGTA === t.categoriaGTA && fora.has(a.animal!.idUsual)).length;
      if (ausentes !== marcados) bloqueios.push(`${desc(t.categoriaGTA)}: ${ausentes} mortos/faltantes no desembarque, ${marcados} IDs informados. Informe os IDs no desembarque da GTA.`);
      if (t.excedentes) avisos.push(`${desc(t.categoriaGTA)}: ${t.excedentes} excedentes não foram pesados na origem e não estão no arquivo.`);
    }
  }
  if (!fornecedor?.cpfCnpj) avisos.push('O fornecedor está sem CPF/CNPJ no cadastro (importe a planilha de BPs).');

  // data, lote e pasto: do desembarque da GTA que tem a categoria do animal
  const recepcao = (cat: string) => {
    const ds = gtas.filter((g) => g.linhas.some((l) => l.categoriaGTA === cat)).flatMap((g) => desembarques.filter((x) => x.gtaId === g.id));
    const unico = (f: (x: (typeof ds)[number]) => string) => {
      const vals = [...new Set(ds.map(f))];
      return vals.length === 1 ? vals[0] : '';
    };
    return { data: unico((x) => dataLocal(x.criadoEm)), lote: unico((x) => x.loteRecepcao ?? ''), pasto: unico((x) => x.destino), varias: ds.length > 1 };
  };
  const porCat = new Map([...new Set(pesados.map((a) => a.item.categoriaGTA))].map((k) => [k, recepcao(k)]));
  for (const [k, x] of porCat)
    if (x.varias && (!x.data || !x.pasto)) avisos.push(`${desc(k)} veio em mais de uma GTA com data ou destino diferentes: complete essas colunas no arquivo.`);

  const linhas = pesados.filter((a) => !fora.has(a.animal!.idUsual)).map(({ animal, item }) => {
    const x = porCat.get(item.categoriaGTA)!;
    return [
      'COMPRA', op.numeroPedidoSAP ?? '', x.data.split('-').reverse().join('/'), animal!.idUsual,
      animal!.sexo ?? CATEGORIAS_GTA.find((k) => k.codigo === item.categoriaGTA)?.sexo ?? '', item.raca, GRAU_SANGUE_NAO_INFORMADO,
      animal!.pesoVivoKg.toFixed(2).replace('.', ','), fornecedor?.nome ?? '', fornecedor?.cpfCnpj ?? '', x.lote, x.pasto,
    ];
  });
  return { linhas, bloqueios, avisos };
}
