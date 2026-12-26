import {authenticatedFetch} from './ui.js';
async function api(method, data) {
  const response = await authenticatedFetch('/api/reminders', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not update reminders.');
  return result;
}

function timeField(label, initial) {
  const field = document.createElement('label');
  const select = document.createElement('select');
  for (let h = 0; h < 24; h++) {
    select.add(new Option(`${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`, h));
  }
  select.value = initial;
  field.append(label, select);
  return field;
}

export async function mountReminders(element) {
  const panel = document.createElement('section');
  panel.className = 'reading-reminders';
  panel.innerHTML = `<style>
    .reading-reminders {color:var(--ink);display:grid;gap:.75rem}
    .reading-reminders p {margin:0;color:var(--muted);font-size:.9em;line-height:1.5}
    .reading-reminders form {display:flex;flex-wrap:wrap;align-items:end;gap:.65rem}
    .reading-reminders label {display:grid;gap:.3rem;font-size:.9em}
    .reading-reminders :is(button,select) {font:inherit;padding:.55rem .8rem;border-radius:.6rem;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
    .reading-reminders button[type=submit] {background:var(--green);color:var(--paper)}
    .reading-reminders :disabled {opacity:.6;cursor:default}
    .reading-reminders [hidden] {display:none}
  </style>
  <strong>Reading reminders</strong>
  <p>Up to once a day, around your usual reading time. We skip days you’ve already read. Notifications keep book details private.</p>
  <p role="status">Loading reminders…</p>
  <form hidden><button type="submit">Turn on</button><button type="button">Turn off</button></form>`;
  element.replaceChildren(panel);
  const status = panel.querySelector('[role=status]');
  const form = panel.querySelector('form');
  const [save, off] = form.querySelectorAll('button');
  let settings;
  try {
    settings = await api('GET');
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const from = timeField('From', settings.start ?? 18);
  const until = timeField('Until', settings.end ?? 21);
  form.prepend(from, until);
  let manager, subscription, local = false;
  let unavailable = '';
  if (!settings.publicKey) unavailable = 'Push reminders are unavailable.';
  else if (!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator)) {
    unavailable = 'This browser doesn’t support push here. On iPhone or iPad, add this site to your Home Screen and open it there.';
  } else if (Notification.permission === 'denied') {
    unavailable = 'Allow notifications in your browser settings, then reload.';
  } else {
    try {
      let timeout;
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => { timeout = setTimeout(reject, 10000); })
      ]).finally(() => clearTimeout(timeout));
      manager = registration.pushManager;
      subscription = await manager.getSubscription();
      if (subscription && settings.device) {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
        local = settings.device === btoa(String.fromCharCode(...new Uint8Array(hash)));
      }
    } catch {
      unavailable = 'Push isn’t ready. Reload to try again.';
    }
  }

  function render() {
    off.hidden = !settings.enabled;
    save.hidden = from.hidden = until.hidden = !!unavailable;
    save.textContent = local ? 'Save changes' : settings.enabled ? 'Use this device' : 'Turn on';
    const active = settings.enabled ? `On ${local ? 'here' : 'for your account'} (${settings.zone}). ` : 'Off. ';
    status.textContent = active + (unavailable || `Times use ${zone}. Only one device receives reminders.`);
    form.hidden = !!unavailable && !settings.enabled;
  }
  render();

  async function update(enable) {
    const start = Number(from.querySelector('select').value);
    const end = Number(until.querySelector('select').value);
    if (enable && start === end) {
      status.textContent = 'Choose different start and end times.';
      return;
    }
    for (const field of form.elements) field.disabled = true;
    try {
      if (enable) {
        if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
          throw new Error('Allow notifications to turn on reminders. Check your browser settings.');
        }
        const key = settings.publicKey.replaceAll('-', '+').replaceAll('_', '/');
        subscription ??= await manager.subscribe({ userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(atob(key), c => c.charCodeAt(0)) });
        await api('PUT', { subscription, zone, start, end });
        settings.zone = zone;
      } else {
        await api('DELETE');
        if (local && subscription) {
          await subscription.unsubscribe().catch(() => false);
          subscription = null;
        }
      }
      local = settings.enabled = enable;
      render();
    } catch (error) {
      status.textContent = error.message || 'Could not update reminders. Try again.';
    } finally {
      for (const field of form.elements) field.disabled = false;
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    update(true);
  };
  off.onclick = () => update(false);
}
