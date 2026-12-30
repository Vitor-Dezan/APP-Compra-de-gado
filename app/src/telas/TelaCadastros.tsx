import { useState } from 'react';
import { banco } from '../dados/banco-local';
import { criarCondicaoPendente, importarBPs, importarCondicoes } from '../dados/cadastros';
import { useUsuario } from '../dados/sessao';
import { podeMexer } from '../dominio/acessos';
import {
  COLUNAS_MODELO_BP,
  COLUNAS_MODELO_CONDICAO,
  lerPlanilhaBP,
  lerPlanilhaCondicoes,
  modeloCSV,
} from '../dominio/compra/importar-cadastros';
import type { CondicaoPagamento, ParceiroBP } from '../dominio/compra/tipos';
import { useCadastros } from '../ui/cadastros';
import { NovoParceiro } from '../ui/NovoParceiro';
import { dataHoraBR } from '../ui/formato';
import { TabelaPaginada, type Coluna } from '../ui/TabelaPaginada';
import { LocaisRecepcao } from './LocaisRecepcao';

const ROTULO_TIPO = { fornecedor: 'Fornecedor', corretor: 'Corretor', transportador: 'Transportador', frigorifico: 'Frigorífico' };

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Cadastros do SAP: BPs (fornecedor, corretor, transportador, frigorífico) com dados
 * bancários e testemunhas, e condições de pagamento. Enquanto não há
 * integração, entram por planilha exportada do SAP.
 */
export default function TelaCadastros() {
  const u = useUsuario();
  const cad = useCadastros();
  const pode = podeMexer(u, 'cadastros');
  const [msg, setMsg] = useState<{ ok?: string; erros?: string[] }>({});
  const [novoFrigorifico, setNovoFrigorifico] = useState(false);
  const [novaCond, setNovaCond] = useState({ descricao: '', dias: '' });

  async function lerBPs(f?: File) {
    if (!f) return;
    const r = lerPlanilhaBP(await f.text());
    if (!r.registros.length) return setMsg({ erros: ['Nenhum BP lido em ' + f.name + '.', ...r.erros] });
    const t = await importarBPs(banco, r.registros);
    setMsg({ ok: `${f.name}: ${t.novos} BPs novos, ${t.atualizados} atualizados.`, erros: r.erros });
  }

  async function lerCondicoes(f?: File) {
    if (!f) return;
    const r = lerPlanilhaCondicoes(await f.text());
    if (!r.registros.length) return setMsg({ erros: ['Nenhuma condição lida em ' + f.name + '.', ...r.erros] });
    const n = await importarCondicoes(banco, r.registros);
    setMsg({ ok: `${f.name}: ${n} condições de pagamento importadas.`, erros: r.erros });
  }

  async function criarCondicao() {
    const dias = novaCond.dias.split(/[^\d]+/).filter(Boolean).map(Number);
    if (!novaCond.descricao.trim()) return setMsg({ erros: ['Informe a descrição da condição.'] });
    const c = await criarCondicaoPendente(banco, novaCond.descricao, dias);
    setNovaCond({ descricao: '', dias: '' });
    setMsg({ ok: `Condição "${c.descricao}" criada, aguardando cadastro no SAP.` });
  }

  const colunasBP: Coluna<ParceiroBP>[] = [
    { id: 'bp', titulo: 'Nº BP', texto: (p) => p.numeroBP, numero: true },
    { id: 'nome', titulo: 'Nome', texto: (p) => p.nome },
    { id: 'tipo', titulo: 'Tipo', texto: (p) => p.tipos.map((t) => ROTULO_TIPO[t]).join(', ') },
    { id: 'doc', titulo: 'CPF/CNPJ', texto: (p) => p.cpfCnpj ?? '' },
    { id: 'banco', titulo: 'Banco', texto: (p) => (p.banco ? `${p.banco.banco} · ag. ${p.banco.agencia} · cc ${p.banco.conta}` : 'sem dados bancários') },
    { id: 'uf', titulo: 'UF', texto: (p) => p.uf ?? '', visivel: false },
    { id: 'testemunhas', titulo: 'Testemunhas', texto: (p) => [p.testemunha1?.nome, p.testemunha2?.nome].filter(Boolean).join(', '), visivel: false },
    { id: 'atualizado', titulo: 'Atualizado em', texto: (p) => dataHoraBR(p.atualizadoEm), visivel: false },
  ];
  const colunasCond: Coluna<CondicaoPagamento>[] = [
    { id: 'desc', titulo: 'Descrição', texto: (c) => c.descricao },
    { id: 'dias', titulo: 'Dias das parcelas', texto: (c) => c.parcelasDias.join(' / ') },
    { id: 'origem', titulo: 'Origem', texto: (c) => (c.origem === 'sap' ? 'SAP' : 'Pendente no SAP') },
  ];

  return (
    <div className="tela-oportunidade">
      <section className="painel">
        <h2>Cadastros</h2>
        <p className="sub">
          BPs (fornecedor, corretor, transportador, frigorífico), dados bancários, testemunhas e condições de pagamento vêm do SAP.
          Enquanto não há integração, exporte a planilha do SAP, salve como CSV (separado por ponto e vírgula) e importe aqui.
          O mesmo BP importado de novo é atualizado.
        </p>
        {msg.ok && <p className="ok" role="status">{msg.ok}</p>}
        {!!msg.erros?.length && <ul className="erros" role="alert">{msg.erros.map((e) => <li key={e}>{e}</li>)}</ul>}
      </section>

      <LocaisRecepcao />

      <section className="painel">
        <div className="titulo-acoes">
          <h3>Parceiros (BP)</h3>
          <div className="botoes">
            <button className="btn-sec" onClick={() => baixar('modelo-bps-sap.csv', modeloCSV(COLUNAS_MODELO_BP, [
              ['114', 'NOME DO FORNECEDOR', '000.000.000-00', 'Fornecedor', 'Fazenda Exemplo', 'Cuiabá', 'MT', 'BANCO DO BRASIL', '0000-0', '00000-0', 'NOME DO FORNECEDOR', '000.000.000-00', 'NOME TESTEMUNHA 1', '000.000.000-00', 'T1', 'NOME TESTEMUNHA 2', '000.000.000-00', 'T2'],
              ['1113', 'NOME DO CORRETOR', '000.000.000-00', 'Corretor', '', '', 'MS', 'SICREDI', '0000', '00000-0', 'NOME DO CORRETOR', '000.000.000-00', '', '', '', '', '', ''],
              ['2000', 'NOME DO FRIGORÍFICO - CIDADE', '00.000.000/0000-00', 'Frigorífico', '', '', 'MS', '', '', '', '', '', '', '', '', '', '', ''],
            ]))}>Baixar modelo</button>
            {pode && <button className="btn-sec" onClick={() => setNovoFrigorifico(true)}>Cadastrar frigorífico</button>}
            {pode && (
              <label className="btn arquivo">
                Importar planilha de BPs
                <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => { void lerBPs(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}
          </div>
        </div>
        {novoFrigorifico && <NovoParceiro tipo="frigorifico" aoCancelar={() => setNovoFrigorifico(false)} aoCriar={(b) => { setNovoFrigorifico(false); setMsg({ ok: `Frigorífico ${b.numeroBP} – ${b.nome} cadastrado.` }); }} />}
        <TabelaPaginada
          linhas={cad.parceiros}
          colunas={colunasBP}
          chave={(p) => p.numeroBP}
          nomeExportacao="bps"
          buscaPlaceholder="Nº BP, nome, CPF/CNPJ"
          vazio="Nenhum BP. Importe a planilha do SAP."
        />
      </section>

      <section className="painel">
        <div className="titulo-acoes">
          <h3>Condições de pagamento</h3>
          <div className="botoes">
            <button className="btn-sec" onClick={() => baixar('modelo-condicoes-sap.csv', modeloCSV(COLUNAS_MODELO_CONDICAO, [
              ['1', 'À VISTA', '0'], ['2', '30 DIAS', '30'], ['3', '30/60 DIAS', '30/60'],
            ]))}>Baixar modelo</button>
            {pode && (
              <label className="btn arquivo">
                Importar condições
                <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => { void lerCondicoes(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}
          </div>
        </div>
        <TabelaPaginada
          linhas={cad.condicoes}
          colunas={colunasCond}
          chave={(c) => c.codigo}
          nomeExportacao="condicoes-pagamento"
          buscaPlaceholder="Descrição"
          vazio="Nenhuma condição de pagamento."
        />
        {pode && (
          <details className="importar">
            <summary>Nova condição que ainda não existe no SAP</summary>
            <p className="sub">Fica marcada como "Pendente no SAP" até a importação trazer a oficial.</p>
            <div className="grade-campos">
              <label>
                Descrição
                <input value={novaCond.descricao} placeholder="Ex.: 30/60/90 DIAS" onChange={(e) => setNovaCond({ ...novaCond, descricao: e.target.value })} />
              </label>
              <label>
                Dias das parcelas
                <input value={novaCond.dias} inputMode="numeric" placeholder="Ex.: 30/60/90 (0 = à vista)" onChange={(e) => setNovaCond({ ...novaCond, dias: e.target.value })} />
              </label>
              <div><button className="btn-sec" onClick={criarCondicao}>Criar condição</button></div>
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
