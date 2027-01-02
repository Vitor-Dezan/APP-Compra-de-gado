import { useState } from 'react';
import { Link } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { gravarRebanho } from '../../../src/dados/orcamento';
import { aplicarMultbovinos, gravarEmbarques, type ResultadoMultbovinos } from '../../../src/dados/venda';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { acertosDoRelatorio, animaisDoRelatorio, CAMPOS_EMBARQUE, CAMPOS_MULTBOVINOS, resumirEmbarques, resumirLotes, type CampoSisbov, type LoteMultbovinos } from '../../../src/integracoes/multbovinos-lotes';
import { rebanhoDoRelatorio, type RebanhoMes } from '../../../src/dominio/orcamento/rebanho';
import type { Embarque } from '../../../src/dominio/venda/plataforma';
import { dataBR, num } from '../../../src/ui/formato';
import { URL_ORCAMENTO, type DadosVenda } from '../dados';
import { Erros, Escolha, Titulo } from '../ui';
import { Frigorificos } from './Frigorificos';
import { Inicio } from './Inicio';
import { SituacaoRobo } from './Robo';

function Arquivo(p: { texto: string; aoLer: (f: File, outros: File[]) => Promise<void>; varios?: boolean; tipos?: string }) {
  const [lendo, setLendo] = useState(false);
  return <label className="btn arquivo">{lendo ? 'Lendo…' : p.texto}<input type="file" accept={p.tipos ?? '.xlsx'} multiple={p.varios} disabled={lendo} onChange={async (e) => { const [f, ...outros] = [...(e.target.files ?? [])]; e.target.value = ''; if (!f) return; setLendo(true); await p.aoLer(f, outros); setLendo(false); }} /></label>;
}

export default function Importar({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const [sisbov, setSisbov] = useState<CampoSisbov>('Data Certificação SISBOV');
  const [mb, setMb] = useState<LoteMultbovinos[]>();
  const [resMb, setResMb] = useState<ResultadoMultbovinos>();
  const [emb, setEmb] = useState<Embarque[]>();
  const [resEmb, setResEmb] = useState<number>();
  const [reb, setReb] = useState<RebanhoMes[]>();
  const [resReb, setResReb] = useState<number>();
  const [erroM, setErroM] = useState<string[]>([]);

  async function lerMb(f: File, outros: File[]) {
    setErroM([]); setResMb(undefined); setMb(undefined); setEmb(undefined); setResEmb(undefined); setReb(undefined); setResReb(undefined);
    try {
      // o acerto vem em outro relatório, um por fazenda, e casa com o embarque pelo SISBOV
      const lidos = await Promise.all([f, ...outros].map(async (x) => { const abas = await lerExcel(x); return { abas, acertos: acertosDoRelatorio(abas) }; }));
      const rebanho = lidos.length === 1 && rebanhoDoRelatorio(lidos[0].abas);
      if (rebanho) { setReb(rebanho); return; }
      const dosAnimais = lidos.filter((x) => !x.acertos);
      if (!dosAnimais.length) throw new Error('Este é o relatório do acerto. Escolha junto com ele o relatório dos embarques.');
      if (dosAnimais.length > 1) throw new Error('Escolha um relatório de animais por vez. Só o do acerto vai junto com o dos embarques.');
      const acertos = new Map(lidos.flatMap((x) => [...(x.acertos ?? [])]));
      const animais = animaisDoRelatorio(dosAnimais[0].abas, sisbov);
      // relatório dos vendidos: vira embarque, não mexe nos lotes da fazenda
      if (animais.some((a) => a.dataVenda)) setEmb(resumirEmbarques(animais, acertos)); else setMb(resumirLotes(animais, d.hoje));
    } catch (x) { setErroM(errosDe(x)); }
  }
  async function gravarMb() {
    try { setResMb(await aplicarMultbovinos(banco, u, mb!)); setMb(undefined); } catch (x) { setErroM(errosDe(x)); }
  }

  async function gravarReb() {
    try { setResReb(await gravarRebanho(banco, u, reb!)); setReb(undefined); } catch (x) { setErroM(errosDe(x)); }
  }
  async function gravarEmb() {
    try { setResEmb(await gravarEmbarques(banco, u, emb!)); setEmb(undefined); } catch (x) { setErroM(errosDe(x)); }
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
          <li>Para os embarques, gere outro arquivo: marque também {CAMPOS_EMBARQUE.join(', ')} e, em Filtros, inclua a situação Inativo e o período de venda.</li>
          <li>Para o acerto, abra Relatório Venda de Animais, escolha Analítico e Arquivo Excel, e envie junto com o arquivo dos embarques.</li>
        </ol>
        <div className="linha-pedido">
          <Escolha r="A noventena conta a partir de" v={sisbov} m={(v) => setSisbov(v as CampoSisbov)} op={[{ id: 'Data Identificação SISBOV', nome: 'Data Identificação SISBOV' }, { id: 'Data Certificação SISBOV', nome: 'Data Certificação SISBOV' }]} />
          <Arquivo texto="Escolher relatório" varios aoLer={lerMb} />
        </div>
        <Erros e={erroM} />
        {mb && <><p className="info">{mb.length} lotes, {num(mb.reduce((s, x) => s + x.retrato.cabecas, 0), 0)} animais.</p>
          <div className="tabela-rolagem curta"><table><thead><tr><th>Lote</th><th className="n">Cab.</th><th>Local</th><th className="n">Último peso kg</th><th>SISBOV</th></tr></thead><tbody>{mb.map((x) => <tr key={x.nome}><td>{x.nome}</td><td className="n">{x.retrato.cabecas}</td><td>{x.retrato.local ?? '—'}</td><td className="n">{num(x.retrato.ultimoPesoKg, 1)}</td><td>{dataBR(x.retrato.dataSisbov)}</td></tr>)}</tbody></table></div>
          <button type="button" className="btn" onClick={() => void gravarMb()}>Atualizar lotes</button></>}
        {emb && <><p className="info">{emb.length} embarques, {num(emb.reduce((s, x) => s + x.cabecas, 0), 0)} animais vendidos.</p>
          <p className="sub">{num(emb.reduce((s, x) => s + (x.acerto?.animais ?? 0), 0), 0)} com o acerto do frigorífico.</p>
          <button type="button" className="btn" onClick={() => void gravarEmb()}>Gravar embarques</button></>}
        {reb && <><p className="info">Rebanho de {new Set(reb.map((x) => x.mes)).size} meses para o orçamento.</p>
          <button type="button" className="btn" onClick={() => void gravarReb()}>Gravar rebanho</button></>}
        {resReb != null && <p className="ok" role="status">Rebanho gravado.{URL_ORCAMENTO && <> <a href={URL_ORCAMENTO}>Ver orçamento</a></>}</p>}
        {resEmb != null && <p className="ok" role="status">{resEmb} embarques gravados. <Link to="/lotes">Ver embarcados</Link></p>}
        {resMb && <><p className="ok" role="status">{resMb.atualizados.length} lotes atualizados.</p>
          {!!resMb.repetidos.length && <p className="info">Há mais de um lote ativo com o mesmo nome, por isso não atualizei: {resMb.repetidos.join(', ')}.</p>}
          {!!resMb.novos.length && <><p className="info">{resMb.novos.length} {resMb.novos.length === 1 ? 'lote entra' : 'lotes entram'} com o plano da calculadora. <Link to="/lotes">Ver lotes</Link></p></>}</>}
      </section>
      <Frigorificos d={d} Arquivo={Arquivo} />
      <Inicio d={d} Arquivo={Arquivo} />
    </>
  );
}
