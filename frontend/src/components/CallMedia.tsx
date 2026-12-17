import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Mic, MicOff, MonitorOff, MonitorUp, Play, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import type { RoomCall, idleCall } from '../services/roomCall';

export function CallMedia({ stream, local, camera, sharing = false, name, silenced: silencedProp, onSilencedChange }: {
  stream: MediaStream; local: boolean; camera: boolean; sharing?: boolean; name: string;
  /** Silencio controlado desde la sala, para que también funcione desde la lista de participantes. */
  silenced?: boolean; onSilencedChange?: (silenced: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const blockedRef = useRef(false);
  // Silenciar a otra persona solo afecta a quien escucha; su micrófono sigue igual para el resto.
  const [silencedLocal, setSilencedLocal] = useState(false);
  const silenced = silencedProp ?? silencedLocal;
  const toggleSilenced = () => (onSilencedChange ? onSilencedChange(!silenced) : setSilencedLocal(value => !value));

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = silenced;
  }, [silenced]);

  // El vídeo solo muestra imagen: se mantiene silenciado y no condiciona el audio.
  useEffect(() => {
    const video = videoRef.current!;
    video.srcObject = stream;
    return () => { video.srcObject = null; };
  }, [stream]);

  // El audio remoto vive en su propio elemento, así arranca con el micrófono y
  // no depende de que lleguen fotogramas de la cámara.
  useEffect(() => {
    if (local) return;
    const audio = audioRef.current!;
    audio.srcObject = stream;
    let active = true;
    const mark = (value: boolean) => {
      if (!active) return;
      blockedRef.current = value;
      setBlocked(value);
    };
    const start = () => {
      void audio.play().then(() => mark(false)).catch((error: DOMException) => mark(error.name === 'NotAllowedError'));
    };
    const retry = () => { if (audio.paused || blockedRef.current) start(); };
    const onUnmute = () => start();
    const tracks = stream.getAudioTracks();
    for (const track of tracks) track.addEventListener('unmute', onUnmute);
    document.addEventListener('pointerdown', retry);
    document.addEventListener('keydown', retry);
    const onPlaying = () => mark(false);
    audio.addEventListener('playing', onPlaying);
    start();
    return () => {
      active = false;
      audio.srcObject = null;
      audio.removeEventListener('playing', onPlaying);
      for (const track of tracks) track.removeEventListener('unmute', onUnmute);
      document.removeEventListener('pointerdown', retry);
      document.removeEventListener('keydown', retry);
    };
  }, [stream, local]);

  const showVideo = camera || sharing;

  return <>
    <video ref={videoRef} muted playsInline autoPlay
      aria-label={sharing ? `Pantalla compartida de ${name}` : `Video de ${name}`}
      className={`absolute inset-0 size-full ${sharing ? 'object-contain bg-slate-950' : 'object-cover'} ${showVideo ? '' : 'opacity-0'}`} />
    {!local && <audio ref={audioRef} autoPlay aria-label={`Audio de ${name}`} />}
    {!local && <button type="button" aria-pressed={silenced} aria-label={`Silenciar a ${name}`}
      title={silenced ? `Volver a escuchar a ${name}` : `Silenciar a ${name}`} onClick={toggleSilenced}
      className={`tile-action absolute right-2 top-2 z-20 grid size-10 place-items-center rounded-full border transition-colors cursor-pointer ${silenced ? 'border-rose-400 bg-rose-900 text-rose-50 hover:bg-rose-800' : 'border-slate-500 bg-slate-950/80 text-white hover:bg-slate-800'}`}>
      {silenced ? <VolumeX className="size-[45%]" aria-hidden="true" /> : <Volume2 className="size-[45%]" aria-hidden="true" />}
    </button>}
    {blocked && <button type="button"
      aria-label={local ? 'Reproducir vista previa' : `Pulsa para escuchar a ${name}`}
      className="absolute inset-0 z-10 grid place-items-center bg-slate-950/40 p-4"
      onClick={() => void audioRef.current?.play().then(() => { blockedRef.current = false; setBlocked(false); }).catch(() => {})}>
      <span className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-semibold text-white shadow-lg">
        <Play size={16} aria-hidden="true" />{local ? 'Pulsa para ver tu vista previa' : 'Pulsa para escuchar'}
      </span>
    </button>}
  </>;
}

/** Botón redondo de la barra de la sala: ícono siempre y texto desde pantallas medianas, como en Meet. */
export const roomControl = 'inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60';
export const roomControlLabel = 'room-control-label';

export function CallControls({ call, state, uid, presenterUid, presenterName, onLeave, extra }: {
  call: RoomCall | null;
  state: typeof idleCall;
  uid?: string;
  presenterUid?: string | null;
  presenterName?: string;
  onLeave?: () => void;
  /** Botones de chat y participantes que la sala agrega a la misma barra. */
  extra?: ReactNode;
}) {
  const supported = call?.canShareScreen ?? false;
  const blockedByOther = Boolean(presenterUid && !state.screen);
  const shareDisabled = !supported || blockedByOther || state.busy.has('screen');

  let shareExplanation = '';
  if (call && !supported) {
    shareExplanation = 'Este navegador o dispositivo no permite compartir pantalla. Usa un computador para presentar.';
  } else if (blockedByOther) {
    shareExplanation = presenterUid === uid
      ? 'Ya estás presentando tu pantalla desde otra pestaña.'
      : `${presenterName || 'Otro participante'} ya está presentando su pantalla.`;
  }

  const hasNotice = Boolean(state.busy.size || state.notice);
  const leaveClass = `${roomControl} border-rose-500 bg-rose-700 hover:bg-rose-800 px-4`;
  const leaveContent = <>
    <LogOut size={18} aria-hidden="true" />
    <span className={roomControlLabel}>Salir de la sala</span>
  </>;
  const leave = onLeave
    ? <button type="button" onClick={onLeave} aria-label="Salir de la sala" title="Salir de la sala" className={leaveClass}>{leaveContent}</button>
    : <Link to="/panel" aria-label="Salir de la sala" title="Salir de la sala" className={leaveClass}>{leaveContent}</Link>;
  const divider = <span aria-hidden="true" className="hidden sm:block h-7 w-px shrink-0 bg-slate-700" />;
  const shareLabel = !supported ? 'No disponible para compartir pantalla en este dispositivo'
    : state.screen ? 'Dejar de compartir' : 'Compartir pantalla';

  return <footer className="room-controls shrink-0 border-t border-slate-800 bg-slate-900 px-2 sm:px-4 py-2.5 sm:py-3 text-center">
    {call ? <>
      <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
        <button type="button" aria-pressed={state.audio}
          aria-label={state.audio ? 'Micrófono activo, pulsar para silenciar' : 'Silenciado, pulsar para activar micrófono'}
          title={state.audio ? 'Silenciar micrófono' : 'Activar micrófono'}
          disabled={state.busy.has('audio')} onClick={() => void call.toggle('audio')}
          className={`${roomControl} ${state.audio
            ? 'border-emerald-500 bg-emerald-700 hover:bg-emerald-800'
            : 'border-rose-500 bg-rose-700 hover:bg-rose-800'}`}>
          {state.audio ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
          <span className={roomControlLabel}>{state.audio ? 'Micrófono' : 'Silenciado'}</span>
        </button>

        <button type="button" aria-pressed={state.video}
          aria-label={state.video ? 'Cámara activa, pulsar para apagar' : 'Cámara apagada, pulsar para activar'}
          title={state.video ? 'Apagar cámara' : 'Activar cámara'}
          disabled={state.busy.has('video')} onClick={() => void call.toggle('video')}
          className={`${roomControl} ${state.video
            ? 'border-indigo-400 bg-indigo-600 hover:bg-indigo-700'
            : 'border-slate-500 bg-slate-800 hover:bg-slate-700'}`}>
          {state.video ? <Video size={18} aria-hidden="true" /> : <VideoOff size={18} aria-hidden="true" />}
          <span className={roomControlLabel}>{state.video ? 'Cámara' : 'Cámara apagada'}</span>
        </button>

        <button type="button" aria-pressed={state.screen} disabled={shareDisabled}
          aria-label={shareLabel} title={shareLabel}
          aria-describedby={shareExplanation ? 'screen-share-help' : undefined}
          onClick={() => void call.toggleScreen()}
          className={`${roomControl} ${state.screen
            ? 'border-amber-400 bg-amber-700 hover:bg-amber-800'
            : 'border-slate-500 bg-slate-800 hover:bg-slate-700'}`}>
          {state.screen || !supported ? <MonitorOff size={18} aria-hidden="true" /> : <MonitorUp size={18} aria-hidden="true" />}
          <span className={roomControlLabel}>{!supported ? 'No disponible' : state.screen ? 'Dejar de compartir' : 'Compartir pantalla'}</span>
        </button>

        {extra && <>{divider}{extra}</>}
        {divider}
        {leave}
      </div>

      {shareExplanation && (
        <p id="screen-share-help" className={`mx-auto mt-2 max-w-2xl text-xs ${supported ? 'text-slate-300' : 'text-amber-200'}`}>
          {shareExplanation}
        </p>
      )}
      <p role="status" className={hasNotice ? 'mt-2 text-sm text-slate-200' : 'sr-only'}>
        {state.busy.size ? 'Esperando permiso del navegador…' : state.notice}
      </p>
    </> : (
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <p className="text-sm text-slate-200">La videollamada no está disponible en esta conexión o navegador. Puedes seguir en el chat.</p>
        <div className="flex items-center gap-2">{extra}{leave}</div>
      </div>
    )}
  </footer>;
}
