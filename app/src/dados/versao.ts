/** Descobre se foi publicada uma versão nova do app e troca para ela. */

/** A página publicada usa algum arquivo que a página aberta não tem? (o nome muda a cada versão) */
export function temVersaoNova(publicada: string, aberta: string): boolean {
  const arquivos = publicada.match(/assets\/[\w.-]+\.(?:js|css)/g) ?? [];
  return arquivos.some((a) => !aberta.includes(a));
}

/** Sem internet, ou se vier outra coisa no lugar do app, responde "não". */
export async function conferirVersao(): Promise<boolean> {
  try {
    // o endereço diferente pula a cópia offline e vai direto ao site
    const r = await fetch(`/?versao=${Date.now()}`, { cache: 'no-store' });
    return r.ok && temVersaoNova(await r.text(), document.head.innerHTML);
  } catch {
    return false;
  }
}

/** Baixa a cópia offline nova antes de recarregar; senão a tela antiga voltaria. */
export async function atualizarApp(): Promise<void> {
  const sw = navigator.serviceWorker;
  const reg = await sw?.getRegistration().catch(() => undefined);
  if (sw && reg) {
    await reg.update().catch(() => {});
    const novo = reg.installing ?? reg.waiting;
    if (novo) await new Promise<void>((pronto) => {
      const ver = () => { if (novo.state === 'activated' || novo.state === 'redundant') pronto(); };
      novo.addEventListener('statechange', ver);
      ver();
      setTimeout(pronto, 20000);
    });
  }
  location.reload();
}
