// frontend/src/App.tsx
import React from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute';
import { APP_NAME, AppHeader } from './components/layout/AppHeader';
import { AppFooter } from './components/layout/AppFooter';
import { MobileBottomNav } from './components/layout/MobileBottomNav';

import Home from './pages/Home';
import Register from './pages/Register';
import ChooseUsername from './pages/ChooseUsername';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Room from './pages/Room';
import NotFound from './pages/NotFound';
import Accessibility from './pages/Accessibility';
import ConnectionStatus from './pages/ConnectionStatus';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Inicio',
  '/ingreso': 'Iniciar sesión',
  '/registro': 'Crear cuenta',
  '/registro/usuario': 'Finalizar perfil con Google',
  '/panel': 'Panel',
  '/perfil': 'Mi perfil',
  '/estado': 'Estado de la conexión',
  '/accesibilidad': 'Declaración de accesibilidad',
};

// Contenedor de las pantallas privadas, con los márgenes del prototipo.
const Page: React.FC<{ narrow?: boolean; wide?: boolean; children: React.ReactNode }> = ({ narrow, wide, children }) => (
  <div className={`${narrow ? 'max-w-4xl' : wide ? 'max-w-[1680px]' : 'max-w-7xl'} mx-auto w-full px-4 sm:px-6 lg:px-8 ${wide ? 'py-3 sm:py-5' : 'py-6 sm:py-8'}`}>
    {children}
  </div>
);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { firebaseUser, profile, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState(false);

  const isRoom = /^\/salas\/[^/]+$/.test(location.pathname);
  const currentPage =
    PAGE_TITLES[location.pathname] ||
    (isRoom ? 'Sala' : 'Página no encontrada');

  // La sala pone su propio título, con el nombre de la sala, cuando lo conoce.
  React.useEffect(() => {
    if (!isRoom) document.title = `${currentPage} · ${APP_NAME}`;
  }, [currentPage, isRoom]);

  const handleLogout = async () => {
    setLogoutError(false);
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      setLogoutError(true);
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className={`${isRoom ? 'h-dvh min-h-[22rem] overflow-hidden' : 'min-h-screen'} flex flex-col bg-slate-50 text-slate-800`}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-indigo-600 focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      {!isRoom && (
        <AppHeader
          firebaseUser={firebaseUser}
          profile={profile}
          isLoggingOut={isLoggingOut}
          logoutError={logoutError}
          onLogout={handleLogout}
        />
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={isRoom ? 'flex-1 min-h-0 w-full flex flex-col outline-none' : 'flex-1 w-full outline-none'}
      >
        {children}
      </main>

      {!isRoom && (
        <>
          <AppFooter isLoggedIn={Boolean(firebaseUser)} isLoggingOut={isLoggingOut} onLogout={handleLogout} />
          <MobileBottomNav isLoggedIn={Boolean(firebaseUser)} isLoggingOut={isLoggingOut} onLogout={handleLogout} />
        </>
      )}
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/estado" element={<ConnectionStatus />} />
            <Route path="/accesibilidad" element={<Accessibility />} />

            {/* Rutas exclusivas para usuarios sin sesión */}
            <Route
              path="/registro"
              element={
                <PublicOnlyRoute>
                  <Register />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/ingreso"
              element={
                <PublicOnlyRoute>
                  <Login />
                </PublicOnlyRoute>
              }
            />

            {/* Flujo Username Obligatorio tras Google (US-02) */}
            <Route
              path="/registro/usuario"
              element={
                <ProtectedRoute>
                  <ChooseUsername />
                </ProtectedRoute>
              }
            />

            {/* Rutas Privadas Protegidas */}
            <Route
              path="/panel"
              element={
                <ProtectedRoute>
                  <Page><Dashboard /></Page>
                </ProtectedRoute>
              }
            />

            <Route
              path="/perfil"
              element={
                <ProtectedRoute>
                  <Page narrow><Profile /></Page>
                </ProtectedRoute>
              }
            />

            <Route
              path="/salas/:id"
              element={
                <ProtectedRoute>
                  <Room />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  );
}