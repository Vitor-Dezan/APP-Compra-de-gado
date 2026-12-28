import { useState, type ReactNode } from 'react';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { importarFrigorificos, tirarFrigorifico } from '../../../src/dados/venda';
import { modeloCSV } from '../../../src/dominio/compra/importar-cadastros';
import type { ParceiroBP } from '../../../src/dominio/compra/tipos';
import { COLUNAS_FRIGORIFICO, lerFrigorificos, type LeituraFrigorificos } from '../../../src/dominio/venda/frigorificos';
import { lerTabelas } from '../../../src/integracoes/ler-excel';
import { NovoParceiro } from '../../../src/ui/NovoParceiro';
import { TabelaPaginada, type Coluna } from '../../../src/ui/TabelaPaginada';
import type { DadosVenda } from '../dados';
import { Erros } from '../ui';

function baixarModelo() {
  const url = URL.createObjectURL(new Blob([modeloCSV(COLUNAS_FRIGORIFICO, [['2000', 'NOME DO FRIGORÍFICO', '00.000.000/0000-00', 'Cidade', 'MS']])], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'modelo-frigorificos.csv' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const cidade = (x: { municipio?: string; uf?: string }) => [x.municipio, x.uf].filter(Boolean).join('/') || '—';

/** BPs de frigorífico e cliente: a lista que aparece na escolha do frigorífico do lote. */
export function Frigorificos({ d, Arquivo }: { d: DadosVenda; Arquivo: (p: { texto: string; tipos?: string; aoLer: (f: File) => Promise<void> }) => ReactNode }) {
  const u = useUsuario();
  const [lido, setLido] = useState<LeituraFrigorificos>();
  const [antes, setAntes] = useState(new Map<string, ParceiroBP>());
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [ok, setOk] = useState('');
  const limpar = () => { setErros([]); setOk(''); setLido(undefined); setFora(new Set()); };

  async function ler(f: File) {
    limpar(); setNovo(false);
    try {
      const r = lerFrigorificos(await lerTabelas(f));
      if (!r.registros.length) throw new Error(r.outrosTipos ? 'Nenhuma linha é de frigorífico ou cliente.' : r.erros[0] ?? 'O arquivo não tem nenhum BP.');
      setAntes(new Map((await banco.parceiros.bulkGet(r.registros.map((x) => x.numeroBP))).flatMap((p) => (p ? [[p.numeroBP, p] as const] : []))));
      setLido(r);
    } catch (x) { setErros(errosDe(x)); }
  }
  const marcados = lido?.registros.filter((x) => !fora.has(x.numeroBP)) ?? [];
  async function gravar() {
    try {
      const r = await importarFrigorificos(banco, u, marcados);
      limpar(); setOk(`${r.novos} ${r.novos === 1 ? 'BP novo' : 'BPs novos'} e ${r.atualizados} ${r.atualizados === 1 ? 'atualizado' : 'atualizados'}.`);
    } catch (x) { setErros(errosDe(x)); }
  }
  async function tirar(p: ParceiroBP) {
    if (!confirm(`Tirar ${p.nome} da lista de frigoríficos?`)) return;
    limpar();
    try { await tirarFrigorifico(banco, u, p.numeroBP); setOk(`${p.nome} saiu da lista.`); } catch (x) { setErros(errosDe(x)); }
  }
  const situacao = (x: { numeroBP: string; nome: string }) => {
    const a = antes.get(x.numeroBP);
    if (!a) return 'Novo';
    if (a.nome !== x.nome) return `Hoje é ${a.nome}`;
    return a.tipos.includes('frigorifico') ? 'Já está na lista' : 'Já tem cadastro, entra na lista';
  };
  const colunas: Coluna<ParceiroBP>[] = [
    { id: 'bp', titulo: 'Nº BP', texto: (x) => x.numeroBP }, { id: 'nome', titulo: 'Nome', texto: (x) => x.nome },
    { id: 'cidade', titulo: 'Cidade', texto: cidade }, { id: 'cnpj', titulo: 'CNPJ', texto: (x) => x.cpfCnpj ?? '—' },
    { id: 'tirar', titulo: '', texto: () => '', celula: (x) => <button type="button" className="link" onClick={() => void tirar(x)}>Tirar</button> },
  ];

  return (
    <section className="painel carga-bp">
      <h2>Frigoríficos e clientes (BP)</h2>
      <p className="sub">É desta lista que você escolhe para onde o lote embarca. O arquivo pode ser do Excel ou CSV e precisa das colunas Nº BP e Nome. CNPJ, Município e UF são opcionais.</p>
      <div className="botoes">
        <Arquivo texto="Escolher arquivo de BPs" tipos=".xlsx,.csv,.txt" aoLer={ler} />
        <button type="button" className="btn-sec" onClick={() => { limpar(); setNovo(true); }}>Cadastrar um BP</button>
        <button type="button" className="btn-sec" onClick={baixarModelo}>Baixar modelo</button>
      </div>
      <Erros e={erros} />
      {ok && <p className="ok" role="status">{ok}</p>}
      {novo && <NovoParceiro tipo="frigorifico" aoCancelar={() => setNovo(false)} aoCriar={(b) => { setNovo(false); setOk(`${b.numeroBP} – ${b.nome} cadastrado.`); }} />}
      {lido && <>
        <p className="info">{lido.registros.length} {lido.registros.length === 1 ? 'BP lido' : 'BPs lidos'}. Desmarque quem não compra gado de vocês.{lido.outrosTipos > 0 && ` Deixei de fora ${lido.outrosTipos} de outro tipo (fornecedor, corretor ou transportador).`}</p>
        <Erros e={lido.erros.length > 8 ? [...lido.erros.slice(0, 8), `E mais ${lido.erros.length - 8} linhas com problema.`] : lido.erros} />
        <div className="tabela-rolagem curta"><table><thead><tr>
          <th><input type="checkbox" aria-label="Marcar todos" checked={!fora.size} onChange={(e) => setFora(new Set(e.target.checked ? [] : lido.registros.map((x) => x.numeroBP)))} /></th><th>Nº BP</th><th>Nome</th><th>Cidade</th><th>Situação</th></tr></thead>
          <tbody>{lido.registros.map((x) => <tr key={x.numeroBP}>
            <td><input type="checkbox" aria-label={`Incluir ${x.nome}`} checked={!fora.has(x.numeroBP)} onChange={() => setFora((s) => { const n = new Set(s); if (!n.delete(x.numeroBP)) n.add(x.numeroBP); return n; })} /></td>
            <td>{x.numeroBP}</td><td>{x.nome}</td><td>{cidade(x)}</td><td>{situacao(x)}</td></tr>)}</tbody></table></div>
        <div className="botoes"><button type="button" className="btn" disabled={!marcados.length} onClick={() => void gravar()}>Gravar {marcados.length} {marcados.length === 1 ? 'BP' : 'BPs'}</button>
          <button type="button" className="btn-sec" onClick={limpar}>Cancelar</button></div></>}
      <TabelaPaginada titulo="Na lista" linhas={d.frigorificos} colunas={colunas} chave={(x) => x.numeroBP} nomeExportacao="frigorificos" buscaPlaceholder="Nº BP, nome ou cidade" vazio="Nenhum frigorífico ainda. Escolha o arquivo ou cadastre um BP." />
    </section>
  );
}
