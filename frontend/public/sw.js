// Notices of GoEats on the phone and the computer, also with the page closed
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Only pages of GoEats: a notice can never open another site
const ownPath = (url) => (typeof url === 'string' && /^\/(?![/\\])/.test(url) ? url : '/');
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
// With GoEats on screen these already show there: one notice, not two
const shownByPage = (data) => String(data.url).startsWith('/customer/dashboard?tab=orders') || data.kind === 'serve';

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data.json().data || {};
  } catch {
    return;
  }
  if (!data.title) return;
  event.waitUntil(
    windows().then((open) => {
      if (shownByPage(data) && open.some((client) => client.visibilityState === 'visible')) return;
      return self.registration.showNotification(data.title, {
        body: data.body,
        icon: '/icons/goeats-192.png',
        badge: '/icons/goeats-192.png',
        tag: data.tag || 'goeats',
        renotify: true,
        vibrate: [250, 100, 250],
        data: { url: ownPath(data.url), id: data.id },
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url, id } = event.notification.data || {};
  const path = ownPath(url);
  event.waitUntil(
    windows().then((open) => {
      const client = open.find((one) => one.visibilityState === 'visible') || open[0];
      // The open page goes there by itself, without loading again and losing what it had
      if (client) {
        client.postMessage({ type: 'goeats-open', url: path, id });
        return client.focus();
      }
      return self.clients.openWindow(id ? path + (path.includes('?') ? '&' : '?') + 'aviso=' + encodeURIComponent(id) : path);
    })
  );
});
