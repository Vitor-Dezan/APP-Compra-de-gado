import { useMemo, useState } from 'react';
import { BASE_PADRAO, calcular, FAZENDAS, regraDe } from './dominio/precificacao/motor';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** aceita "345,50", "1.234,56" e "345.50" */
function lerNumero(s: string): number {
  const t = s.trim().replace(/\s/g, '');
  if (!t) return NaN;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
}

const MODULOS = [
  { nome: 'Oportunidade de compra', fase: 2 },
  { nome: 'Mapa de pesagem (offline)', fase: 3 },
  { nome: 'Negociação', fase: 4 },
  { nome: 'GTA de compra', fase: 5 },
  { nome: 'Desembarque (offline)', fase: 6 },
  { nome: 'Pedido SAP e relatório', fase: 7 },
];

function ConferirCalculadora() {
  const [fazenda, setFazenda] = useState('Verde');
  const [raca, setRaca] = useState('Nelore');
  const [sexo, setSexo] = useState('Macho inteiro');
  const [arroba, setArroba] = useState('12');
  const [b3, setB3] = useState('345,50');
  const [comissao, setComissao] = useState('0');
  const [km, setKm] = useState('0');
  const [cab, setCab] = useState('');

  const categoria = regraDe(raca, sexo);
  const r = useMemo(() => {
    const a = lerNumero(arroba);
    const p = lerNumero(b3);
    if (!categoria || !(a > 0) || !(p > 0)) return null;
    return calcular(BASE_PADRAO, {
      fazenda,
      regra: categoria,
      arroba: a,
      b3: p,
      agio: BASE_PADRAO.racas[raca]?.agio ?? 0,
      comissao: lerNumero(comissao) || 0,
      km: lerNumero(km) || 0,
      cab: lerNumero(cab) || 0,
    });
  }, [fazenda, raca, sexo, arroba, b3, comissao, km, cab, categoria]);

  return (
    <section className="painel">
      <h2>Conferir o motor de preço</h2>
      <p className="sub">
        Mesmo cálculo da calculadora Formação de Preço 2027. Compare o valor máximo com a calculadora atual.
      </p>
      <label>
        Fazenda
        <select value={fazenda} onChange={(e) => setFazenda(e.target.value)}>
          {FAZENDAS.map((f) => (
            <option key={f.id} value={f.id}>{f.nome}</option>
          ))}
        </select>
      </label>
      <div className="linha2">
        <label>
          Raça
          <select value={raca} onChange={(e) => setRaca(e.target.value)}>
            <option>Nelore</option>
            <option>Cruzado</option>
            <option>Angus</option>
          </select>
        </label>
        <label>
          Sexo
          <select value={sexo} onChange={(e) => setSexo(e.target.value)}>
            <option>Macho inteiro</option>
            <option>Macho castrado</option>
            <option>Fêmea</option>
          </select>
        </label>
      </div>
      <div className="linha2">
        <label>
          @ de compra (peso ÷ 30)
          <input inputMode="decimal" value={arroba} onChange={(e) => setArroba(e.target.value)} />
        </label>
        <label>
          B3 (R$/@)
          <input inputMode="decimal" value={b3} onChange={(e) => setB3(e.target.value)} />
        </label>
      </div>
      <div className="linha3">
        <label>
          Comissão R$/@
          <input inputMode="decimal" value={comissao} onChange={(e) => setComissao(e.target.value)} />
        </label>
        <label>
          Distância km
          <input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} />
        </label>
        <label>
          Cab./carreta
          <input inputMode="numeric" value={cab} onChange={(e) => setCab(e.target.value)} />
        </label>
      </div>

      <div className="resultado">
        <div className="rotulo">Valor máximo a pagar · {categoria ?? '—'}</div>
        {r ? (
          <>
            <div className="valor">{brl.format(r.valorMax)}<small>/@</small></div>
            <ul>
              <li><span>Valor por cabeça</span><span>{brl.format(r.valorCab)}</span></li>
              <li><span>Meta de margem</span><span>{num2.format(r.margem * 100)}%</span></li>
              <li><span>Dias na fazenda</span><span>{r.dias}</span></li>
              <li><span>@ de abate</span><span>{num2.format(r.arrobaAbate)}</span></li>
              <li><span>Frete por @</span><span>{brl.format(r.fretePorArroba)}</span></li>
              <li><span>Desempenho</span><span className="fonte">{r.fonteDesempenho}</span></li>
            </ul>
          </>
        ) : (
          <div className="vazio">Informe a @ e o preço da B3.</div>
        )}
      </div>
    </section>
  );
}

export default function App() {
  return (
    <div className="app">
      <header>
        <strong>Pecuária Jotabasso</strong>
        <span>Compra de Gado</span>
      </header>
      <main>
        <ConferirCalculadora />
        <section className="painel">
          <h2>Módulos</h2>
          <ul className="modulos">
            <li className="pronto"><span>Modelo de dados e motor de cálculo</span><em>Fase 1 · pronto</em></li>
            {MODULOS.map((m) => (
              <li key={m.nome}><span>{m.nome}</span><em>Fase {m.fase}</em></li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
