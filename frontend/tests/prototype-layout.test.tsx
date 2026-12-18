import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { AuthProvider } from '../src/context/AuthContext';
import { PublicOnlyRoute } from '../src/components/ProtectedRoute';
import { Layout } from '../src/App';
import Home from '../src/pages/Home';
import Login from '../src/pages/Login';
import { authApi, roomsApi, type Room, type UserProfile } from '../src/services/api';

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as User | null },
  signIn: vi.fn(),
  setPersistence: vi.fn(),
  sendReset: vi.fn(),
  local: { type: 'LOCAL' },
  session: { type: 'SESSION' },
}));
vi.mock('../src/config/firebase', () => ({ auth: mocks.auth, googleProvider: {} }));
vi.mock('../src/utils/navigation', () => ({ reloadPage: vi.fn() }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, listener: (user: User | null) => void) => {
    void listener(mocks.auth.currentUser);
    return () => undefined;
  },
  signOut: vi.fn(),
  signInWithEmailAndPassword: mocks.signIn,
  signInWithPopup: vi.fn(),
  setPersistence: mocks.setPersistence,
  sendPasswordResetEmail: mocks.sendReset,
  browserLocalPersistence: mocks.local,
  browserSessionPersistence: mocks.session,
}));

const sessionUser = { uid: 'ui-qa', email: 'ana@correounivalle.edu.co' } as User;
const profile: UserProfile = {
  id: 'ui-qa', firstName: 'Ana', lastName: 'Pérez', username: 'ana_qa', email: 'ana@correounivalle.edu.co',
  avatarUrl: null, provider: 'password', role: 'student', createdAt: null, updatedAt: null,
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/ingreso" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
            <Route path="/panel" element={<h1>Panel de prueba</h1>} />
            <Route path="/salas/:id" element={<h1>Sala de prueba</h1>} />
          </Routes>
        </Layout>
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.currentUser = null;
  mocks.setPersistence.mockResolvedValue(undefined);
  mocks.sendReset.mockResolvedValue(undefined);
  mocks.signIn.mockRejectedValue(new Error('sin configurar'));
  vi.spyOn(authApi, 'getMyProfile').mockResolvedValue({ success: true, user: profile });
});

describe('Inicio del prototipo', () => {
  it('muestra la portada y lleva al acceso si no hay sesión', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: /Estudia en equipo/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Unirse a una sala ahora/ })).toHaveAttribute('href', '/ingreso');
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Estado de la conexión' })).toHaveAttribute('href', '/estado');
    expect(within(footer).getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/ingreso');
    expect(within(footer).getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/registro');
    expect(within(footer).getByText('© 2026 Aulink · Comunidad Universitaria.')).toBeInTheDocument();
    expect(screen.getByText('Aulink · Comunidad Universitaria')).toBeInTheDocument();
    expect(document.title).toBe('Inicio · Aulink');
  });

  it('el título de la pestaña coincide con el encabezado de «Finalizar perfil con Google»', async () => {
    render(
      <MemoryRouter initialEntries={['/registro/usuario']}>
        <AuthProvider>
          <Layout>
            <Routes>
              <Route path="/registro/usuario" element={<h1>Finalizar perfil con Google</h1>} />
            </Routes>
          </Layout>
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { level: 1, name: 'Finalizar perfil con Google' });
    expect(document.title).toBe('Finalizar perfil con Google · Aulink');
  });

  it('filtra las salas por modo y por búsqueda, con estado vacío', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const rooms = await screen.findByRole('region', { name: 'Salas de estudio activas en este momento' });
    expect(within(rooms).getAllByRole('article')).toHaveLength(4);

    await user.click(within(rooms).getByRole('button', { name: 'Pomodoro 25/5' }));
    expect(within(rooms).getByRole('button', { name: 'Pomodoro 25/5' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(rooms).getAllByRole('article')).toHaveLength(1);
    expect(within(rooms).getByRole('link', { name: 'Entrar a la sala Física II · Dinámica y Electromagnetismo' })).toBeInTheDocument();

    await user.click(within(rooms).getByRole('button', { name: 'Todas' }));
    await user.type(within(rooms).getByRole('searchbox', { name: /Buscar salas/ }), 'química orgánica');
    expect(within(rooms).queryAllByRole('article')).toHaveLength(0);
    expect(within(rooms).getByRole('heading', { name: 'No encontramos salas con ese criterio' })).toBeInTheDocument();
  });

  it('no tiene violaciones de axe', async () => {
    const { container } = renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

describe('Inicio con sesión', () => {
  const hosted: Room = { id: 'AAAAAAAAAAAAAAAAAAA1', ownerId: 'ui-qa', name: 'Física II', createdAt: '2026-11-01T10:00:00.000Z' };
  const joined: Room = { id: 'BBBBBBBBBBBBBBBBBBB2', ownerId: 'otra-persona', name: 'Cálculo · Taller 3', createdAt: '2026-11-18T10:00:00.000Z' };

  beforeEach(() => {
    mocks.auth.currentUser = sessionUser;
  });

  it('saluda, lleva al Panel y muestra las salas reales con su rol', async () => {
    const user = userEvent.setup();
    vi.spyOn(roomsApi, 'listMine').mockResolvedValue({ success: true, rooms: [hosted, joined] });
    renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bienvenido de vuelta, Ana' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Unirse a una sala ahora/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mi Panel' })).toHaveAttribute('href', '/panel');
    expect(screen.getByRole('link', { name: 'Ver mis salas activas' })).toHaveAttribute('href', '#salas');

    const rooms = screen.getByRole('region', { name: 'Mis salas de estudio activas en este momento' });
    const cards = await within(rooms).findAllByRole('article');
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Cálculo · Taller 3', 'Física II']);
    expect(within(cards[0]).getByText('Participante')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Anfitrión')).toBeInTheDocument();
    expect(within(cards[1]).getByRole('link', { name: 'Entrar a la sala Física II' })).toHaveAttribute('href', `/salas/${hosted.id}`);
    expect(screen.getByText('Sala activa: Cálculo · Taller 3')).toBeInTheDocument();
    expect(screen.getByText('2 salas')).toBeInTheDocument();

    await user.click(within(rooms).getByRole('button', { name: 'Anfitrión' }));
    expect(within(rooms).getByRole('button', { name: 'Anfitrión' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(rooms).getAllByRole('article')).toHaveLength(1);

    await user.click(within(rooms).getByRole('button', { name: 'Todas' }));
    await user.type(within(rooms).getByRole('searchbox', { name: 'Buscar en mis salas activas por nombre o ID' }), 'bbbb');
    expect(within(rooms).getAllByRole('article')).toHaveLength(1);
    await user.type(within(rooms).getByRole('searchbox'), 'zzz');
    expect(within(rooms).getByRole('heading', { name: 'Ninguna sala activa coincide con tu búsqueda' })).toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Panel' })).toHaveAttribute('href', '/panel');
    expect(within(footer).getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/perfil');
    expect(within(footer).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
  });

  it('sin salas muestra el estado vacío con acceso al Panel', async () => {
    vi.spyOn(roomsApi, 'listMine').mockResolvedValue({ success: true, rooms: [] });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'No tienes salas activas en este momento' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al Panel' })).toHaveAttribute('href', '/panel');
  });

  it('si falla la carga, Reintentar vuelve a consultar', async () => {
    const user = userEvent.setup();
    const listMine = vi.spyOn(roomsApi, 'listMine')
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ success: true, rooms: [hosted] });
    renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: 'Entrar a la sala Física II' })).toBeInTheDocument();
    expect(listMine).toHaveBeenCalledTimes(2);
  });

  it('no tiene violaciones de axe', async () => {
    vi.spyOn(roomsApi, 'listMine').mockResolvedValue({ success: true, rooms: [hosted, joined] });
    const { container } = renderAt('/');
    await screen.findByRole('link', { name: 'Entrar a la sala Física II' });
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

describe('Encabezado, pie y barra inferior', () => {
  it('con sesión, la barra inferior ofrece «Salir» y el pie del panel tiene sus enlaces', async () => {
    mocks.auth.currentUser = sessionUser;
    renderAt('/panel');
    await screen.findByRole('heading', { name: 'Panel de prueba' });
    const bottom = screen.getByRole('navigation', { name: 'Navegación inferior' });
    expect(within(bottom).getByRole('button', { name: 'Salir' })).toBeInTheDocument();
    expect(within(bottom).getByRole('link', { name: 'Panel' })).toHaveAttribute('aria-current', 'page');
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/perfil');
    expect(within(footer).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('link', { name: /@ana_qa, ir a Mi perfil/ })).toBeInTheDocument();
  });

  it('el menú móvil se abre, anuncia su estado y se cierra con Esc', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const toggle = await screen.findByRole('button', { name: 'Abrir menú' });
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Cerrar menú' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Menú móvil' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Menú móvil' })).not.toBeInTheDocument();
  });
});

describe('Login del prototipo', () => {
  it('«Recordar sesión» desmarcado limita la sesión a la pestaña', async () => {
    const user = userEvent.setup();
    renderAt('/ingreso');
    await user.type(await screen.findByLabelText(/^Correo institucional/, { selector: 'input' }), 'ana@correounivalle.edu.co');
    await user.type(screen.getByLabelText(/^Contraseña/, { selector: 'input' }), 'Prueba123');
    await user.click(screen.getByRole('checkbox', { name: 'Recordar sesión' }));
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(mocks.setPersistence).toHaveBeenCalledWith(mocks.auth, mocks.session);
  });

  it('«¿Olvidaste tu contraseña?» pide el correo y luego envía las instrucciones', async () => {
    const user = userEvent.setup();
    renderAt('/ingreso');
    const email = await screen.findByLabelText(/^Correo institucional/, { selector: 'input' });
    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    expect(email).toHaveAccessibleDescription('Escribe tu correo institucional para enviarte las instrucciones.');
    expect(mocks.sendReset).not.toHaveBeenCalled();

    await user.type(email, 'Ana@Correounivalle.edu.co');
    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    expect(mocks.sendReset).toHaveBeenCalledWith(mocks.auth, 'ana@correounivalle.edu.co');
    expect(await screen.findByText(/te enviamos las instrucciones/)).toBeInTheDocument();
  });
});

describe('Declaración de accesibilidad (US-15)', () => {
  beforeEach(() => { mocks.auth.currentUser = null; });

  it('está publicada en /accesibilidad, enlazada desde el pie de página y sin violaciones de axe', async () => {
    const { default: Accessibility } = await import('../src/pages/Accessibility');
    const { container } = render(
      <MemoryRouter initialEntries={['/accesibilidad']}>
        <AuthProvider>
          <Layout>
            <Routes>
              <Route path="/accesibilidad" element={<Accessibility />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Declaración de accesibilidad' })).toBeInTheDocument();
    expect(document.title).toBe('Declaración de accesibilidad · Aulink');
    for (const name of ['Nuestro compromiso', 'Estado de cumplimiento', 'Qué hicimos para que sea accesible', 'Limitaciones conocidas', 'Cómo lo evaluamos', '¿Encontraste una barrera?']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /Reportar un problema de accesibilidad/ })).toHaveAttribute('target', '_blank');
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Accesibilidad' })).toHaveAttribute('href', '/accesibilidad');
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
