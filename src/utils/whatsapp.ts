// Handle to the WhatsApp Web tab this app opened, kept at module scope so it
// survives component remounts. We can't rely on window.open's name argument to
// reuse the tab: browsers reset window.name on cross-site navigation, so once
// web.whatsapp.com/send redirects the name is gone and a second share would
// open a brand-new tab.
let whatsappWindow: Window | null = null;

const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export const shareToWhatsApp = (message: string) => {
  const encodedMessage = encodeURIComponent(message);
  const webUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;

  if (isMobileDevice()) {
    // Mobile OSes already hand https://wa.me links straight to the installed
    // app (no landing page) when it's present, and fall back to the browser
    // themselves when it's not — no extra logic needed here.
    window.open(`https://wa.me/?text=${encodedMessage}`, '_blank');
    return;
  }

  // Reuse the tab we opened for a previous share instead of stacking up tabs.
  if (whatsappWindow && !whatsappWindow.closed) {
    try {
      whatsappWindow.location.href = webUrl;
      whatsappWindow.focus();
      return;
    } catch {
      // Handle went stale (window closed between the check and the write).
      whatsappWindow = null;
    }
  }

  // Desktop: there's no browser API to ask "is WhatsApp Desktop installed"
  // (deliberately blocked for privacy), so we attempt its registered
  // whatsapp:// protocol and use a short timeout as a proxy for "did
  // anything intercept this." A real handoff blurs/hides this tab
  // immediately; if that hasn't happened once the timer fires, assume no
  // app is installed and open WhatsApp Web instead. Same best-effort
  // pattern Slack/Zoom/Spotify use for their own web "open app" buttons.
  let handedOff = false;
  const markHandedOff = () => { handedOff = true; };
  document.addEventListener('visibilitychange', markHandedOff, { once: true });
  window.addEventListener('blur', markHandedOff, { once: true });

  window.location.href = `whatsapp://send?text=${encodedMessage}`;

  setTimeout(() => {
    document.removeEventListener('visibilitychange', markHandedOff);
    window.removeEventListener('blur', markHandedOff);
    if (!handedOff) {
      whatsappWindow = window.open(webUrl, 'whatsapp_web_share');
    }
  }, 1500);
};
