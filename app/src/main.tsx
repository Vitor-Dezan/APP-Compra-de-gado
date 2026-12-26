import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './tema.css';
import './compra.css';
import App from './App.tsx';
import { pedirArmazenamentoPersistente } from './dados/banco-local';
import { AvisoVersao } from './ui/AvisoVersao';

// no iPhone, pede para o Safari não apagar os dados offline
void pedirArmazenamentoPersistente();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <AvisoVersao />
  </StrictMode>,
);
