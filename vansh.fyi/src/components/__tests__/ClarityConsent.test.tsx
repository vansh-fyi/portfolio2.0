import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClarityConsent from '../ClarityConsent';
import clarity from '@microsoft/clarity';

jest.mock('@microsoft/clarity', () => ({ init: jest.fn() }));
jest.mock('../../utils/warmup', () => ({
  scheduleWarmup: (start: () => void) => { start(); return () => {}; },
}));

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  localStorage.clear();
  jest.clearAllMocks();
});

function visit(requiresConsent: boolean) {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ requiresConsent }) });
  return render(<ClarityConsent enabled />);
}

test('waits for opt-in and remembers a refusal across visits', async () => {
  const view = visit(true);
  fireEvent.click(await screen.findByText('Decline'));
  view.unmount();
  visit(true);
  fireEvent.click(await screen.findByLabelText('Cookie settings'));
  expect(clarity.init).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Accept'));
  await waitFor(() => expect(clarity.init).toHaveBeenCalledWith('ztf6fadi19'));
});

test('outside the EU starts Clarity without prompting or saving consent', async () => {
  visit(false);
  await waitFor(() => expect(clarity.init).toHaveBeenCalledWith('ztf6fadi19'));
  expect(screen.queryByText('Accept')).toBeNull();
  expect(localStorage.length).toBe(0);
});

test('a failed location lookup requires opt-in', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  render(<ClarityConsent enabled />);
  expect(await screen.findByText('Accept')).toBeInTheDocument();
  expect(clarity.init).not.toHaveBeenCalled();
});
