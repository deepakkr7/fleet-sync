import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dashboard } from './Dashboard';
import type { Client, Device, History, Reading, Session, StreamEvent } from './types';
const session: Session = { token: 'test', role: 'admin', email: 'owner@example.com', expires: Infinity, demo: false };
const devices: Device[] = ['Warehouse', 'Freezer'].map((name, i) => ({ id: `device-${i}`, name, owner_id: 'owner', status: 'online', last_seen_at: new Date().toISOString(), created_at: new Date().toISOString() }));
const reading = (device = 'device-0', id = 'reading-1', temperature = 22): Reading => ({ device_id: device, message_id: id, temperature, battery: 80, status: 'ok', ts: new Date().toISOString(), received_at: new Date().toISOString() });
function fixture() {
  let onEvent: (event: StreamEvent) => void = () => {};
  let onState: (state: string) => void = () => {};
  const client: Client = {
    devices: vi.fn(async () => devices), history: vi.fn(async id => ({ items: [reading(id)], truncated: false })),
    create: vi.fn(async name => ({ ...devices[0], name, token: 'one-time-secret' })),
    rename: vi.fn(async (id, name) => ({ ...devices[0], id, name })), remove: vi.fn(async () => {}),
    subscribe: vi.fn((event, state) => { onEvent = event; onState = state; return { close: vi.fn() }; }),
  };
  return { client, emit: (event: StreamEvent) => act(() => onEvent(event)), reconnect: () => act(() => onState('connected')) };
}
describe('dashboard', () => {
  it('hides mutations for viewers and filters the device registry', async () => {
    const { client } = fixture();
    render(<Dashboard client={client} session={{ ...session, role: 'viewer' }} logout={() => {}}/>);
    await screen.findByRole('button', { name: /Warehouse/ });
    expect(screen.queryByRole('button', { name: /Add device/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rename Warehouse/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search devices'), { target: { value: 'Freezer' } });
    expect(screen.queryByRole('button', { name: /Warehouse/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Freezer/ })).toBeInTheDocument();
  });
  it('preserves live readings that arrive while a history request is in flight', async () => {
    const { client, emit } = fixture();
    let resolve!: (value: { items: Reading[]; truncated: boolean }) => void;
    client.history = vi.fn(() => new Promise<History>(done => { resolve = done; }));
    render(<Dashboard client={client} session={session} logout={() => {}}/>);
    await waitFor(() => expect(client.history).toHaveBeenCalled());
    emit({ type: 'telemetry', data: reading('device-0', 'live', 28) });
    await act(async () => resolve({ items: [reading('device-0', 'old', 22)], truncated: false }));
    expect(screen.getByRole('img', { name: /2 readings/ })).toBeInTheDocument();
  });
  it('ignores a stale history response after switching devices', async () => {
    const { client } = fixture();
    let resolve!: (value: { items: Reading[]; truncated: boolean }) => void;
    client.history = vi.fn((id: string) => id === 'device-0' ? new Promise<History>(done => { resolve = done; }) : Promise.resolve({ items: [reading(id, 'cold', 4)], truncated: false }));
    render(<Dashboard client={client} session={session} logout={() => {}}/>);
    await waitFor(() => expect(client.history).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Selected device'), { target: { value: 'device-1' } });
    await screen.findByRole('img', { name: /latest 4/ });
    await act(async () => resolve({ items: [reading('device-0', 'old', 30)], truncated: false }));
    expect(screen.getByRole('img', { name: /latest 4/ })).toBeInTheDocument();
  });
  it('refetches devices and history when the stream reconnects', async () => {
    const { client, reconnect } = fixture();
    render(<Dashboard client={client} session={session} logout={() => {}}/>);
    await screen.findByRole('img');
    reconnect();
    await waitFor(() => expect(client.devices).toHaveBeenCalledTimes(2));
    expect(client.history).toHaveBeenCalledTimes(2);
  });
  it('shows the one-time credential after creating a device', async () => {
    const { client } = fixture();
    render(<Dashboard client={client} session={session} logout={() => {}}/>);
    fireEvent.click(screen.getByRole('button', { name: /Add device/ }));
    fireEvent.change(screen.getByLabelText('Device name'), { target: { value: 'New sensor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create device' }));
    expect(await screen.findByLabelText('Device token')).toHaveValue('one-time-secret');
    expect(client.create).toHaveBeenCalledWith('New sensor');
    fireEvent.click(screen.getByRole('button', { name: /saved the credentials/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('requires a confirmation before deleting and supports cancel', async () => {
    const { client } = fixture();
    render(<Dashboard client={client} session={session} logout={() => {}}/>);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Warehouse' }));
    expect(client.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(client.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Warehouse' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete device' }));
    await waitFor(() => expect(client.remove).toHaveBeenCalledWith('device-0'));
  });
});
