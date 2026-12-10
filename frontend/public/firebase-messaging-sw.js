/* Firebase Cloud Messaging Service Worker */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'FindBack AI', body: event.data.text() } };
  }

  const notification = payload.notification || {};
  const title = notification.title || 'FindBack AI Update';
  const options = {
    body: notification.body || 'You have a new match or verification update.',
    data: payload.data || {},
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/notifications';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
