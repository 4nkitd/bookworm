import { api } from "./ui.js";

let sdk;
function googleIdentity() {
  if (!sdk)
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve(window.google.accounts.id);
      script.onerror = () => {
        sdk = null;
        reject(Error("Google sign-in could not load. Try email instead."));
      };
      document.head.append(script);
    });
  return sdk;
}

export async function mountGoogle(parent, onLogin) {
  const link = !onLogin;
  const slot = document.createElement("div");
  slot.className = "google-login";
  slot.hidden = true;
  if (link) parent.append(slot);
  else parent.before(slot);
  const active = () =>
    slot.isConnected && (link || slot.closest("dialog")?.open);
  try {
    const config = await api("google/start", {});
    if (!active() || !config.available) return;
    slot.hidden = false;
    if (config.connected) {
      slot.textContent = "Google account connected";
      return;
    }
    const message = document.createElement("small");
    message.role = "status";
    const button = document.createElement("div");
    slot.append(button, message);
    message.textContent = link
      ? "Connect a matching Google account to sign in next time."
      : "Loading Google sign-in…";
    let timer;
    const id = await Promise.race([
      googleIdentity(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error("Google sign-in took too long. Try again later.")),
          10000,
        );
      }),
    ]).finally(() => clearTimeout(timer));
    if (!active()) return;
    id.initialize({
      client_id: config.clientId,
      nonce: config.nonce,
      auto_select: false,
      callback: async ({ credential }) => {
        if (!active()) return;
        button.hidden = true;
        message.textContent = "Checking Google account…";
        try {
          const result = await api("google", { credential, link });
          if (link) message.textContent = "Google account connected";
          else await onLogin(result);
        } catch (e) {
          button.hidden = false;
          message.textContent = e.message;
        }
      },
    });
    id.renderButton(button, {
      type: "standard",
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: Math.min(350, slot.clientWidth),
    });
    if (!link) message.textContent = "or use your email";
  } catch (e) {
    if (slot.hidden) slot.remove();
    else slot.textContent = e.message;
  }
}
