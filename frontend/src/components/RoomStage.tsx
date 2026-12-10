import { useState, type ReactNode } from 'react';
import { Mic, MicOff, ShieldCheck, Video, VideoOff } from 'lucide-react';
import type { Participant } from '../services/roomEvents';

/** Nombre que lee el lector de pantalla en cada recuadro de la cuadrícula. */
function describeTile(person: Participant, self: boolean, host: boolean) {
  return `Video de ${person.displayName}${self ? ' (tú)' : ''}${host ? ', anfitrión' : ''}, `
    + `micrófono ${person.audioEnabled ? 'activo' : 'apagado'}, cámara ${person.videoEnabled ? 'activa' : 'apagada'}`;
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

export function RoomStage({ people, uid, ownerId, connected, unavailable, media, controls }: {
  people: Participant[]; uid: string; ownerId: string; connected: boolean; unavailable: boolean;
  media?: (person: Participant) => ReactNode; controls?: ReactNode;
}) {
  const notice = usePresenceAnnouncement(people, uid);
  const mediaNotice = useMediaAnnouncement(people, uid);
  return <section aria-label="Entorno de sala" className="room-stage min-w-0 self-start overflow-hidden rounded-2xl bg-slate-950 text-white">
    <header className="flex flex-wrap items-center gap-3 bg-slate-900 px-5 py-3.5">
      <h2 className="flex items-center gap-2 font-bold"><Video size={18} className="text-indigo-300" aria-hidden="true" />Entorno de sala</h2>
      <span role="status" className="text-xs text-slate-200">{unavailable ? 'Conexión interrumpida' : connected
        ? `${people.length} ${people.length === 1 ? 'persona conectada' : 'personas conectadas'}` : 'Conectando…'}</span>
    </header>
    <ul className="room-tiles grid gap-3 p-4" data-many={people.length > 4} aria-label="Cuadrícula de participantes">
      {people.map(person => <li key={person.uid} className={`relative isolate aspect-video overflow-hidden rounded-xl border bg-gradient-to-br from-slate-800 to-slate-950 ${person.audioEnabled ? 'border-emerald-500' : 'border-slate-700'}`}>
        <p className="sr-only">{describeTile(person, person.uid === uid, person.uid === ownerId)}</p>
        <div aria-hidden="true" className="absolute inset-0 grid place-content-center">
          <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full border border-indigo-400 bg-indigo-600 font-bold">
            {person.displayName.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
          </span>
          <span className="mt-1 text-center text-xs text-slate-300">{person.videoEnabled ? 'Cámara activa' : 'Cámara apagada'}</span>
        </div>
        {media?.(person)}
        {person.uid === ownerId && <span aria-hidden="true" className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-slate-950/90 px-2 py-1 text-xs text-indigo-200">
          <ShieldCheck size={12} /> Anfitrión
        </span>}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-1 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent px-3 pb-2 pt-5">
          <strong className="min-w-0 truncate text-sm">{person.displayName}{person.uid === uid && ' (tú)'}</strong>
          <MediaBadges {...person} />
        </div>
      </li>)}
    </ul>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={notice.id}>{notice.text}</span></p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={mediaNotice.id}>{mediaNotice.text}</span></p>
    {connected && people.length === 1 && <p className="px-5 pb-3 text-sm text-slate-300">Solo estás tú. Comparte el ID para invitar a alguien.</p>}
    {controls}
  </section>;
}