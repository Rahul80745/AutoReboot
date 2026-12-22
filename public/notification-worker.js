self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('AutoReboot', {
    body: 'You have a new update. Tap to open your inbox.',
    icon: '/brand/icon-192.png', tag: 'autoreboot-update', renotify: true
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const tab = windows.find(w => new URL(w.url).origin === self.location.origin);
    if (tab) {
      await tab.focus();
      tab.postMessage('open-inbox');
    } else await self.clients.openWindow('/#/inbox');
  })());
});
