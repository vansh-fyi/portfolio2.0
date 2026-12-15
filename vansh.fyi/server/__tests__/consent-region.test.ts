import { GET } from '../../app/api/consent-region/route';

async function requiresConsent(country: string) {
  const response = GET(new Request('https://vansh.fyi/api/consent-region', {
    headers: country ? { 'x-vercel-ip-country': country } : {},
  }));
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  return (await response.json()).requiresConsent;
}

test.each(['DE', 'GB', 'CH', 'NO', 'IS', 'LI', 'fr', '', 'XX', 'ZZ', 'invalid'])(
  'asks for consent for protected or unknown location "%s"',
  async country => expect(await requiresConsent(country)).toBe(true),
);

test.each(['IN', 'US', 'JP'])('starts automatically in %s', async country => {
  expect(await requiresConsent(country)).toBe(false);
});
