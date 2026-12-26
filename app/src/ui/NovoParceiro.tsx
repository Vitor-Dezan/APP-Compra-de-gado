import { useState } from 'react';
import { banco } from '../dados/banco-local';
import { criarParceiro } from '../dados/cadastros';
import { errosDe } from '../dados/compra';
import { useUsuario } from '../dados/sessao';
import type { ParceiroBP } from '../dominio/compra/tipos';

/** Cadastro rápido de fornecedor ou frigorífico com o nº BP, sem sair da tela. */
export function NovoParceiro(p: { tipo?: 'fornecedor' | 'frigorifico'; nome?: string; aoCriar: (b: ParceiroBP) => void; aoCancelar: () => void }) {
  const u = useUsuario();
  const tipo = p.tipo ?? 'fornecedor';
  const rotulo = tipo === 'fornecedor' ? 'fornecedor' : 'frigorífico';
  const [nome, setNome] = useState(p.nome ?? '');
  const [numeroBP, setNumeroBP] = useState('');
  const [doc, setDoc] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  async function criar() {
    try { p.aoCriar(await criarParceiro(banco, u, { numeroBP, nome, cpfCnpj: doc }, tipo)); } catch (x) { setErros(errosDe(x)); }
  }
  return (
    <section className="painel">
      <h3>Cadastrar {rotulo}</h3>
      <p className="sub">{p.nome ? `${p.nome} ainda não tem BP no app. ` : ''}Use o número do BP que está no SAP.</p>
      <div className="grade-campos">
        <label>Nº BP<input inputMode="numeric" value={numeroBP} onChange={(e) => setNumeroBP(e.target.value)} /></label>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>{tipo === 'fornecedor' ? 'CPF ou CNPJ' : 'CNPJ'} (opcional)<input inputMode="numeric" value={doc} onChange={(e) => setDoc(e.target.value)} /></label>
      </div>
      {erros.length > 0 && <ul className="erros" role="alert">{erros.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div className="botoes">
        <button type="button" className="btn" onClick={() => void criar()}>Cadastrar {rotulo}</button>
        <button type="button" className="btn-sec" onClick={p.aoCancelar}>Cancelar</button>
      </div>
    </section>
  );
}
