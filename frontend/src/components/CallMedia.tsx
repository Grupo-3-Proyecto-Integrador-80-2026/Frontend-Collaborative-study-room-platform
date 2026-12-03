import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Video, VideoOff } from 'lucide-react';
import type { RoomCall, idleCall } from '../services/roomCall';

export function CallMedia({ stream, local, camera, name }: {
  stream: MediaStream; local: boolean; camera: boolean; name: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const video = ref.current!;
    video.srcObject = stream;
    let active = true;
    void video.play().catch(error => {
      if (active && error.name === 'NotAllowedError') setBlocked(true);
    });
    return () => { active = false; video.srcObject = null; };
  }, [stream]);
  return <>
    <video ref={ref} muted={local} playsInline autoPlay aria-label={`Video de ${name}`}
      className={`absolute inset-0 size-full object-cover ${camera ? '' : 'opacity-0'}`} />
    {blocked && <button type="button" className="absolute right-2 top-2 rounded bg-indigo-700 px-3 py-2 text-sm"
      onClick={() => void ref.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true))}>
      Reproducir {local ? 'vista previa' : 'audio y video'}
    </button>}
  </>;
}

export function CallControls({ call, state }: { call: RoomCall | null; state: typeof idleCall }) {
  return <footer className="border-t border-slate-700 bg-slate-900 px-4 py-3 text-center">
    {call ? <>
      <div className="flex justify-center gap-2">
        {(['audio', 'video'] as const).map(kind => {
          const active = state[kind];
          const label = kind === 'audio' ? 'micrófono' : 'cámara';
          const Icon = kind === 'audio' ? (active ? Mic : MicOff) : (active ? Video : VideoOff);
          const action = `${active ? 'Apagar' : 'Activar'} ${label}`;
          return <button key={kind} type="button" title={action} aria-label={action} aria-pressed={active}
            disabled={state.busy.has(kind)} onClick={() => void call.toggle(kind)}
            className={`grid size-11 place-items-center rounded-xl border border-slate-500 disabled:opacity-60 ${active ? kind === 'audio' ? 'bg-emerald-700' : 'bg-indigo-600' : 'bg-slate-800'}`}>
            <Icon size={18} />
          </button>;
        })}
      </div>
      <p role="status" className="mt-1 text-sm text-slate-200">{state.busy.size ? 'Esperando permiso del navegador…' : state.notice}</p>
    </> : <p className="text-sm text-slate-200">La videollamada no está disponible en esta conexión o navegador. Puedes seguir en el chat.</p>}
  </footer>;
}
