import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** códigos da fonte aberta SAP-icons */
const ICONES = {
  alert: '\ue053', cart: '\ue043', locked: '\ue153', 'shipping-status': '\ue0b3', 'money-bills': '\ue020', upload: '\ue12e',
  compra: '\ue0c3', fiori: '\ue11f', multbovinos: '\ue015', balanca: '\ue17a', acordo: '\ue07f', documento: '\ue172',
  calculadora: '\ue13b', cadastros: '\ue085', usuarios: '\ue082',
  filtro: '\ue076', colunas: '\ue0a6', exportar: '\ue034', avancar: '\ue066',
};
export const Icone = (p: { n: keyof typeof ICONES }) => <i className="icone" aria-hidden="true">{ICONES[p.n]}</i>;

/** Cartão da página inicial, como no portal Fiori. */
export function Bloco(p: { icone: keyof typeof ICONES; titulo: string; sub: string; valor?: string; un?: string; pe?: string; para?: string; site?: string }) {
  const dentro: ReactNode = <><b>{p.titulo}</b><small>{p.sub}</small><span className="valor"><i className="icone" aria-hidden="true">{ICONES[p.icone]}</i>{p.valor}{p.un && <sub>{p.un}</sub>}</span><span className="pe-bloco">{p.pe}</span></>;
  if (p.site) return <a className="bloco" href={p.site} target="_blank" rel="noreferrer">{dentro}</a>;
  return p.para ? <Link className="bloco" to={p.para}>{dentro}</Link> : <div className="bloco">{dentro}</div>;
}
