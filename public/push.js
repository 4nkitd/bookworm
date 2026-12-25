self.addEventListener('push', event => {
  const messages = {
    en: ['I saved your place. Ready for the next idea?', 'One passage, two languages. Hear it a different way today.', 'Got a minute? Start your first lesson.'],
    hi: ['जहाँ रुके थे, वहीं से शुरू करें?', 'आज एक ही बात दो भाषाओं में सुनें।', 'एक मिनट है? अपना पहला पाठ शुरू करें।'],
    hr: ['जित रुक्के थे, ओड़ै तै शुरू करां?', 'आज एक बात दो बोलियाँ में पढ़ कै देखो।', 'एक मिनट सै? पहला पाठ पढ़ां?']
  };
  let info;
  try { info = event.data?.json(); } catch {}
  const options = messages[info?.lang] || messages.en;
  event.waitUntil(self.registration.showNotification('Bookworm', {
    body: options[info?.resume ? (info.variant ? 1 : 0) : 2],
    icon: '/icon-192.png',
    tag: 'reading-reminder'
  }));
});

self.addEventListener('notificationclick', event => {
  if (event.notification.tag !== 'reading-reminder') return;
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/#resume', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = windows.find(client => client.navigate && ['/', '/index.html'].includes(new URL(client.url).pathname));
    if (app) {
      try {
        const target = await app.navigate(url);
        if (target) return await target.focus();
      } catch {}
    }
    return self.clients.openWindow(url);
  })());
});
