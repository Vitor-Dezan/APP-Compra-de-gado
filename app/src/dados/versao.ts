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
  await conferirCopia();
  location.reload();
}

/**
 * Quem atualiza nos segundos em que a publicação ainda se espalha pode guardar a página antiga
 * como se fosse a nova, e voltaria sempre para ela. Nesse caso joga fora a cópia offline: o
 * recarregamento baixa outra. Os lançamentos ficam em outro lugar e não são tocados.
 */
async function conferirCopia(): Promise<void> {
  try {
    const guardada = await caches.match('/index.html', { ignoreSearch: true });
    const r = await fetch(`/?versao=${Date.now()}`, { cache: 'no-store' });
    if (!guardada || !r.ok || !temVersaoNova(await r.text(), await guardada.text())) return;
    for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  } catch { /* sem internet: fica com a cópia que tem */ }
}
