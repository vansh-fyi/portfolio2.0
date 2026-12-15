// Microsoft Clarity requires consent signals in the EEA, UK and Switzerland.
const consentCountries = new Set(
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' '),
);

const regions = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });

export function GET(request: Request) {
  // Use hosting-provider geolocation, never the browser's language.
  const country = request.headers.get('x-vercel-ip-country')?.toUpperCase() ?? '';
  const known = country && /^[A-Z]{2}$/.test(country) && country !== 'ZZ' && regions.of(country);
  return Response.json(
    { requiresConsent: !known || consentCountries.has(country) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
