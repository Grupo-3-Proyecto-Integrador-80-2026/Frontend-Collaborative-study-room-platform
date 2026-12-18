import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { AuthProvider } from '../src/context/AuthContext';
import Dashboard from '../src/pages/Dashboard';
import { AUTO_DISMISS_MS } from '../src/hooks/useAutoDismiss';
import { authApi, roomsApi, type UserProfile } from '../src/services/api';

const mocks = vi.hoisted(() => ({ auth: { currentUser: null as User | null } }));
vi.mock('../src/config/firebase', () => ({ auth: mocks.auth, googleProvider: {} }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, listener: (user: User | null) => void) => {
    void listener(mocks.auth.currentUser);
    return () => undefined;
  },
  signOut: vi.fn(),
}));

const profile: UserProfile = {
  id: 'aviso-qa', firstName: 'Ana', lastName: 'Pérez', username: 'ana_qa',
  email: 'ana@correounivalle.edu.co', avatarUrl: null, provider: 'password',
  role: 'student', createdAt: null, updatedAt: null,
};
const notice = 'Sala «Física II» eliminada.';

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/panel', state: { roomNotice: notice } }]}>
      <AuthProvider>
        <Routes>
          <Route path="/panel" element={<Dashboard />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mocks.auth.currentUser = { uid: 'aviso-qa', email: 'ana@correounivalle.edu.co' } as User;
  vi.spyOn(authApi, 'getMyProfile').mockResolvedValue({ success: true, user: profile });
  vi.spyOn(roomsApi, 'listMine').mockResolvedValue({ success: true, rooms: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Aviso de confirmación del Panel', () => {
  it('se cierra solo después de unos segundos', async () => {
    renderPanel();
    expect(await screen.findByText(notice)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS - 1000));
    expect(screen.getByText(notice)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });

  it('no se cierra mientras el foco o el puntero están en el aviso, y vuelve a contar al salir (WCAG 2.2.1)', async () => {
    renderPanel();
    await screen.findByText(notice);
    const close = screen.getByRole('button', { name: 'Cerrar mensaje' });
    act(() => close.focus());
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS * 3));
    expect(screen.getByText(notice)).toBeInTheDocument();

    act(() => screen.getByRole('heading', { level: 1 }).focus());
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS - 1000));
    expect(screen.getByText(notice)).toBeInTheDocument();

    const box = close.closest('[role="status"], [role="alert"]')?.parentElement ?? close.parentElement!;
    act(() => { box.dispatchEvent(new PointerEvent('pointerenter')); });
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS * 2));
    expect(screen.getByText(notice)).toBeInTheDocument();
    act(() => { box.dispatchEvent(new PointerEvent('pointerleave')); });
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS));
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });
});
