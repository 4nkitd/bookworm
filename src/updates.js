import "./updates.css";
import { toast } from "./ui.js";

function busy() {
  return (
    document.hidden ||
    document.querySelector(
      '.reader, .chapter-reader, .ab-content, dialog[open], [aria-label="Stop preview"], #sync-warning:not([hidden]), #keyform input:not(:placeholder-shown)',
    )
  );
}

export async function registerUpdates() {
  const workers = navigator.serviceWorker;
  if (!workers) return;

  let registration;
  try {
    registration = await workers.register("/sw.js");
  } catch {
    registration = await workers.getRegistration?.().catch(() => undefined);
    if (!registration) {
      if (!workers.controller) toast("The app can’t open offline on this device.");
      return;
    }
  }

  if (!registration) return;
  const banner = document.createElement("div");
  banner.className = "app-update";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const apply = document.createElement("button");
  apply.className = "primary";
  const later = document.createElement("button");
  later.textContent = "Later";
  banner.append(status, apply, later);

  let offered, requested, timer, route;
  function reset() {
    clearTimeout(timer);
    requested = undefined;
    apply.disabled = false;
  }

  function offer() {
    const worker = registration.waiting;
    if (!registration.active || !worker || worker === offered) return;
    reset();
    offered = worker;
    apply.textContent = "Update and reload";
    document.body.prepend(banner);
    status.textContent = "Update available";
  }

  function watch() {
    const worker = registration.installing;
    worker?.addEventListener("statechange", offer);
    offer();
  }

  function failed() {
    reset();
    status.textContent = "Update unavailable. Try again later.";
  }

  later.onclick = () => {
    reset();
    banner.remove();
  };
  apply.onclick = () => {
    if (busy() || requested) return;
    if (navigator.onLine === false) {
      status.textContent = "You’re offline. Reconnect to update.";
      return;
    }
    if (workers.controller === offered) return location.reload();
    if (registration.waiting !== offered) return failed();
    requested = offered;
    route = location.hash;
    apply.disabled = true;
    status.textContent = "Updating…";
    timer = setTimeout(failed, 15000);
    try {
      requested.postMessage({ type: "SKIP_WAITING" });
    } catch {
      failed();
    }
  };
  workers.addEventListener("controllerchange", () => {
    const accepted = requested && workers.controller === requested;
    reset();
    if (!banner.isConnected) return;
    if (
      accepted &&
      route === location.hash &&
      !busy() &&
      navigator.onLine !== false
    ) {
      banner.remove();
      location.reload();
    } else if (workers.controller === offered) {
      status.textContent = "Update ready";
      apply.textContent = "Reload";
    } else {
      banner.remove();
      offer();
    }
  });
  registration.addEventListener("updatefound", watch);
  watch();
}
