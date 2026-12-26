import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { banco } from '../dados/banco-local';
import { criarFornecedor } from '../dados/cadastros';
import { errosDe } from '../dados/compra';
import { useUsuario } from '../dados/sessao';
import { buscarCotacoes } from '../dominio/compra/cotacao';
import type { Cotacao, ParceiroBP } from '../dominio/compra/tipos';
import { nomeFazenda } from '../dominio/precificacao/motor';
import { brl, dataBR, num } from '../ui/formato';

const MOSTRAR = 5;

/** Oportunidade nova: acha o cálculo salvo na calculadora pelo nome do fornecedor. */
export function BuscarCalculo(p: { aoEscolher: (c: Cotacao) => void }) {
  const [busca, setBusca] = useState('');
  const cotacoes = useLiveQuery(() => banco.cotacoes.toArray(), []);
  if (!cotacoes) return null;
  const achadas = buscarCotacoes(cotacoes, busca, (id) => nomeFazenda(id as Cotacao['fazendaId']));
  return (
    <section className="painel">
      <h3>Buscar a base de cálculo</h3>
      <p className="sub">Escolha o cálculo salvo na calculadora: fornecedor, fazenda, B3, distância, comissão e a linha já vêm preenchidos.</p>
      <input className="busca" type="search" value={busca} placeholder="Nome do fornecedor" aria-label="Buscar cálculo pelo fornecedor" onChange={(e) => setBusca(e.target.value)} />
      {achadas.length ? (
        <ul className="lista-calculos">
          {achadas.slice(0, MOSTRAR).map((c) => (
            <li key={c.id}>
              <span className="duplo forte">
                <span>{c.fornecedorNome ?? 'Sem fornecedor'}{c.fornecedorBP && ` · BP ${c.fornecedorBP}`}</span>
                <small>{dataBR(c.criadoEm)} · {nomeFazenda(c.fazendaId)} · {c.categoria} · {num(c.arroba)} @{c.quantidade ? ` · ${c.quantidade} cab.` : ''}</small>
              </span>
              <b>{brl(c.valorMaximo)}<small>/@ máx.</small></b>
              <button type="button" className="btn-sec" onClick={() => p.aoEscolher(c)}>Usar</button>
            </li>
          ))}
        </ul>
      ) : <p className="sub">{busca ? 'Nenhum cálculo com este nome.' : 'Nenhum cálculo salvo esperando oportunidade.'} <Link to="/calculadora">Abrir a calculadora</Link></p>}
      {achadas.length > MOSTRAR && <p className="sub">Mais {achadas.length - MOSTRAR}. Digite o nome para achar.</p>}
    </section>
  );
}

/** Cadastro rápido do fornecedor com o nº BP, sem sair da oportunidade. */
export function NovoFornecedor(p: { nome?: string; aoCriar: (b: ParceiroBP) => void; aoCancelar: () => void }) {
  const u = useUsuario();
  const [nome, setNome] = useState(p.nome ?? '');
  const [numeroBP, setNumeroBP] = useState('');
  const [doc, setDoc] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  async function criar() {
    try { p.aoCriar(await criarFornecedor(banco, u, { numeroBP, nome, cpfCnpj: doc })); } catch (x) { setErros(errosDe(x)); }
  }
  return (
    <section className="painel">
      <h3>Cadastrar fornecedor</h3>
      <p className="sub">{p.nome ? `${p.nome} ainda não tem BP no app. ` : ''}Use o número do BP que está no SAP.</p>
      <div className="grade-campos">
        <label>Nº BP<input inputMode="numeric" value={numeroBP} onChange={(e) => setNumeroBP(e.target.value)} /></label>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>CPF ou CNPJ (opcional)<input inputMode="numeric" value={doc} onChange={(e) => setDoc(e.target.value)} /></label>
      </div>
      {erros.length > 0 && <ul className="erros" role="alert">{erros.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div className="botoes">
        <button type="button" className="btn" onClick={() => void criar()}>Cadastrar fornecedor</button>
        <button type="button" className="btn-sec" onClick={p.aoCancelar}>Cancelar</button>
      </div>
    </section>
  );
}
