(() => {
  const footer = document.createElement('footer');
  footer.style.cssText = 'max-width:970px;margin:0 auto;padding:0 16px 28px;color:#415e61';
  footer.innerHTML = '<details class="card"><summary>Als App installieren</summary><p>iPhone / iPad: Öffne diese Seite in Safari. Tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“.</p><p>Android: Öffne das Menü in Chrome und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.</p><button id="pwa-install" type="button" class="primary" hidden>App installieren</button><p id="pwa-status" role="status">Für die erste Nutzung brauchst du Internet. Dein Lernfortschritt bleibt auf diesem Gerät.</p></details>';
  document.body.append(footer);
  const status = document.getElementById('pwa-status');
  const button = document.getElementById('pwa-install');
  let prompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); prompt = event; button.hidden = false;
  });
  button.addEventListener('click', async () => {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    prompt = undefined; button.hidden = true;
  });
  window.addEventListener('appinstalled', () => { button.hidden = true; prompt = undefined; });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        status.textContent = 'Bereit für unterwegs: Lektionen, Bilder und Quiz sind jetzt auch ohne Internet verfügbar. Dein Fortschritt bleibt auf diesem Gerät.';
      })
      .catch(() => {
        status.textContent = 'Der Offline-Modus konnte nicht vorbereitet werden. Öffne die Seite mit Internet erneut. Dein Lernfortschritt bleibt auf diesem Gerät.';
      });
  }
})();
