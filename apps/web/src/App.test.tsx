import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
afterEach(() => vi.unstubAllGlobals());
it('reports invalid login without entering the dashboard', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ message: 'Invalid credentials' }) })));
  render(<App/>);
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'owner@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'incorrect-password' } });
  fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials');
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
});
it('enters the clearly labelled local demo without a network request', async () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  render(<App/>);
  fireEvent.click(screen.getByRole('button', { name: /Explore demo/ }));
  expect(await screen.findByRole('heading', { name: /Fleet overview/ })).toBeInTheDocument();
  expect(screen.getByText(/Sample data, updating/)).toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});
