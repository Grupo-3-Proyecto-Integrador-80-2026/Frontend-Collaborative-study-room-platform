import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Mic, MicOff, MonitorOff, MonitorUp, ShieldAlert, ShieldCheck, Users, Video, VideoOff } from 'lucide-react';
import type { Participant } from '../services/roomEvents';
import type { Medium } from '../services/roomCall';
import { computeStageLayout, type Rect } from '../utils/stageLayout';

/** Nombre que lee el lector de pantalla en cada recuadro de la cuadrícula. */
function describeTile(person: Participant, self: boolean, host: boolean, presenting: boolean) {
  return `Video de ${person.displayName}${self ? ' (tú)' : ''}${host ? ', anfitrión' : ''}, `
    + `micrófono ${person.audioEnabled ? 'activo' : 'apagado'}, cámara ${person.videoEnabled ? 'activa' : 'apagada'}`
    + (presenting ? ', compartiendo pantalla' : '');
}

type Roster = Map<string, string>;
const rosterOf = (people: Participant[]): Roster => new Map(people.map(person => [person.uid, person.displayName]));
const sameRoster = (a: Roster, b: Roster) => a.size === b.size && [...a].every(([uid, name]) => b.get(uid) === name);

type MediaSnapshot = Map<string, { name: string; audio: boolean; video: boolean }>;
const mediaOf = (people: Participant[]): MediaSnapshot =>
  new Map(people.map(person => [person.uid, { name: person.displayName, audio: person.audioEnabled, video: person.videoEnabled }]));
const sameMedia = (a: MediaSnapshot, b: MediaSnapshot) =>
  a.size === b.size && [...a].every(([uid, s]) => {
    const other = b.get(uid);
    return other && other.audio === s.audio && other.video === s.video;
  });

function usePresenceAnnouncement(people: Participant[], uid: string) {
  const current = rosterOf(people);
  const [roster, setRoster] = useState(current);
  const [notice, setNotice] = useState({ id: 0, text: '' });
  if (!sameRoster(roster, current)) {
    setRoster(current);
    if (roster.size > 0 && current.size > 0) {
      const joined = [...current].filter(([id]) => id !== uid && !roster.has(id)).map(([, name]) => `${name} entró a la sala`);
      const left = [...roster].filter(([id]) => id !== uid && !current.has(id)).map(([, name]) => `${name} salió de la sala`);
      if (joined.length || left.length) setNotice({ id: notice.id + 1, text: `${[...joined, ...left].join('. ')}.` });
    }
  }
  return notice;
}

function useMediaAnnouncement(people: Participant[], uid: string) {
  const current = mediaOf(people);
  const [previous, setPrevious] = useState(current);
  const [notice, setNotice] = useState({ id: 0, text: '' });
  if (!sameMedia(previous, current)) {
    setPrevious(current);
    if (previous.size > 0 && current.size > 0) {
      const events: string[] = [];
      for (const [id, state] of current) {
        if (id === uid) continue;
        const prev = previous.get(id);
        if (!prev) continue;
        if (prev.audio !== state.audio) {
          events.push(`${state.name} ${state.audio ? 'activó su micrófono' : 'silenció su micrófono'}`);
        }
        if (prev.video !== state.video) {
          events.push(`${state.name} ${state.video ? 'activó su cámara' : 'apagó su cámara'}`);
        }
      }
      if (events.length) setNotice({ id: notice.id + 1, text: `${events.join('. ')}.` });
    }
  }
  return notice;
}

function usePresenterAnnouncement(people: Participant[], presenterUid: string | null, uid: string) {
  const presenterName = presenterUid ? people.find(p => p.uid === presenterUid)?.displayName : undefined;
  const [prev, setPrev] = useState<{ uid: string | null; name?: string }>({ uid: null });
  const [notice, setNotice] = useState({ id: 0, text: '' });

  if (prev.uid !== presenterUid) {
    setPrev({ uid: presenterUid, name: presenterName });
    if (presenterUid) {
      const text = presenterUid === uid
        ? 'Estás presentando tu pantalla.'
        : `${presenterName || 'Un participante'} está presentando su pantalla.`;
      setNotice({ id: notice.id + 1, text });
    } else if (prev.uid) {
      const text = prev.uid === uid
        ? 'Dejaste de presentar tu pantalla.'
        : `${prev.name || 'El expositor'} dejó de presentar su pantalla.`;
      setNotice({ id: notice.id + 1, text });
    }
  }
  return notice;
}

const chip = 'tile-chip inline-flex shrink-0 items-center gap-1 rounded-full border font-medium leading-none';

/** Estado del micrófono y la cámara en el recuadro: el mismo tamaño y forma en todos los recuadros. */
export function MediaBadges({ audioEnabled, videoEnabled }: Pick<Participant, 'audioEnabled' | 'videoEnabled'>) {
  const Camera = videoEnabled ? Video : VideoOff;
  const Microphone = audioEnabled ? Mic : MicOff;
  return <span className="flex shrink-0 items-center gap-1">
    <span className={`${chip} border-slate-500 bg-slate-950/80 text-slate-100`}>
      <Camera className="tile-chip-icon" aria-hidden="true" /><span className="tile-wide-only">{videoEnabled ? 'Cám' : 'Sin cám'}</span>
    </span>
    <span className={`${chip} ${audioEnabled ? 'border-emerald-500 bg-emerald-950/90 text-emerald-200' : 'border-rose-400 bg-rose-950/90 text-rose-100'}`}>
      <Microphone className="tile-chip-icon" aria-hidden="true" /><span className="tile-wide-only">{audioEnabled ? 'Mic on' : 'Mic off'}</span>
    </span>
  </span>;
}

/** Tamaño del área del escenario; se mide antes de pintar para no mostrar un salto. */
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = (width: number, height: number) => setSize(previous =>
      Math.abs(previous.width - width) < 0.5 && Math.abs(previous.height - height) < 0.5 ? previous : { width, height });
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width, entry.contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

/** Color estable por persona para los avatares de «Ver a todos» (texto blanco con contraste AA). */
const AVATAR_TONES = ['bg-teal-700', 'bg-orange-700', 'bg-emerald-700', 'bg-sky-700', 'bg-fuchsia-700', 'bg-rose-700', 'bg-indigo-600'];
const avatarTone = (key: string) => AVATAR_TONES[[...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_TONES.length];

/** Espacio «+N»: iniciales de quienes no caben, cuántos son y un botón para verlos a todos. */
function OverflowTile({ hidden, count, onShow }: { hidden: Participant[]; count: number; onShow?: () => void }) {
  return <button type="button" onClick={onShow}
    className="group size-full grid place-content-center justify-items-center gap-1.5 p-2 text-white hover:bg-slate-800/80 transition-colors cursor-pointer">
    <span aria-hidden="true" className="flex items-center -space-x-2">
      {hidden.slice(0, 3).map(person => (
        <span key={person.uid} className={`tile-stack-avatar tile-stack-face grid place-items-center rounded-full border-2 border-slate-900 font-bold ${avatarTone(person.uid)}`}>
          {initials(person.displayName)}
        </span>
      ))}
      <span className="tile-stack-avatar grid place-items-center rounded-full border-2 border-slate-900 bg-indigo-600 font-bold tabular-nums">+{count}</span>
    </span>
    <span className="inline-flex items-center gap-1 text-sm font-bold group-hover:text-indigo-200 transition-colors">
      <Users className="tile-chip-icon text-indigo-300" aria-hidden="true" />
      Ver a todos<span className="sr-only"> ({count} participantes más)</span>
    </span>
    <span aria-hidden="true" className="tile-wide-only text-xs text-slate-300 tabular-nums">
      {count} {count === 1 ? 'participante más' : 'participantes más'}
    </span>
  </button>;
}

export function RoomStage({
  people, uid, ownerId, presenterUid = null, speakingUids, connected, unavailable,
  permissionDenied = null, onRetryPermission, onDismissPermission,
  screenError = null, onDismissScreenError, onShowParticipants, obscured = false, media, controls,
}: {
  people: Participant[]; uid: string; ownerId: string; presenterUid?: string | null;
  speakingUids?: Set<string>;
  connected: boolean; unavailable: boolean;
  permissionDenied?: Medium | null; onRetryPermission?: () => void; onDismissPermission?: () => void;
  screenError?: string | null; onDismissScreenError?: () => void;
  /** Abre la lista de participantes desde el espacio «+N». */
  onShowParticipants?: () => void;
  /** El panel de la sala la tapa (celular y tableta): nada de aquí recibe el foco, salvo los avisos. */
  obscured?: boolean;
  media?: (person: Participant) => ReactNode; controls?: ReactNode;
}) {
  const notice = usePresenceAnnouncement(people, uid);
  const mediaNotice = useMediaAnnouncement(people, uid);
  const presenterNotice = usePresenterAnnouncement(people, presenterUid, uid);
  const [stripHidden, setStripHidden] = useState(false);
  const [bodyRef, size] = useElementSize<HTMLDivElement>();

  const presenter = presenterUid ? people.find(person => person.uid === presenterUid) ?? null : null;
  const orderedPeople = presenter
    ? [presenter, ...people.filter(person => person.uid !== presenter.uid)]
    : people;
  const layout = computeStageLayout({
    count: orderedPeople.length, presenting: Boolean(presenter),
    width: size.width, height: size.height, stripHidden,
  });
  const place = (rect: Rect) => ({ left: rect.x, top: rect.y, width: rect.w, height: rect.h });
  const tileBase = 'room-tile isolate overflow-hidden rounded-xl border bg-gradient-to-br from-slate-800 to-slate-950';
  // Misma curva que el panel: el cambio a presentación y el reacomodo se sienten continuos.
  const positioned = 'absolute transition-[left,top,width,height] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none';

  return <section aria-label="Entorno de sala" className="room-stage flex-1 min-w-0 min-h-0 flex flex-col bg-slate-950 text-white">
    <header inert={obscured} className="flex min-h-11 items-center justify-between gap-2 px-3 sm:px-4 pt-2 shrink-0">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-slate-300">
        <h2 className="sr-only">Entorno de sala</h2>
        <Users size={15} className="text-slate-400 shrink-0" aria-hidden="true" />
        <span role="status" className="min-w-0 truncate">{unavailable ? 'Conexión interrumpida' : connected
          ? `${people.length} ${people.length === 1 ? 'persona conectada' : 'personas conectadas'}` : 'Conectando…'}</span>
        {connected && people.length === 1 && (
          <span className="min-w-0 truncate text-slate-400">· Solo estás tú. Comparte el ID para invitar a alguien.</span>
        )}
      </div>
      {presenter && (
        <div className="flex min-w-0 shrink items-center justify-end gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-indigo-400 bg-indigo-950 px-3 py-1 text-xs font-semibold text-indigo-100">
            <MonitorUp size={14} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{presenter.uid === uid ? 'Estás presentando' : `${presenter.displayName} está presentando`}</span>
          </span>
          {people.length > 1 && (
            <button type="button" onClick={() => setStripHidden(hidden => !hidden)}
              aria-label={stripHidden ? 'Mostrar participantes' : 'Ocultar participantes'}
              title={stripHidden ? 'Mostrar participantes' : 'Ocultar participantes'}
              className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-slate-500 bg-slate-800 px-2.5 text-xs font-semibold text-white hover:bg-slate-700 transition-colors cursor-pointer">
              <Users size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{stripHidden ? 'Mostrar participantes' : 'Ocultar participantes'}</span>
            </button>
          )}
        </div>
      )}
    </header>

    <div ref={bodyRef} inert={obscured} className="relative flex-1 min-h-0 mx-3 sm:mx-4 my-2">
      <ul
        className={layout ? 'absolute inset-0' : 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]'}
        data-has-presenter={Boolean(presenter) || undefined}
        aria-label="Cuadrícula de participantes"
      >
        {orderedPeople.map((person, index) => {
          const presenting = person.uid === presenterUid || Boolean(person.screenSharing);
          const isSpeaking = speakingUids ? speakingUids.has(person.uid) : person.audioEnabled;
          const rect = layout ? layout.tiles[index] : undefined;
          return (
            <li key={person.uid} data-presenter={presenting || undefined}
              // Fuera de la vista el recuadro sigue montado: su audio se sigue escuchando.
              hidden={rect === null}
              style={rect ? place(rect) : undefined}
              className={`${tileBase} ${rect ? positioned : 'relative aspect-video'} ${
                presenting ? 'border-indigo-400' : isSpeaking ? 'border-emerald-500' : 'border-slate-700'
              }`}>
              <p className="sr-only">{describeTile(person, person.uid === uid, person.uid === ownerId, presenting)}</p>
              <div aria-hidden="true" className="absolute inset-0 grid place-content-center justify-items-center gap-1 p-2">
                <span className="tile-avatar grid place-items-center rounded-full border border-indigo-400 bg-indigo-600 font-bold">
                  {initials(person.displayName)}
                </span>
                <span className="tile-wide-only text-center text-xs text-slate-300">
                  {presenting ? 'Presentando pantalla' : person.videoEnabled ? 'Cámara activa' : 'Cámara apagada'}
                </span>
              </div>
              {media?.(person)}
              <div aria-hidden="true" className="absolute left-2 top-2 flex gap-1.5">
                {person.uid === ownerId && (
                  <span className={`${chip} border-slate-600 bg-slate-950/90 text-indigo-200`}>
                    <ShieldCheck className="tile-chip-icon" /><span className="tile-wide-only">Anfitrión</span>
                  </span>
                )}
                {presenting && (
                  <span className={`${chip} border-indigo-400 bg-indigo-700/95 font-semibold text-white`}>
                    <MonitorUp className="tile-chip-icon" /><span className="tile-wide-only">Presentando</span>
                  </span>
                )}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent px-2 pb-1.5 pt-5">
                <strong className="tile-name min-w-0 truncate">{person.displayName}{person.uid === uid && ' (tú)'}</strong>
                <MediaBadges {...person} />
              </div>
            </li>
          );
        })}
        {layout?.overflow && (
          <li style={place(layout.overflow.rect)} className={`${tileBase} ${positioned} border-indigo-400/50 hover:border-indigo-300`}>
            <OverflowTile count={layout.overflow.count} onShow={onShowParticipants}
              hidden={orderedPeople.filter((_, index) => layout.tiles[index] === null)} />
          </li>
        )}
      </ul>

      {(permissionDenied || screenError) && (
        <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-slate-950/70 p-2">
          {permissionDenied && (
            <div role="alert" className="w-full max-w-xl rounded-2xl border border-amber-500/60 bg-slate-900/95 p-5 sm:p-6 text-center shadow-lg">
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl border border-amber-500/40 bg-amber-950 text-amber-300" aria-hidden="true">
                <ShieldAlert size={24} />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                Permisos de cámara o micrófono denegados
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-200 [text-wrap:pretty]">
                El navegador bloqueó el acceso a tu {permissionDenied === 'audio' ? 'micrófono' : 'cámara'}. Concede los permisos en la barra del navegador o continúa sin cámara ni micrófono.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {onRetryPermission && (
                  <button type="button" onClick={onRetryPermission}
                    className="min-h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer">
                    Volver a solicitar permisos
                  </button>
                )}
                {onDismissPermission && (
                  <button type="button" onClick={onDismissPermission}
                    className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-slate-500 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer">
                    <VideoOff size={16} aria-hidden="true" />
                    <span>Continuar sin cámara ni micrófono</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {screenError && (
            <div role="alert" className="w-full max-w-xl rounded-2xl border border-rose-500/60 bg-slate-900/95 p-5 sm:p-6 text-center shadow-lg">
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl border border-rose-500/40 bg-rose-950 text-rose-300" aria-hidden="true">
                <MonitorOff size={24} />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">No se puede compartir pantalla</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-200 [text-wrap:pretty]">{screenError}</p>
              {onDismissScreenError && (
                <div className="mt-5 flex justify-center">
                  <button type="button" onClick={onDismissScreenError}
                    className="min-h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer">
                    Volver a la sala
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>

    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={notice.id}>{notice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={mediaNotice.id}>{mediaNotice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={presenterNotice.id}>{presenterNotice.text}</span></p>
    <div inert={obscured} className="contents">{controls}</div>
  </section>;
}
