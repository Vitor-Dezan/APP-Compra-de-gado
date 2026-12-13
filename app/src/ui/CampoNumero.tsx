import { useEffect, useState } from 'react';
import { lerNumero, paraEdicao } from './formato';

/**
 * Campo numérico no formato brasileiro. Mostra "1.234,56", aceita vírgula ou
 * ponto e abre o teclado numérico no celular. `escala` = 100 para percentuais
 * guardados como fração (0,5 ↔ "50").
 */
export function CampoNumero(props: {
  valor: number | undefined;
  aoMudar: (n: number | undefined) => void;
  casas?: number;
  escala?: number;
  inteiro?: boolean;
  placeholder?: string;
  somenteLeitura?: boolean;
  id?: string;
  rotulo?: string;
  className?: string;
}) {
  const escala = props.escala ?? 1;
  const casas = props.inteiro ? 0 : (props.casas ?? 2);
  const externo = props.valor == null ? undefined : props.valor * escala;
  const [texto, setTexto] = useState(paraEdicao(externo, casas));
  const [focado, setFocado] = useState(false);

  useEffect(() => {
    if (!focado) setTexto(paraEdicao(externo, casas));
  }, [externo, casas, focado]);

  return (
    <input
      id={props.id}
      aria-label={props.rotulo}
      className={'num ' + (props.className ?? '')}
      inputMode={props.inteiro ? 'numeric' : 'decimal'}
      value={texto}
      placeholder={props.placeholder}
      readOnly={props.somenteLeitura}
      onFocus={() => setFocado(true)}
      onChange={(e) => {
        setTexto(e.target.value);
        const n = lerNumero(e.target.value);
        props.aoMudar(n == null ? undefined : (props.inteiro ? Math.round(n) : n) / escala);
      }}
      onBlur={() => {
        setFocado(false);
        setTexto(paraEdicao(externo, casas));
      }}
    />
  );
}
