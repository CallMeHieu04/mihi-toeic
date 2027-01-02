// MiHi TOEIC Service Worker for Daily Reminders, Web Push & PWA
const CACHE_NAME = 'mihi-offline-v4';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(['/offline.html','/apple-touch-icon.png','/app-192.png','/app-512.png'])).then(()=>self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const req=event.request;
  const url=new URL(req.url);
  if(url.origin!==location.origin||req.method!=='GET'||url.pathname.startsWith('/api/')) return;
  if(req.mode==='navigate') event.respondWith(fetch(req).catch(()=>caches.match('/offline.html',{cacheName:CACHE_NAME})));
  else if(url.pathname==='/app-192.png'||url.pathname==='/app-512.png')
    event.respondWith(caches.match(req,{cacheName:CACHE_NAME}).then(saved=>saved||fetch(req)));
});

// Web Push event from Google FCM / Apple APNs server
self.addEventListener('push', (event) => {
  let data = {
    title: '🔥 MiHi TOEIC: Đến giờ học rồi!',
    body: 'Cùng vào luyện tập để nâng cao điểm số và giữ vững chuỗi Streak nhé!'
  };

  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = {
        title: '🔥 MiHi TOEIC',
        body: event.data.text()
      };
    }
  }

  const options = {
    body: data.body || 'Cùng vào luyện tập ngay nào!',
    icon: data.icon || '/app-192.png',
    badge: data.badge || '/app-192.png',
    vibrate: [200, 100, 200],
    tag: data.tag || 'mihi-toeic-reminder',
    renotify: true,
    data: data.data || { url: '/' }
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'MiHi TOEIC', options)
  );
});

// Notification click event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Listen for messages from client
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_REMINDER_NOTIFICATION') {
    const { title, options } = event.data;
    self.registration.showNotification(title, {
      icon: '/app-192.png',
      badge: '/app-192.png',
      vibrate: [200, 100, 200],
      ...options
    });
  }
});
