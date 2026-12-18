import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Radio,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Users,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { roomsApi, type Room } from '../services/api';
import { formatRoomDate } from '../utils/formatDate';
import { APP_NAME } from '../components/layout/AppHeader';
import { Button } from '../components/ui/Button';
import heroImage from '../assets/images/hero-study-room.jpg';
import groupImage from '../assets/images/study-group-session.jpg';

type Mode = 'all' | 'silent' | 'discussion' | 'pomodoro';
type RoleFilter = 'all' | 'Anfitrión' | 'Participante';
type LoadState = 'loading' | 'ready' | 'error';

const SAMPLE_ROOMS = [
  {
    id: 'r1',
    title: 'Cálculo Multivariable · Preparación Parcial 2',
    faculty: 'Ingeniería y Ciencias',
    participants: 4,
    maxParticipants: 8,
    mode: 'silent' as Mode,
    modeLabel: 'Sala Silenciosa',
    topic: 'Integrales dobles e iteradas',
  },
  {
    id: 'r2',
    title: 'Estructuras de Datos y Algoritmos',
    faculty: 'Ingeniería de Sistemas',
    participants: 7,
    maxParticipants: 10,
    mode: 'discussion' as Mode,
    modeLabel: 'Debate y Pizarra',
    topic: 'Árboles AVL y Grafos BFS',
  },
  {
    id: 'r3',
    title: 'Física II · Dinámica y Electromagnetismo',
    faculty: 'Ciencias Naturales',
    participants: 5,
    maxParticipants: 6,
    mode: 'pomodoro' as Mode,
    modeLabel: 'Pomodoro 25/5 min',
    topic: 'Ley de Gauss y flujo de campo',
  },
  {
    id: 'r4',
    title: 'Bioquímica Celular · Repaso de Enzimas',
    faculty: 'Salud y Medicina',
    participants: 3,
    maxParticipants: 6,
    mode: 'discussion' as Mode,
    modeLabel: 'Discusión Abierta',
    topic: 'Cinética enzimática de Michaelis-Menten',
  },
];

const FILTERS: Array<{ value: Mode; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'silent', label: 'Modo Silencio' },
  { value: 'discussion', label: 'Debate Abierto' },
  { value: 'pomodoro', label: 'Pomodoro 25/5' },
];

const ROLE_FILTERS: Array<{ value: RoleFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'Anfitrión', label: 'Anfitrión' },
  { value: 'Participante', label: 'Participante' },
];

const FEATURES = [
  {
    icon: Share2,
    tone: 'bg-indigo-50 text-indigo-600',
    title: 'Pizarra Colaborativa y Soporte TeX',
    text: 'Dibuja diagramas de cuerpo libre, esquemas de bases de datos y ecuaciones simultáneamente con tu grupo.',
  },
  {
    icon: Clock,
    tone: 'bg-emerald-50 text-emerald-700',
    title: 'Pomodoro Sincronizado Grupal',
    text: 'Rondas estructuradas de 25 minutos de concentración absoluta y 5 minutos de descanso guiado para todos en la sala.',
  },
  {
    icon: VolumeX,
    tone: 'bg-amber-50 text-amber-700',
    title: 'Modo Silencio de Biblioteca Estricta',
    text: 'Canales donde se respeta la concentración visual mutua sin interrupciones acústicas, ideal para lecturas densas.',
  },
];

const METRICS = [
  { value: '12.450+', label: 'Horas de estudio grupal', accent: false },
  { value: '94,8 %', label: 'Tasa de aprobación en materias críticas', accent: true },
  { value: '18', label: 'Facultades y programas activos', accent: false },
  { value: 'Gratis', label: '100 % abierto para estudiantes', accent: false },
];

const primaryCta =
  'w-full sm:w-auto min-h-12 inline-flex items-center justify-center gap-2 px-6 py-3.5 text-base font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 shadow-sm transition-all hover:shadow hover:-translate-y-0.5';
const secondaryCta =
  'w-full sm:w-auto min-h-12 inline-flex items-center justify-center gap-2 px-5 py-3.5 text-base font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors';
const panelLink =
  'min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors inline-flex items-center justify-center gap-2 shadow-sm';

const byNewest = (a: Room, b: Room) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ─── Portada ────────────────────────────────────────────────────────────────

interface HeroProps {
  title: string;
  lead: string;
  actions: React.ReactNode;
  overlay: { title: string; badge?: string; text: string; live?: boolean };
}

function Hero({ title, lead, actions, overlay }: HeroProps) {
  return (
    <section aria-labelledby="home-title" className="relative overflow-hidden bg-gradient-to-b from-indigo-50/70 via-white to-slate-50 pt-8 pb-14 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-24 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 flex flex-col justify-center w-full">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-indigo-700 uppercase tracking-wider mb-3 sm:mb-4">
              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" aria-hidden="true" />
              <span>{APP_NAME} · Comunidad Universitaria</span>
              <span aria-hidden="true">·</span>
              <span>Semestre 2026</span>
            </p>

            <h1 id="home-title" className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-snug sm:leading-tight lg:leading-tight [text-wrap:pretty] break-words mb-4 sm:mb-5">
              {title}
            </h1>

            <p className="text-sm sm:text-base md:text-lg text-slate-600 leading-relaxed [text-wrap:pretty] max-w-2xl mb-6 sm:mb-8">{lead}</p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 w-full">{actions}</div>

            <ul className="mt-8 pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-6 text-sm text-slate-600">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Sin software adicional requerido</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Verificación institucional segura</span>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Salas 24/7 con control de ruido</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-5 relative w-full">
            <div className="relative rounded-2xl overflow-hidden shadow-lg border border-slate-200 bg-white w-full">
              <img
                src={heroImage}
                alt="Estudiantes en el salón de estudio universitario"
                width={1200}
                height={1200}
                className="w-full h-64 sm:h-80 lg:h-96 object-cover"
              />
              <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 bg-white/95 backdrop-blur-md p-3.5 rounded-xl border border-slate-200 shadow-md">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                    <Radio className={`w-3.5 h-3.5 text-rose-600 shrink-0 ${overlay.live === false ? '' : 'animate-pulse'}`} aria-hidden="true" />
                    <span className="truncate">{overlay.title}</span>
                  </span>
                  {overlay.badge && <span className="text-slate-600 font-mono text-[11px] tabular-nums shrink-0 ml-2">{overlay.badge}</span>}
                </div>
                <p className="text-xs text-slate-600 line-clamp-1">{overlay.text}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// Mientras Firebase confirma la sesión no se muestra la portada de invitado
// para no hacerla parpadear antes de la de un estudiante con sesión.
function HeroPlaceholder() {
  return (
    <section aria-busy="true" aria-label="Inicio" className="bg-gradient-to-b from-indigo-50/70 via-white to-slate-50 pt-8 pb-14 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-24 border-b border-slate-200">
      <p role="status" className="sr-only">Cargando tu inicio...</p>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-hidden="true">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center animate-pulse">
          <div className="lg:col-span-7 w-full">
            <div className="h-3 bg-indigo-100 rounded w-64 max-w-full mb-5" />
            <div className="h-10 bg-slate-200 rounded-xl w-full mb-3" />
            <div className="h-10 bg-slate-200 rounded-xl w-3/4 mb-6" />
            <div className="h-4 bg-slate-100 rounded w-full mb-2" />
            <div className="h-4 bg-slate-100 rounded w-5/6 mb-8" />
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <div className="h-12 bg-indigo-100 rounded-xl w-full sm:w-52" />
              <div className="h-12 bg-slate-100 rounded-xl w-full sm:w-44" />
            </div>
          </div>
          <div className="lg:col-span-5 w-full">
            <div className="h-64 sm:h-80 lg:h-96 bg-slate-200 rounded-2xl w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Sección de salas (cabecera, filtros y buscador comunes) ────────────────

interface RoomsSectionProps<T extends string> {
  eyebrow: string;
  title: string;
  filterLabel: string;
  filters: Array<{ value: T; label: string }>;
  filter: T;
  onFilter: (value: T) => void;
  searchLabel: string;
  placeholder: string;
  query: string;
  onQuery: (value: string) => void;
  status: string;
  busy?: boolean;
  children: React.ReactNode;
}

function RoomsSection<T extends string>({
  eyebrow, title, filterLabel, filters, filter, onFilter, searchLabel, placeholder, query, onQuery, status, busy, children,
}: RoomsSectionProps<T>) {
  return (
    <section id="salas" aria-labelledby="rooms-title" aria-busy={busy || undefined} className="py-10 sm:py-14 bg-white border-b border-slate-200 scroll-mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wider mb-1">{eyebrow}</p>
            <h2 id="rooms-title" className="text-xl sm:text-2xl md:text-3xl font-bold text-slate-900 tracking-tight [text-wrap:pretty]">
              {title}
            </h2>
          </div>

          <div role="group" aria-label={filterLabel} className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 p-1.5 bg-slate-100 rounded-xl w-full sm:w-fit xl:w-auto">
            {filters.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filter === option.value}
                onClick={() => onFilter(option.value)}
                className={`min-h-11 px-3 sm:px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  filter === option.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mb-6">
          <label htmlFor="room-search" className="sr-only">
            {searchLabel}
          </label>
          <Search className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            id="room-search"
            type="search"
            placeholder={placeholder}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            className="w-full min-h-12 pl-11 pr-4 py-3 text-base sm:text-sm bg-slate-50 border border-slate-500 rounded-xl focus:bg-white transition-all"
          />
        </div>

        <p role="status" className="sr-only">
          {status}
        </p>

        {children}
      </div>
    </section>
  );
}

// ─── Invitado: salas de ejemplo ─────────────────────────────────────────────

// Las salas de esta vista son ejemplos ilustrativos; «Entrar» lleva al acceso.
function GuestHome() {
  const [filter, setFilter] = useState<Mode>('all');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const rooms = SAMPLE_ROOMS.filter(
    (room) =>
      (filter === 'all' || room.mode === filter) &&
      (!q || [room.title, room.topic, room.faculty].some((text) => text.toLowerCase().includes(q)))
  );

  return (
    <>
      <Hero
        title="Estudia en equipo, resuelve dudas y alcanza tus metas académicas"
        lead="Salas de estudio colaborativas con pizarras virtuales sincrónicas, temporizadores Pomodoro compartidos y notas académicas sincronizadas entre compañeros de universidad."
        actions={
          <>
            <Link to="/ingreso" className={primaryCta}>
              <span>Unirse a una sala ahora</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link to="/registro" className={secondaryCta}>
              Crear cuenta
            </Link>
          </>
        }
        overlay={{
          title: 'Sala en vivo: Cálculo Multivariable',
          badge: '4 / 8 cupos',
          text: 'Repaso de coordenadas polares y multiplicadores de Lagrange.',
        }}
      />

      <RoomsSection
        eyebrow="Ambientes colaborativos abiertos"
        title="Salas de estudio activas en este momento"
        filterLabel="Filtrar salas por modo"
        filters={FILTERS}
        filter={filter}
        onFilter={setFilter}
        searchLabel="Buscar salas por materia, tema o facultad"
        placeholder="Buscar por materia, tema o facultad (ej. Cálculo, Física, Algoritmos)..."
        query={query}
        onQuery={setQuery}
        status={rooms.length === 1 ? '1 sala encontrada' : `${rooms.length} salas encontradas`}
      >
        {rooms.length === 0 ? (
          <div className="p-6 sm:p-8 bg-slate-50 rounded-2xl border border-slate-200 text-center">
            <h3 className="text-base font-bold text-slate-900 mb-1">No encontramos salas con ese criterio</h3>
            <p className="text-sm text-slate-600">Prueba con otra materia o elige «Todas».</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
            {rooms.map((room) => (
              <li key={room.id}>
                <article
                  aria-labelledby={`sample-${room.id}`}
                  className="group h-full p-5 bg-slate-50/80 hover:bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 mb-2.5">
                      <span className="font-medium truncate">{room.faculty}</span>
                      <span className="font-mono text-indigo-700 font-medium shrink-0">
                        {room.participants}/{room.maxParticipants} estudiantes
                      </span>
                    </div>
                    <h3 id={`sample-${room.id}`} className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition-colors [text-wrap:pretty] mb-2">
                      {room.title}
                    </h3>
                    <p className="text-sm text-slate-600 mb-4 [text-wrap:pretty]">{room.topic}</p>
                  </div>
                  <div className="pt-3.5 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">{room.modeLabel}</span>
                    <Link
                      to="/ingreso"
                      aria-label={`Entrar a la sala ${room.title}`}
                      className="min-h-11 px-3.5 py-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1.5 rounded-lg hover:bg-indigo-50/60 transition-colors"
                    >
                      <span>Entrar</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </RoomsSection>
    </>
  );
}

// ─── Con sesión: las salas reales del Panel ─────────────────────────────────

// Misma fuente que el Panel (GET /api/rooms), de la más reciente a la más antigua.
function useMyRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    roomsApi
      .listMine()
      .then((res) => {
        if (!active) return;
        setRooms([...res.rooms].sort(byNewest));
        setLoadState('ready');
      })
      .catch(() => {
        if (active) setLoadState('error');
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const retry = () => {
    setLoadState('loading');
    setReloadKey((key) => key + 1);
  };

  return { rooms, loadState, retry };
}

function MemberHome({ uid, firstName }: { uid: string; firstName: string }) {
  const { rooms, loadState, retry } = useMyRooms();
  const [filter, setFilter] = useState<RoleFilter>('all');
  const [query, setQuery] = useState('');

  const roleOf = (room: Room) => (room.ownerId === uid ? 'Anfitrión' : 'Participante');
  const q = query.trim().toLowerCase();
  const visible = rooms.filter((room) => {
    const role = roleOf(room);
    return (
      (filter === 'all' || role === filter) &&
      (!q || [room.name, room.id, role, formatRoomDate(room.createdAt)].some((text) => text.toLowerCase().includes(q)))
    );
  });

  const overlay =
    loadState === 'loading'
      ? { title: 'Cargando tus salas...', text: 'Sincronizando con tu Panel.', live: false }
      : loadState === 'error'
        ? { title: 'No pudimos cargar tus salas', text: 'Revisa tu conexión e inténtalo de nuevo.', live: false }
        : rooms.length === 0
          ? { title: 'Aún no tienes salas', badge: '0 salas', text: 'Crea una sala desde tu Panel para verla aquí.', live: false }
          : {
              title: `Sala activa: ${rooms[0].name}`,
              badge: plural(rooms.length, 'sala', 'salas'),
              text: 'Sincronizado en tiempo real con tus salas activas del Panel.',
            };

  const status =
    loadState === 'loading'
      ? 'Cargando tus salas activas...'
      : loadState === 'error'
        ? 'No pudimos cargar tus salas activas.'
        : plural(visible.length, 'sala encontrada', 'salas encontradas');

  return (
    <>
      <Hero
        title={`Bienvenido de vuelta, ${firstName}`}
        lead="Tus salas de estudio activas están listas y sincronizadas con tu Panel. Entra directamente con tu equipo o crea un nuevo espacio colaborativo."
        actions={
          <>
            <Link to="/panel" className={primaryCta}>
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Ir a mi Panel</span>
            </Link>
            <a href="#salas" className={secondaryCta}>
              <span>Ver mis salas activas</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </>
        }
        overlay={overlay}
      />

      <RoomsSection
        eyebrow="Sincronizado con tu Panel"
        title="Mis salas de estudio activas en este momento"
        filterLabel="Filtrar mis salas por rol"
        filters={ROLE_FILTERS}
        filter={filter}
        onFilter={setFilter}
        searchLabel="Buscar en mis salas activas por nombre o ID"
        placeholder="Buscar en tus salas activas por nombre, rol o ID..."
        query={query}
        onQuery={setQuery}
        status={status}
        busy={loadState === 'loading'}
      >
        {loadState === 'loading' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5" aria-hidden="true">
            {[1, 2, 3].map((skeleton) => (
              <div key={skeleton} className="p-5 bg-white rounded-2xl border border-slate-200 animate-pulse flex flex-col justify-between min-h-48">
                <div>
                  <div className="flex justify-between items-center mb-3">
                    <div className="h-3 bg-slate-200 rounded w-20" />
                    <div className="h-3 bg-slate-200 rounded w-24" />
                  </div>
                  <div className="h-5 bg-slate-200 rounded w-4/5 mb-3" />
                  <div className="h-12 bg-slate-100 rounded-xl w-full" />
                </div>
                <div className="pt-3 mt-4 border-t border-slate-100 flex justify-end">
                  <div className="h-10 bg-slate-200 rounded-xl w-36" />
                </div>
              </div>
            ))}
          </div>
        ) : loadState === 'error' ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-6 sm:p-8 text-center w-full">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4" aria-hidden="true">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2 [text-wrap:pretty]">No pudimos cargar tus salas de estudio</h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto mb-6 leading-relaxed [text-wrap:pretty]">
              Hubo un problema de conexión al consultar tus salas. Presiona Reintentar para intentarlo de nuevo.
            </p>
            <Button variant="danger" onClick={retry} icon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}>
              Reintentar
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-6 sm:p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3" aria-hidden="true">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-1.5 [text-wrap:pretty]">
              {rooms.length === 0 ? 'No tienes salas activas en este momento' : 'Ninguna sala activa coincide con tu búsqueda'}
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto mb-5 [text-wrap:pretty]">
              {rooms.length === 0
                ? 'Crea una nueva sala o únete con un ID desde tu Panel para verla aquí de inmediato.'
                : 'Ajusta el filtro o limpia el campo de búsqueda para ver todas tus salas del Panel.'}
            </p>
            <Link to="/panel" className={panelLink}>
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Ir al Panel</span>
            </Link>
          </div>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {visible.map((room) => (
              <li key={room.id}>
                <article
                  aria-labelledby={`my-room-${room.id}`}
                  className="group h-full p-5 bg-slate-50/80 hover:bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 mb-2.5">
                      <span className="font-semibold text-indigo-700">{roleOf(room)}</span>
                      <time dateTime={room.createdAt} className="tabular-nums">{formatRoomDate(room.createdAt)}</time>
                    </div>
                    <h3 id={`my-room-${room.id}`} className="text-base sm:text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition-colors [text-wrap:pretty] break-words mb-3">
                      {room.name}
                    </h3>
                    <div className="flex flex-col gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200">
                      <span className="text-xs text-slate-600 font-medium">ID de la sala</span>
                      <span className="font-mono text-sm font-bold text-slate-900 tracking-wide break-all select-all">{room.id}</span>
                    </div>
                  </div>
                  <div className="pt-3.5 border-t border-slate-200 flex justify-end">
                    <Link
                      to={`/salas/${room.id}`}
                      aria-label={`Entrar a la sala ${room.name}`}
                      className="w-full sm:w-auto min-h-11 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                    >
                      <span>Entrar a la sala</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </RoomsSection>
    </>
  );
}

// ─── Página ─────────────────────────────────────────────────────────────────

// Inicio del prototipo: sin sesión muestra salas de ejemplo; con sesión, las
// salas reales del estudiante (las mismas del Panel) y accesos directos.
export default function Home() {
  const { firebaseUser, profile, loading, needsUsername } = useAuth();
  const authPending = loading && !profile;
  const isMember = Boolean(firebaseUser && profile && !needsUsername);

  return (
    <>
      {authPending ? (
        <HeroPlaceholder />
      ) : isMember && firebaseUser ? (
        <MemberHome key={firebaseUser.uid} uid={firebaseUser.uid} firstName={profile?.firstName || 'Estudiante'} />
      ) : (
        <GuestHome />
      )}

      {/* Herramientas */}
      <section id="herramientas" aria-labelledby="tools-title" className="py-12 sm:py-16 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 w-full">
              <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-md w-full">
                <img
                  src={groupImage}
                  alt="Sesión de estudio colaborativo con pizarra interactiva"
                  width={1200}
                  height={800}
                  loading="lazy"
                  className="w-full h-64 sm:h-80 lg:h-96 object-cover"
                />
              </div>
            </div>
            <div className="lg:col-span-6 w-full">
              <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wider mb-2">Herramientas Sincrónicas</p>
              <h2 id="tools-title" className="text-xl sm:text-2xl md:text-3xl font-bold text-slate-900 tracking-tight mb-3 sm:mb-4 [text-wrap:pretty]">
                Diseñado para que ningún estudiante se quede atrás
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mb-6 leading-relaxed [text-wrap:pretty]">
                Nuestras salas de estudio integran pizarras matemáticas con soporte para fórmulas, temporizadores Pomodoro autoritativos y control de sonido adaptativo según el nivel de concentración requerido.
              </p>
              <ul className="space-y-3.5 sm:space-y-4">
                {FEATURES.map(({ icon: Icon, tone, title, text }) => (
                  <li key={title} className="flex items-start gap-3.5 p-4 bg-white rounded-2xl border border-slate-200 w-full shadow-sm">
                    <span className={`w-10 h-10 rounded-xl ${tone} flex items-center justify-center shrink-0`} aria-hidden="true">
                      <Icon className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 [text-wrap:pretty]">{title}</h3>
                      <p className="text-sm text-slate-600 mt-1 [text-wrap:pretty]">{text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Cifras */}
      <section aria-label="Cifras de la comunidad" className="py-10 sm:py-12 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 text-center">
            {METRICS.map((metric) => (
              <div key={metric.label} className="p-5 bg-slate-50/70 sm:bg-transparent rounded-2xl border sm:border-0 border-slate-200/80 flex flex-col-reverse">
                <dt className="text-sm text-slate-600 mt-1.5 [text-wrap:pretty]">{metric.label}</dt>
                <dd className={`text-2xl sm:text-3xl md:text-4xl font-extrabold font-mono tabular-nums ${metric.accent ? 'text-indigo-600' : 'text-slate-900'}`}>
                  {metric.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
