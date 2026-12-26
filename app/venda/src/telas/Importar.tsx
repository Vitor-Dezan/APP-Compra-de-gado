import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { banco } from '../../../src/dados/banco-local';
import { errosDe } from '../../../src/dados/compra';
import { useUsuario } from '../../../src/dados/sessao';
import { aplicarMultbovinos, importarPlanilha, type ResultadoMultbovinos } from '../../../src/dados/venda';
import { lerPlanilha, type Importacao } from '../../../src/dominio/venda/planilha';
import type { Lote } from '../../../src/dominio/venda/plataforma';
import { lerExcel } from '../../../src/integracoes/ler-excel';
import { animaisDoRelatorio, CAMPOS_MULTBOVINOS, resumirLotes, type CampoSisbov, type LoteMultbovinos } from '../../../src/integracoes/multbovinos-lotes';
import { dataBR, num } from '../../../src/ui/formato';
import { FAZENDAS_VENDA } from '../../../src/dominio/venda/plataforma';
import type { DadosVenda } from '../dados';
import { Erros, Escolha, Titulo } from '../ui';

function Arquivo(p: { texto: string; aoLer: (f: File) => Promise<void> }) {
  const [lendo, setLendo] = useState(false);
  return <label className="btn arquivo">{lendo ? 'Lendo…' : p.texto}<input type="file" accept=".xlsx" disabled={lendo} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setLendo(true); await p.aoLer(f); setLendo(false); }} /></label>;
}

export default function Importar({ d }: { d: DadosVenda }) {
  const u = useUsuario();
  const ir = useNavigate();
  const [imp, setImp] = useState<Importacao>();
  const [erroP, setErroP] = useState<string[]>([]);
  const [avisoP, setAvisoP] = useState('');
  const [sisbov, setSisbov] = useState<CampoSisbov>('Data Identificação SISBOV');
  const [mb, setMb] = useState<LoteMultbovinos[]>();
  const [resMb, setResMb] = useState<ResultadoMultbovinos>();
  const [erroM, setErroM] = useState<string[]>([]);

  async function lerPlan(f: File) {
    setErroP([]); setAvisoP(''); setImp(undefined);
    try {
      const r = lerPlanilha(await lerExcel(f));
      if (!r.posicoes.length && !r.travas.length && !r.lotes.length) throw new Error('Não achei as abas Compras de Gado, BOI FIXADO nem Planejamento e execução neste arquivo.');
      setImp(r);
    } catch (x) { setErroP(errosDe(x)); }
  }
  async function gravarPlan() {
    try {
      const r = await importarPlanilha(banco, u, imp!);
      setAvisoP(`${r.novos} registros novos, ${r.atualizados} atualizados${r.mantidos ? ` e ${r.mantidos} mantidos como foram alterados aqui` : ''}.`);
      setImp(undefined);
    } catch (x) { setErroP(errosDe(x)); }
  }
  async function lerMb(f: File) {
    setErroM([]); setResMb(undefined); setMb(undefined);
    try { setMb(resumirLotes(animaisDoRelatorio(await lerExcel(f), sisbov), d.hoje)); } catch (x) { setErroM(errosDe(x)); }
  }
  async function gravarMb() {
    try { setResMb(await aplicarMultbovinos(banco, u, mb!)); setMb(undefined); } catch (x) { setErroM(errosDe(x)); }
  }
  function cadastrar(m: LoteMultbovinos) {
    const r = m.retrato;
    const fazenda = FAZENDAS_VENDA.find((f) => (m.propriedade ?? '').toLowerCase().includes(f === 'JB' ? 'jotabasso' : f.toLowerCase())) ?? 'Verde';
    const lote: Partial<Lote> = { nome: m.nome, fazenda, sexo: m.sexo || 'Macho', raca: m.raca, cabecas: r.cabecas, baia: r.local, engordaData: r.dataUltimoPeso ?? r.dataEntrada, engordaPesoKg: r.ultimoPesoKg ?? r.pesoInicialKg, dataSisbov: r.semSisbov ? undefined : r.dataSisbov, multbovinos: r };
    ir('/lotes/novo', { state: { lote } });
  }

  return (
    <>
      <Titulo titulo="Importar dados" sub="Os arquivos são lidos no seu computador. Só os dados das tabelas são gravados." />
      <section className="painel">
        <h2>Lotes do Multbovinos</h2>
        <p className="sub">Atualiza cabeças, local, peso e SISBOV de cada lote finalidade.</p>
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
          {!!resMb.novos.length && <><h3>Ainda sem planejamento</h3><ul className="lista-ligada">{resMb.novos.map((x) => <li key={x.nome}><b>{x.nome}</b><span>{x.retrato.cabecas} cab. · {x.retrato.local ?? 'sem local'}</span><button type="button" className="link" onClick={() => cadastrar(x)}>Criar lote</button></li>)}</ul></>}</>}
      </section>
      <section className="painel">
        <h2>Planilha de planejamento</h2>
        <p className="sub">Lê as abas Compras de Gado, BOI FIXADO e Planejamento e execução. Pode importar de novo: atualiza sem duplicar e respeita o que já foi alterado aqui.</p>
        <Arquivo texto="Escolher planilha" aoLer={lerPlan} />
        <Erros e={erroP} />
        {avisoP && <p className="ok" role="status">{avisoP}</p>}
        {imp && <><p className="info">Encontrei {imp.posicoes.length} compras, {imp.travas.length} travas e {imp.lotes.length} lotes.</p>
          {!!imp.ignoradas.length && <details><summary>{imp.ignoradas.length} linhas ficaram de fora</summary><ul>{imp.ignoradas.map((x, i) => <li key={i}>{x.aba}: {x.linha || 'linha sem nome'} ({x.motivo})</li>)}</ul></details>}
          <div className="acoes-rodape"><button type="button" className="btn" onClick={() => void gravarPlan()}>Importar tudo</button><button type="button" className="btn-sec" onClick={() => setImp(undefined)}>Cancelar</button></div></>}
      </section>
    </>
  );
}
