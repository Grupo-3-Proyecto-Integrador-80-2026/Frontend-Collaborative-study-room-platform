import { useState, type ReactNode } from 'react';
import { Mic, MicOff, MonitorUp, ShieldCheck, Video, VideoOff } from 'lucide-react';
import type { Participant } from '../services/roomEvents';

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

/**
 * Anuncia por nombre quién entra o sale. Al entrar o reconectar la lista llega
 * completa (o se vacía al perder la conexión): eso no se anuncia como entradas.
 */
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

/** Anuncia cambios remotos de micrófono y cámara sin mover el foco. */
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

/** Anuncia quién inicia o detiene la presentación de pantalla. */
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
    <span className="inline-flex items-center gap-1 rounded border border-slate-500 px-1.5 py-0.5">
      <Camera size={13} aria-hidden="true" />{videoEnabled ? 'Cám' : 'Sin cám'}
    </span>
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${audioEnabled ? 'text-emerald-300 border-emerald-700' : 'text-amber-200 border-amber-700'}`}>
      <Microphone size={13} aria-hidden="true" />{audioEnabled ? 'Mic on' : 'Mic off'}
    </span>
  </span>;
}

export function RoomStage({ people, uid, ownerId, presenterUid = null, connected, unavailable, media, controls }: {
  people: Participant[]; uid: string; ownerId: string; presenterUid?: string | null;
  connected: boolean; unavailable: boolean;
  media?: (person: Participant) => ReactNode; controls?: ReactNode;
}) {
  const notice = usePresenceAnnouncement(people, uid);
  const mediaNotice = useMediaAnnouncement(people, uid);
  const presenterNotice = usePresenterAnnouncement(people, presenterUid, uid);

  const presenter = presenterUid ? people.find(person => person.uid === presenterUid) ?? null : null;
  const orderedPeople = presenter
    ? [presenter, ...people.filter(person => person.uid !== presenter.uid)]
    : people;

  return <section aria-label="Entorno de sala" className="room-stage min-w-0 self-start overflow-hidden rounded-2xl bg-slate-950 text-white">
    <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 font-bold"><Video size={18} className="text-indigo-300" aria-hidden="true" />Entorno de sala</h2>
        <span role="status" className="text-xs text-slate-200">{unavailable ? 'Conexión interrumpida' : connected
          ? `${people.length} ${people.length === 1 ? 'persona conectada' : 'personas conectadas'}` : 'Conectando…'}</span>
      </div>
      {presenter && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400 bg-indigo-950 px-3 py-1 text-xs font-semibold text-indigo-100">
          <MonitorUp size={14} aria-hidden="true" />
          <span>{presenter.uid === uid ? 'Estás presentando' : `${presenter.displayName} está presentando`}</span>
        </span>
      )}
    </header>
    <ul className="room-tiles grid gap-3 p-4" data-many={people.length > 4} aria-label="Cuadrícula de participantes">
      {orderedPeople.map(person => {
        const presenting = person.uid === presenterUid || Boolean(person.screenSharing);
        return (
          <li key={person.uid} data-presenter={presenting || undefined}
            className={`relative isolate aspect-video overflow-hidden rounded-xl border bg-gradient-to-br from-slate-800 to-slate-950 ${
              presenting ? 'border-indigo-400 max-h-[60vh] w-full' : 'border-slate-700'
            }`}>
            <p className="sr-only">{describeTile(person, person.uid === uid, person.uid === ownerId, presenting)}</p>
            <div aria-hidden="true" className="absolute inset-0 grid place-content-center">
              <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full border border-indigo-400 bg-indigo-600 font-bold">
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
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={notice.id}>{notice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={mediaNotice.id}>{mediaNotice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={presenterNotice.id}>{presenterNotice.text}</span></p>
    {connected && people.length === 1 && <p className="px-5 pb-3 text-sm text-slate-300">Solo estás tú. Comparte el ID para invitar a alguien.</p>}
    {controls}
  </section>;
}