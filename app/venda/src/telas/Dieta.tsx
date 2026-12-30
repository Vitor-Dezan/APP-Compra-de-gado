import { diasEntre } from '../../../src/dominio/compra/datas';
import { dietaAtual, faseDaDieta, NOME_FASE, type DietaDoLote as Dieta } from '../../../src/dominio/venda/dieta';
import { dataBR, num } from '../../../src/ui/formato';
import { Numeros } from '../ui';

const dias = (n: number) => `${num(n, 0)} ${n === 1 ? 'dia' : 'dias'}`;
/** O que o lote come, desde quando e quanto; as dietas anteriores ficam recolhidas. */
export function DietaDoLote({ d, em }: { d: Dieta; em: string }) {
  const a = dietaAtual(d, em)!;
  const antes = d.trechos.slice(0, -1).reverse();
  return <div data-campo="dieta">
    <h3>Dieta</h3>
    <Numeros itens={[
      [a.parada ? 'Última dieta' : 'Dieta de hoje', NOME_FASE[a.fase], a.nome],
      ['Começou em', dataBR(a.de), a.parada ? `sem trato desde ${dataBR(a.ate)}` : a.faseDesde !== a.de ? `${NOME_FASE[a.fase].toLowerCase()} desde ${dataBR(a.faseDesde)}` : `há ${dias(diasEntre(a.de, em.slice(0, 10)))}`],
      ['Consumo', d.kgDia ? `${num(d.kgDia, 1)} kg` : '—', d.kgDia ? 'por cabeça por dia, ração pronta' : 'sem trato lançado nos últimos 7 dias'],
      ['Matéria seca', d.msDia ? `${num(d.msDia, 2)} kg` : '—', d.msDia ? 'por cabeça por dia' : undefined],
    ]} />
    {!!d.kgDia && <p className="sub">Média do que foi fornecido no cocho em {dias(d.diasMedia ?? 1)}, até {dataBR(d.consumoAte)}.</p>}
    {antes.length > 0 && <details><summary>Dietas anteriores ({antes.length})</summary>
      <div className="tabela-rolagem"><table><thead><tr><th>Dieta</th><th>Fase</th><th>Começou</th><th>Terminou</th></tr></thead>
        <tbody>{antes.map((x) => <tr key={x.de + x.nome}><td>{x.nome}</td><td>{NOME_FASE[faseDaDieta(x.nome)]}</td><td>{dataBR(x.de)}</td><td>{dataBR(x.ate)}</td></tr>)}</tbody></table></div></details>}
  </div>;
}
