// Instalação como app (PWA).
// Chrome/Edge/Android disparam "beforeinstallprompt": guardamos o evento para
// abrir o diálogo de instalação quando o usuário tocar no botão.
// iPhone/iPad não têm esse evento: lá a instalação é pelo menu Compartilhar.

let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export function setupInstall() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function installState() {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return {
    installed: standalone,
    canPrompt: !!deferred,
    ios,
    local: !location.protocol.startsWith('http'),
  };
}

export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  notify();
  return outcome === 'accepted';
}
