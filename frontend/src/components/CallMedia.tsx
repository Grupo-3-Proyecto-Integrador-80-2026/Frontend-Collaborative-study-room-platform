import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Mic, MicOff, MonitorOff, MonitorUp, Play, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import type { RoomCall, idleCall } from '../services/roomCall';

export function CallMedia({ stream, local, camera, sharing = false, name }: {
  stream: MediaStream; local: boolean; camera: boolean; sharing?: boolean; name: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const blockedRef = useRef(false);
  // Silenciar a otra persona solo afecta a quien escucha; su micrófono sigue igual para el resto.
  const [silenced, setSilenced] = useState(false);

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
      title={silenced ? `Volver a escuchar a ${name}` : `Silenciar a ${name}`} onClick={() => setSilenced(value => !value)}
      className={`absolute right-2 top-2 z-20 grid size-11 place-items-center rounded-xl border ${silenced ? 'border-amber-400 bg-amber-900 text-amber-100' : 'border-slate-500 bg-slate-950/80 text-white'}`}>
      {silenced ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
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

export function CallControls({ call, state, uid, presenterUid, presenterName, onLeave }: {
  call: RoomCall | null;
  state: typeof idleCall;
  uid?: string;
  presenterUid?: string | null;
  presenterName?: string;
  onLeave?: () => void;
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
  const controlSize = 'min-h-11 2xl:min-h-12 px-4 2xl:px-5 py-2.5 text-sm 2xl:text-base';
  const leaveButtonClass =
    `${controlSize} inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500 bg-rose-700 hover:bg-rose-800 font-semibold text-white transition-colors cursor-pointer`;

  return <footer className="shrink-0 border-t border-slate-800 bg-slate-900 px-4 py-4 2xl:py-5 text-center">
    {call ? <>
      {!supported && (
        <p id="screen-share-help" className="mx-auto mb-3 max-w-2xl rounded-xl border border-amber-500/60 bg-amber-950/70 px-4 py-2.5 text-xs sm:text-sm text-amber-100">
          {shareExplanation}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
        <button type="button" aria-pressed={state.audio}
          aria-label={state.audio ? 'Micrófono activo, pulsar para silenciar' : 'Silenciado, pulsar para activar micrófono'}
          disabled={state.busy.has('audio')} onClick={() => void call.toggle('audio')}
          className={`${controlSize} inline-flex items-center justify-center gap-2 rounded-xl border font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
            state.audio
              ? 'border-emerald-500 bg-emerald-700 hover:bg-emerald-800'
              : 'border-rose-500 bg-rose-700 hover:bg-rose-800'
          }`}>
          {state.audio ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
          <span>{state.audio ? 'Micrófono' : 'Silenciado'}</span>
        </button>

        <button type="button" aria-pressed={state.video}
          aria-label={state.video ? 'Cámara activa, pulsar para apagar' : 'Cámara apagada, pulsar para activar'}
          disabled={state.busy.has('video')} onClick={() => void call.toggle('video')}
          className={`${controlSize} inline-flex items-center justify-center gap-2 rounded-xl border font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
            state.video
              ? 'border-indigo-400 bg-indigo-600 hover:bg-indigo-700'
              : 'border-slate-500 bg-slate-800 hover:bg-slate-700'
          }`}>
          {state.video ? <Video size={18} aria-hidden="true" /> : <VideoOff size={18} aria-hidden="true" />}
          <span>{state.video ? 'Cámara' : 'Cámara apagada'}</span>
        </button>

        <button type="button" aria-pressed={state.screen} disabled={shareDisabled}
          aria-label={!supported ? 'No disponible para compartir pantalla en este dispositivo' : undefined}
          aria-describedby={shareExplanation ? 'screen-share-help' : undefined}
          onClick={() => void call.toggleScreen()}
          className={`${controlSize} inline-flex items-center justify-center gap-2 rounded-xl border font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
            state.screen
              ? 'border-amber-400 bg-amber-700 hover:bg-amber-800'
              : 'border-slate-500 bg-slate-800 hover:bg-slate-700'
          }`}>
          {state.screen || !supported ? <MonitorOff size={18} aria-hidden="true" /> : <MonitorUp size={18} aria-hidden="true" />}
          <span>{!supported ? 'No disponible' : state.screen ? 'Dejar de compartir' : 'Compartir pantalla'}</span>
        </button>

        <span aria-hidden="true" className="hidden sm:block h-7 w-px bg-slate-700 mx-0.5" />

        {onLeave ? (
          <button type="button" onClick={onLeave} className={leaveButtonClass}>
            <LogOut size={18} aria-hidden="true" />
            <span>Salir de la sala</span>
          </button>
        ) : (
          <Link to="/panel" className={leaveButtonClass}>
            <LogOut size={18} aria-hidden="true" />
            <span>Salir de la sala</span>
          </Link>
        )}
      </div>

      {supported && shareExplanation && (
        <p id="screen-share-help" className="mt-2.5 text-xs sm:text-sm text-slate-300">
          {shareExplanation}
        </p>
      )}
      <p role="status" className={hasNotice ? 'mt-2.5 text-sm text-slate-200' : 'sr-only'}>
        {state.busy.size ? 'Esperando permiso del navegador…' : state.notice}
      </p>
    </> : (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <p className="text-sm text-slate-200">La videollamada no está disponible en esta conexión o navegador. Puedes seguir en el chat.</p>
        {onLeave ? (
          <button type="button" onClick={onLeave} className={leaveButtonClass}>
            <LogOut size={18} aria-hidden="true" />
            <span>Salir de la sala</span>
          </button>
        ) : (
          <Link to="/panel" className={leaveButtonClass}>
            <LogOut size={18} aria-hidden="true" />
            <span>Salir de la sala</span>
          </Link>
        )}
      </div>
    )}
  </footer>;
}