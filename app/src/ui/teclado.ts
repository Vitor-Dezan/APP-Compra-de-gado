/**
 * No iPhone o teclado só abre dentro do toque. Ao tocar para abrir a pesagem,
 * um campo provisório chama o teclado numérico e o campo do peso, que recebe o
 * foco logo depois, mantém o teclado aberto.
 */
export function abrirTecladoNumerico() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const i = document.createElement('input');
  i.inputMode = 'decimal';
  i.setAttribute('aria-hidden', 'true');
  i.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0';
  document.body.append(i);
  i.focus({ preventScroll: true });
  const tirar = () => i.remove();
  i.addEventListener('blur', tirar, { once: true });
  setTimeout(tirar, 2000);
}
