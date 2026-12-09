import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Alerts } from './Alerts';

test('viewers read alerts without configuration controls', async () => {
  const client = { load: vi.fn().mockResolvedValue({ rules: [], active: [], history: [], truncated: false }), save: vi.fn() };
  render(<Alerts client={client} device="one" admin={false} />);
  await screen.findByText('No active alerts.');
  expect(screen.queryByRole('button', { name: 'Save battery' })).toBeNull();
});
test('admin saves validated rule settings through the client', async () => {
  const client = { load: vi.fn().mockResolvedValue({ rules: [], active: [], history: [], truncated: false }), save: vi.fn().mockResolvedValue(undefined) };
  render(<Alerts client={client} device="one" admin />);
  await screen.findByText('No active alerts.');
  fireEvent.click(screen.getByLabelText('Enable battery'));
  fireEvent.click(screen.getByRole('button', { name: 'Save battery' }));
  await waitFor(() => expect(client.save).toHaveBeenCalledWith('one', 'battery', 20, true));
});
test('failed loads show an error rather than an empty success state', async () => {
  const client = { load: vi.fn().mockRejectedValue(new Error('Connection unavailable')), save: vi.fn() };
  render(<Alerts client={client} device="one" admin={false}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable');
  expect(screen.queryByText('No active alerts.')).toBeNull();
});
test('switching keyed devices discards late results from the old selection', async () => {
  let finish!: (value: unknown) => void;
  const client = { load: vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ rules: [], active: [], history: [], truncated: false }), save: vi.fn() };
  const view = render(<Alerts key="one" client={client} device="one" admin={false}/>);
  view.rerender(<Alerts key="two" client={client} device="two" admin={false}/>);
  await screen.findByText('No active alerts.');
  finish({ rules: [], active: [{ id: 'old', metric: 'battery', value: 9, threshold: 20, triggered_at: new Date().toISOString(), resolved_at: null }], history: [], truncated: false });
  await waitFor(() => expect(screen.queryByText(/Low battery:/)).toBeNull());
});
