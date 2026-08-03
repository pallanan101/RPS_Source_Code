self.addEventListener('install', (event) => {
    console.log('[Service Worker] Installing Service Worker...', event);
    self.skipWaiting();
  });
  
  self.addEventListener('activate', (event) => {
    console.log('[Service Worker] Activating Service Worker...', event);
    return self.clients.claim();
  });
  
  // Web Push Notification Listener!
  self.addEventListener('push', function(event) {
    let data = { title: 'RPS Notification', body: 'You have a new alert.' };
    if (event.data) {
      data = event.data.json();
    }
    
    const options = {
      body: data.body,
      icon: '/logo192.png',
      badge: '/logo192.png',
      data: { url: data.url || '/' }
    };
  
    event.waitUntil(self.registration.showNotification(data.title, options));
  });
  
  self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    event.waitUntil(clients.openWindow(event.notification.data.url));
  });