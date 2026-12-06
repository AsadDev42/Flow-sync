import { lazy, useState, type ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Link, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import RouteBoundary from './RouteBoundary';

afterEach(() => vi.restoreAllMocks());

it('shows a loading status until a deferred page is available', async () => {
  let resolvePage: (page: { default: () => ReactElement }) => void;
  const DeferredPage = lazy(() => new Promise<{ default: () => ReactElement }>(resolve => { resolvePage = resolve; }));
  render(<MemoryRouter><RouteBoundary><DeferredPage /></RouteBoundary></MemoryRouter>);
  expect(screen.getByRole('status')).toHaveTextContent('Loading page');
  resolvePage!({ default: () => <h1>Loaded page</h1> });
  expect(await screen.findByRole('heading', { name: 'Loaded page' })).toBeInTheDocument();
});

it('keeps the workspace mounted during navigation and recovers from a failed page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const BrokenPage = lazy(async () => { throw new Error('Chunk unavailable'); });
  function Shell() {
    const [count, setCount] = useState(0);
    return <><button onClick={() => setCount(count + 1)}>Workspace count {count}</button><Link to="/broken">Broken page</Link><RouteBoundary><Outlet /></RouteBoundary></>;
  }
  render(<MemoryRouter initialEntries={['/dashboard']}><RouteBoundary><Routes>
    <Route element={<Shell />}>
      <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      <Route path="/broken" element={<BrokenPage />} />
    </Route>
  </Routes></RouteBoundary></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Workspace count 0' }));
  fireEvent.click(screen.getByRole('link', { name: 'Broken page' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("This page couldn't open");
  expect(screen.getByRole('button', { name: 'Workspace count 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Go to dashboard' }));
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Workspace count 1' })).toBeInTheDocument();
});
