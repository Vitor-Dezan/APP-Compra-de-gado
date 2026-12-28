import { useState } from 'react';
import { Link } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { aplicarMultbovinos, type ResultadoMultbovinos } from '../../../src/dados/venda';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { animaisDoRelatorio, CAMPOS_MULTBOVINOS, resumirLotes, type CampoSisbov, type LoteMultbovinos } from '../../../src/integracoes/multbovinos-lotes';
import { dataBR, num } from '../../../src/ui/formato';
import type { DadosVenda } from '../dados';
import { Erros, Escolha, Titulo } from '../ui';
import { Inicio } from './Inicio';
import { SituacaoRobo } from './Robo';

function Arquivo(p: { texto: string; aoLer: (f: File) => Promise<void> }) {
  const [lendo, setLendo] = useState(false);
  return <label className="btn arquivo">{lendo ? 'Lendo…' : p.texto}<input type="file" accept=".xlsx" disabled={lendo} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setLendo(true); await p.aoLer(f); setLendo(false); }} /></label>;
}

export default function Importar({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const [sisbov, setSisbov] = useState<CampoSisbov>('Data Certificação SISBOV');
  const [mb, setMb] = useState<LoteMultbovinos[]>();
  const [resMb, setResMb] = useState<ResultadoMultbovinos>();
  const [erroM, setErroM] = useState<string[]>([]);

  async function lerMb(f: File) {
    setErroM([]); setResMb(undefined); setMb(undefined);
    try { setMb(resumirLotes(animaisDoRelatorio(await lerExcel(f), sisbov), d.hoje)); } catch (x) { setErroM(errosDe(x)); }
  }
  async function gravarMb() {
    try { setResMb(await aplicarMultbovinos(banco, u, mb!)); setMb(undefined); } catch (x) { setErroM(errosDe(x)); }
  }

  return (
    <>
      <Titulo titulo="Importar dados" sub="Os arquivos são lidos no seu computador. Só os dados das tabelas são gravados." />
      <section className="painel">
        <h2>Lotes do Multbovinos</h2>
        <p className="sub">Atualiza cabeças, local, peso e SISBOV de cada lote finalidade. Lote novo aparece em Lotes e embarques com o plano da calculadora.</p>
        <SituacaoRobo d={d} />
        <h3>Enviar à mão</h3>
        <ol className="passos">
          <li>No Multbovinos, abra Estoque de Animais e depois Gerador de Relatórios.</li>
          <li>Marque estes campos: {CAMPOS_MULTBOVINOS.join(', ')}.</li>
          <li>Clique em Gerar XLSX e escolha o arquivo aqui.</li>
        </ol>
        <div className="linha-pedido">
          <Escolha r="A noventena conta a partir de" v={sisbov} m={(v) => setSisbov(v as CampoSisbov)} op={[{ id: 'Data Identificação SISBOV', nome: 'Data Identificação SISBOV' }, { id: 'Data Certificação SISBOV', nome: 'Data Certificação SISBOV' }]} />
          <Arquivo texto="Escolher relatório" aoLer={lerMb} />
        </div>
        <Erros e={erroM} />
        {mb && <><p className="info">{mb.length} lotes, {num(mb.reduce((s, x) => s + x.retrato.cabecas, 0), 0)} animais.</p>
          <div className="tabela-rolagem curta"><table><thead><tr><th>Lote</th><th className="n">Cab.</th><th>Local</th><th className="n">Último peso kg</th><th>SISBOV</th></tr></thead><tbody>{mb.map((x) => <tr key={x.nome}><td>{x.nome}</td><td className="n">{x.retrato.cabecas}</td><td>{x.retrato.local ?? '—'}</td><td className="n">{num(x.retrato.ultimoPesoKg, 1)}</td><td>{dataBR(x.retrato.dataSisbov)}</td></tr>)}</tbody></table></div>
          <button type="button" className="btn" onClick={() => void gravarMb()}>Atualizar lotes</button></>}
        {resMb && <><p className="ok" role="status">{resMb.atualizados.length} lotes atualizados.</p>
          {!!resMb.repetidos.length && <p className="info">Há mais de um lote ativo com o mesmo nome, por isso não atualizei: {resMb.repetidos.join(', ')}.</p>}
          {!!resMb.novos.length && <><p className="info">{resMb.novos.length} {resMb.novos.length === 1 ? 'lote entra' : 'lotes entram'} com o plano da calculadora. <Link to="/lotes">Ver lotes</Link></p></>}</>}
      </section>
      <Inicio d={d} Arquivo={Arquivo} />
    </>
  );
}
