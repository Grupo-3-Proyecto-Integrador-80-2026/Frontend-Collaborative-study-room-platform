import { useState, type ReactNode } from 'react';
import { Mic, MicOff, MonitorOff, MonitorUp, ShieldAlert, ShieldCheck, Users, Video, VideoOff } from 'lucide-react';
import type { Participant } from '../services/roomEvents';
import type { Medium } from '../services/roomCall';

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

export function MediaBadges({ audioEnabled, videoEnabled }: Pick<Participant, 'audioEnabled' | 'videoEnabled'>) {
  const Camera = videoEnabled ? Video : VideoOff;
  const Microphone = audioEnabled ? Mic : MicOff;
  return <span className="flex flex-wrap gap-1 text-xs">
    <span className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-950/75 px-1.5 py-0.5">
      <Camera size={13} aria-hidden="true" />{videoEnabled ? 'Cám' : 'Sin cám'}
    </span>
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${audioEnabled ? 'bg-emerald-950/90 text-emerald-300 border-emerald-600' : 'bg-amber-950/90 text-amber-200 border-amber-600'}`}>
      <Microphone size={13} aria-hidden="true" />{audioEnabled ? 'Mic on' : 'Mic off'}
    </span>
  </span>;
}

export function RoomStage({
  people, uid, ownerId, presenterUid = null, speakingUids, connected, unavailable,
  permissionDenied = null, onRetryPermission, onDismissPermission,
  screenError = null, onDismissScreenError, media, controls,
}: {
  people: Participant[]; uid: string; ownerId: string; presenterUid?: string | null;
  speakingUids?: Set<string>;
  connected: boolean; unavailable: boolean;
  permissionDenied?: Medium | null; onRetryPermission?: () => void; onDismissPermission?: () => void;
  screenError?: string | null; onDismissScreenError?: () => void;
  media?: (person: Participant) => ReactNode; controls?: ReactNode;
}) {
  const notice = usePresenceAnnouncement(people, uid);
  const mediaNotice = useMediaAnnouncement(people, uid);
  const presenterNotice = usePresenterAnnouncement(people, presenterUid, uid);

  const presenter = presenterUid ? people.find(person => person.uid === presenterUid) ?? null : null;
  const orderedPeople = presenter
    ? [presenter, ...people.filter(person => person.uid !== presenter.uid)]
    : people;

  return <section aria-label="Entorno de sala" className="room-stage flex-1 min-w-0 min-h-0 flex flex-col bg-slate-950 text-white">
    <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-1 shrink-0">
      <div className="flex items-center gap-2 text-xs text-slate-300">
        <h2 className="sr-only">Entorno de sala</h2>
        <Users size={15} className="text-slate-400 shrink-0" aria-hidden="true" />
        <span role="status">{unavailable ? 'Conexión interrumpida' : connected
          ? `${people.length} ${people.length === 1 ? 'persona conectada' : 'personas conectadas'}` : 'Conectando…'}</span>
      </div>
      {presenter && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400 bg-indigo-950 px-3 py-1 text-xs font-semibold text-indigo-100">
          <MonitorUp size={14} aria-hidden="true" />
          <span>{presenter.uid === uid ? 'Estás presentando' : `${presenter.displayName} está presentando`}</span>
        </span>
      )}
    </header>

    <div className="flex-1 min-h-0 flex flex-col items-center px-4 sm:px-6 py-2 overflow-y-auto">
      {permissionDenied && (
        <div role="alert" className="mb-4 w-full max-w-xl rounded-2xl border border-amber-500/60 bg-slate-900/95 p-6 text-center shadow-lg">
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
        <div role="alert" className="mb-4 w-full max-w-xl rounded-2xl border border-rose-500/60 bg-slate-900/95 p-6 text-center shadow-lg">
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

      <ul
        className="room-tiles w-full mx-auto my-auto grid gap-3"
        data-single={people.length === 1 && !presenter ? 'true' : undefined}
        data-many={people.length > 4}
        data-has-presenter={Boolean(presenter) || undefined}
        aria-label="Cuadrícula de participantes"
      >
        {orderedPeople.map(person => {
          const presenting = person.uid === presenterUid || Boolean(person.screenSharing);
          const isSpeaking = speakingUids ? speakingUids.has(person.uid) : person.audioEnabled;
          return (
            <li key={person.uid} data-presenter={presenting || undefined}
              className={`relative isolate aspect-video overflow-hidden rounded-xl border bg-gradient-to-br from-slate-800 to-slate-950 ${
                presenting ? 'border-indigo-400 max-h-[58dvh] w-full' : isSpeaking ? 'border-emerald-500' : 'border-slate-700'
              }`}>
              <p className="sr-only">{describeTile(person, person.uid === uid, person.uid === ownerId, presenting)}</p>
              <div aria-hidden="true" className="absolute inset-0 grid place-content-center">
                <span aria-hidden="true" className={`mx-auto grid place-items-center rounded-full border border-indigo-400 bg-indigo-600 font-bold ${
                  people.length <= 2 ? 'size-16 sm:size-20 text-lg sm:text-xl' : 'size-14'
                }`}>
                  {person.displayName.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
                </span>
                <span className="mt-1 text-center text-xs text-slate-300">
                  {presenting ? 'Presentando pantalla' : person.videoEnabled ? 'Cámara activa' : 'Cámara apagada'}
                </span>
              </div>
              {media?.(person)}
              <div aria-hidden="true" className="absolute left-2 top-2 flex flex-wrap gap-1.5">
                {person.uid === ownerId && (
                  <span className="inline-flex items-center gap-1 rounded bg-slate-950/90 px-2 py-1 text-xs text-indigo-200">
                    <ShieldCheck size={12} /> Anfitrión
                  </span>
                )}
                {presenting && (
                  <span className="inline-flex items-center gap-1 rounded bg-indigo-700/95 px-2 py-1 text-xs font-semibold text-white">
                    <MonitorUp size={12} /> Presentando
                  </span>
                )}
              </div>
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-1 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent px-3 pb-2 pt-5">
                <strong className="min-w-0 truncate text-sm">{person.displayName}{person.uid === uid && ' (tú)'}</strong>
                <MediaBadges {...person} />
              </div>
            </li>
          );
        })}
      </ul>
      {connected && people.length === 1 && (
        <p className="mt-3 mb-1 text-sm text-slate-300 text-center shrink-0">
          Solo estás tú. Comparte el ID para invitar a alguien.
        </p>
      )}
    </div>

    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={notice.id}>{notice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={mediaNotice.id}>{mediaNotice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={presenterNotice.id}>{presenterNotice.text}</span></p>
    {controls}
  </section>;
}