import { describe, expect, it } from 'vitest';
import { temVersaoNova } from './versao';

const pagina = (js: string, css: string) => `<script type="module" src="/assets/${js}.js"></script><link rel="stylesheet" href="/assets/${css}.css">`;
describe('aviso de versão nova', () => {
  it('avisa quando muda o programa ou só o visual', () => {
    expect(temVersaoNova(pagina('index-B', 'index-X'), pagina('index-A', 'index-X'))).toBe(true);
    expect(temVersaoNova(pagina('index-A', 'index-Y'), pagina('index-A', 'index-X'))).toBe(true);
  });
  it('não avisa na mesma versão, com partes carregadas depois, nem se a resposta não é o app', () => {
    expect(temVersaoNova(pagina('index-A', 'index-X'), pagina('index-A', 'index-X') + '<link href="/assets/pdf-1.js">')).toBe(false);
    expect(temVersaoNova('<h1>Entre na rede</h1>', pagina('index-A', 'index-X'))).toBe(false);
  });
});
