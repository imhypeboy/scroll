import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthProvider';
import { authCallbackUrl, authErrorMessage } from './client';
import { getState, resetState, switchStudyOwner, toggleSaved } from '../store';

const fake = vi.hoisted(() => ({
  initialize: vi.fn(), getSession: vi.fn(), signInWithOAuth: vi.fn(), signOut: vi.fn(), unsubscribe: vi.fn(),
  change: null as null | ((event: string, session: unknown) => void),
}));
vi.mock('./client', async (original) => ({
  ...await original<typeof import('./client')>(),
  authClient: { auth: {
    initialize: fake.initialize, getSession: fake.getSession, signInWithOAuth: fake.signInWithOAuth, signOut: fake.signOut,
    onAuthStateChange: (callback: typeof fake.change) => { fake.change = callback; return { data: { subscription: { unsubscribe: fake.unsubscribe } } }; },
  } },
}));

function Harness() {
  const auth = useAuth();
  return <><span>{auth.loading ? 'loading' : auth.session ? 'signed-in' : 'guest'}</span><p role="alert">{auth.error}</p><button disabled={auth.busy || auth.loading} onClick={() => void auth.signIn()}>login</button><button onClick={() => void auth.signOut()}>logout</button></>;
}
beforeEach(() => {
  vi.clearAllMocks();
  switchStudyOwner(null);
  localStorage.clear();
  resetState();
  history.replaceState(null, '', '/#me/login');
  fake.initialize.mockResolvedValue({ error: null });
  fake.getSession.mockResolvedValue({ data: { session: null }, error: null });
  fake.signInWithOAuth.mockResolvedValue({ error: null });
  fake.signOut.mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe('Kakao authentication', () => {
  it('restores a session and responds to logout in another tab', async () => {
    fake.getSession.mockResolvedValue({ data: { session: { user: { id: 'member' } } }, error: null });
    const view = render(<AuthProvider><Harness /></AuthProvider>);
    await screen.findByText('signed-in');
    act(() => fake.change?.('SIGNED_OUT', null));
    expect(screen.getByText('guest')).toBeTruthy();
    view.unmount();
    expect(fake.unsubscribe).toHaveBeenCalled();
  });

  it('requests only nickname and returns to this origin, without an external redirect', async () => {
    render(<AuthProvider><Harness /></AuthProvider>);
    await screen.findByText('guest');
    fireEvent.click(screen.getByText('login'));
    await waitFor(() => expect(fake.signInWithOAuth).toHaveBeenCalledWith({ provider: 'kakao', options: { queryParams: { scope: 'profile_nickname' }, redirectTo: authCallbackUrl(location.origin) } }));
    expect(authCallbackUrl('https://scroll-seven-lovat.vercel.app')).toBe('https://scroll-seven-lovat.vercel.app/#me/login');
  });

  it('shows a safe error and allows retry on a failed OAuth request', async () => {
    fake.signInWithOAuth.mockResolvedValue({ error: new Error('sensitive provider detail') });
    render(<AuthProvider><Harness /></AuthProvider>);
    await screen.findByText('guest');
    fireEvent.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(authErrorMessage()));
    expect(screen.queryByText('sensitive provider detail')).toBeNull();
    expect((screen.getByText('login') as HTMLButtonElement).disabled).toBe(false);
  });

  it('cleans callback query data and explains cancellation', async () => {
    history.replaceState(null, '', '/?error=access_denied&error_description=private&events=dev#me/login');
    render(<AuthProvider><Harness /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(authErrorMessage('access_denied')));
    expect(location.search).toBe('?events=dev');
  });

  it('reports a failed PKCE exchange even when getSession returns no error', async () => {
    history.replaceState(null, '', '/?code=expired#me/login');
    fake.initialize.mockResolvedValue({ error: new Error('expired exchange') });
    render(<AuthProvider><Harness /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(authErrorMessage()));
    expect(location.search).toBe('');
  });

  it('does not drop the signed-in state when logout fails', async () => {
    fake.getSession.mockResolvedValue({ data: { session: { user: { id: 'member' } } }, error: null });
    fake.signOut.mockResolvedValue({ error: new Error('network') });
    render(<AuthProvider><Harness /></AuthProvider>);
    await screen.findByText('signed-in');
    toggleSaved('prehistoric-lesson-1');
    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('로그아웃하지 못했어요'));
    expect(screen.getByText('signed-in')).toBeTruthy();
    expect(fake.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(getState().concept.saved).toEqual(['prehistoric-lesson-1']);
  });

  it('switches study records on successful logout and restores them on sign-in', async () => {
    fake.getSession.mockResolvedValue({ data: { session: { user: { id: 'member' } } }, error: null });
    render(<AuthProvider><Harness /></AuthProvider>);
    await screen.findByText('signed-in');
    toggleSaved('prehistoric-lesson-1');
    fireEvent.click(screen.getByText('logout'));
    await screen.findByText('guest');
    expect(getState().concept.saved).toEqual([]);
    act(() => fake.change?.('SIGNED_IN', { user: { id: 'member' } }));
    expect(getState().concept.saved).toEqual(['prehistoric-lesson-1']);
  });
});
