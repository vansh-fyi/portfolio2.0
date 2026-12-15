'use client';

import ClarityConsent from '@/src/components/ClarityConsent';
import { SpeedInsights } from '@vercel/speed-insights/next';

export default function Analytics() {
  return <>
    <ClarityConsent enabled={process.env.NODE_ENV === 'production'} />
    <SpeedInsights beforeSend={(event) => {
        const url = new URL(event.url);
        if (url.pathname.startsWith('/admin')) return null;
        url.search = '';
        url.hash = '';
        return { ...event, url: url.toString() };
    }} />
  </>;
}
