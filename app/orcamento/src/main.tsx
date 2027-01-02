import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import '../../src/tema.css';
import '../../venda/src/venda.css';
import './orcamento.css';
import App from './App';
import { AvisoVersao } from '../../src/ui/AvisoVersao';

createRoot(document.getElementById('root')!).render(<StrictMode><App /><AvisoVersao /></StrictMode>);
