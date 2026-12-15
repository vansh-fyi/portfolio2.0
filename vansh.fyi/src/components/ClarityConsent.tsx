'use client';

import { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';
import { scheduleWarmup } from '../utils/warmup';

const key = 'clarity-choice-v1';
const lifetime = 180 * 86400000;
type Choice = 'accepted' | 'declined';

function savedChoice(): Choice | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved?.expires > Date.now() && ['accepted', 'declined'].includes(saved.choice)) {
      return saved.choice;
    }
  } catch { /* Storage may be blocked. */ }
  return null;
}

function signal(granted: boolean) {
  const client = window as Window & { clarity?: (command: string, options: object) => void };
  client.clarity?.('consentv2', {
    analytics_Storage: granted ? 'granted' : 'denied',
    ad_Storage: 'denied',
  });
}

function clearCookies() {
  for (const name of ['_clck', '_clsk']) {
    for (const domain of ['', '; Domain=' + location.hostname, '; Domain=vansh.fyi']) {
      document.cookie = name + '=; Max-Age=0; Path=/' + domain;
    }
  }
}

export default function ClarityConsent({ enabled }: { enabled: boolean }) {
  const [requiresConsent, setRequiresConsent] = useState<boolean | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!enabled || location.pathname.startsWith('/admin')) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    let disposed = false;
    fetch('/api/consent-region', { cache: 'no-store', signal: controller.signal })
      .then(async response => !response.ok || (await response.json()).requiresConsent !== false)
      .catch(() => true)
      .then(required => {
        window.clearTimeout(timeout);
        if (disposed) return;
        if (required) {
          const saved = savedChoice();
          if (saved !== 'accepted') clearCookies();
          setChoice(saved);
        }
        setRequiresConsent(required);
      });
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [enabled]);

  useEffect(() => {
    if (requiresConsent === null || (requiresConsent && choice !== 'accepted')) return;
    let cancelled = false;
    const cancel = scheduleWarmup(async () => {
      const { default: clarity } = await import('@microsoft/clarity');
      if (cancelled) return;
      clarity.init('ztf6fadi19');
      if (requiresConsent) signal(true);
    });
    return () => { cancelled = true; cancel(); };
  }, [choice, requiresConsent]);

  function choose(next: Choice) {
    try {
      localStorage.setItem(key, JSON.stringify({ choice: next, expires: Date.now() + lifetime }));
    } catch { /* Keep the choice in memory for this page. */ }
    setChoice(next);
    setEditing(false);
    if (next === 'declined' && choice === 'accepted') {
      signal(false);
      clearCookies();
      // Unload the recorder as well as revoking cookie access.
      location.reload();
    }
  }

  if (!requiresConsent) return null;
  if (choice && !editing) {
    return (
      <button type="button" aria-label="Cookie settings" title="Cookie settings"
        onClick={() => setEditing(true)}
        className="fixed bottom-4 left-4 z-[100] rounded-full border border-white/20 bg-neutral-950 p-3 text-white shadow-lg hover:bg-neutral-800">
        <Cookie size={18} aria-hidden="true" />
      </button>
    );
  }

  const button = 'flex-1 rounded-full border border-white/25 bg-white/10 px-3 py-3 text-sm font-medium hover:bg-white/20';
  return (
    <section aria-labelledby="clarity-title"
      className="fixed inset-x-4 bottom-4 z-[100] max-h-[90dvh] overflow-auto rounded-3xl border border-white/15 bg-neutral-950 p-5 text-left text-white shadow-2xl sm:right-auto sm:bottom-6 sm:left-6 sm:w-96">
      <h2 id="clarity-title" className="flex items-center gap-2 text-base font-semibold">
        <Cookie size={19} aria-hidden="true" /> Analytics cookies
      </h2>
      <p className="my-3 text-sm leading-6 text-neutral-300">
        May I use Microsoft Clarity to see how visitors use this site? It uses cookies, heatmaps and session recordings to help me improve the site. You can change your choice in Cookie settings.{' '}
        <a className="underline underline-offset-2" href="https://privacy.microsoft.com/privacystatement" target="_blank" rel="noreferrer">Microsoft privacy statement</a>
      </p>
      <div className="flex gap-2">
        <button type="button" className={button} onClick={() => choose('declined')}>Decline</button>
        <button type="button" className={button} onClick={() => choose('accepted')}>Accept</button>
      </div>
    </section>
  );
}
