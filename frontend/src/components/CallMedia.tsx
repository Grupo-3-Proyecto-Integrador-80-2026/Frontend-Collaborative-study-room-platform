import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Play, Video, VideoOff } from 'lucide-react';
import type { RoomCall, idleCall } from '../services/roomCall';

export function CallMedia({ stream, local, camera, name }: {
  stream: MediaStream; local: boolean; camera: boolean; name: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const blockedRef = useRef(false);
  useEffect(() => {
    const video = ref.current!;
    video.srcObject = stream;
    let active = true;
    const mark = (value: boolean) => {
      if (!active) return;
      blockedRef.current = value;
      setBlocked(value);
    };
    const start = () => {
      // El audio remoto solo suena tras un gesto del receptor; si se bloquea,
      // reintentamos en la primera interacción en vez de depender de la cámara.
      void video.play().then(() => mark(false)).catch((error: DOMException) => mark(error.name === 'NotAllowedError'));
    };
    const retry = () => { if (blockedRef.current) start(); };
    // Cualquier clic o tecla de la página desbloquea la reproducción con sonido.
    document.addEventListener('pointerdown', retry);
    document.addEventListener('keydown', retry);
    // El navegador puede arrancar el elemento por su cuenta (por ejemplo, al
    // recibir vídeo); en ese caso el aviso debe desaparecer igualmente.
    const onPlaying = () => mark(false);
    video.addEventListener('playing', onPlaying);
    start();
    return () => {
      active = false;
      video.srcObject = null;
      video.removeEventListener('playing', onPlaying);
      document.removeEventListener('pointerdown', retry);
      document.removeEventListener('keydown', retry);
    };
  }, [stream]);
  return <>
    <video ref={ref} muted={local} playsInline autoPlay aria-label={`Video de ${name}`}
      className={`absolute inset-0 size-full object-cover ${camera ? '' : 'opacity-0'}`} />
    {blocked && <button type="button"
      aria-label={local ? 'Reproducir vista previa' : `Pulsa para escuchar a ${name}`}
      className="absolute inset-0 z-10 grid place-items-center bg-slate-950/40 p-4"
      onClick={() => void ref.current?.play().then(() => { blockedRef.current = false; setBlocked(false); }).catch(() => {})}>
      <span className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-semibold text-white shadow-lg">
        <Play size={16} aria-hidden="true" />{local ? 'Pulsa para ver tu vista previa' : 'Pulsa para escuchar'}
      </span>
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
