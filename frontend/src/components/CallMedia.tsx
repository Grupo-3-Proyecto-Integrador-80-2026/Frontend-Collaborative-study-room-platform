import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronUp, EllipsisVertical, LogOut, Mic, MicOff, MonitorOff, MonitorUp, Play, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { canPickOutput, type DeviceKind, type RoomCall, type idleCall } from '../services/roomCall';
import { DeviceMenu } from './DeviceMenu';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';

export function CallMedia({ stream, local, camera, sharing = false, name, output = '', silenced: silencedProp, onSilencedChange }: {
  stream: MediaStream; local: boolean; camera: boolean; sharing?: boolean; name: string;
  /** Salida de audio elegida (altavoces o audífonos); vacía para la del sistema. */
  output?: string;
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

  // Cada persona suena por la salida de audio que se eligió en la barra.
  useEffect(() => {
    const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (local || !audio?.setSinkId) return;
    void audio.setSinkId(output).catch(() => {});
  }, [local, output]);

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
      className={`absolute inset-0 size-full transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${sharing ? 'object-contain bg-slate-950' : 'object-cover'} ${showVideo ? '' : 'opacity-0'}`} />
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

/**
 * Barra de la sala. Tres tamaños según el ancho disponible (ver `index.css`):
 * escritorio, ícono y texto en todos los controles; tableta, solo íconos salvo «Salir»;
 * celular, íconos compactos y el botón de salir diferenciado.
 */
const roomButton = 'room-btn inline-flex shrink-0 items-center justify-center gap-2 border text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60';
const label = 'room-control-label whitespace-nowrap';

type Menu = 'audio' | 'video' | 'all' | null;

/** Botón de encender/apagar con una flecha al lado que abre la lista de dispositivos. */
function SplitControl({ tone, children, chooserLabel, open, onChooser, chooserRef }: {
  tone: string; children: ReactNode; chooserLabel: string; open: boolean; onChooser: () => void;
  chooserRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return <div className={`room-split inline-flex shrink-0 items-stretch overflow-hidden border ${tone}`}>
    {children}
    <button ref={chooserRef} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={chooserLabel} title={chooserLabel}
      onClick={onChooser}
      className="room-chevron inline-flex items-center justify-center border-l border-white/25 text-white hover:bg-black/15 transition-colors cursor-pointer focus-visible:outline-offset-[-3px]">
      <ChevronUp className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
  </div>;
}

export function CallControls({ call, state, uid, presenterUid, presenterName, onLeave, connecting = false }: {
  call: RoomCall | null;
  /** La sala aún se conecta: solo se muestra «Salir», sin avisar que no hay videollamada. */
  connecting?: boolean;
  state: typeof idleCall;
  uid?: string;
  presenterUid?: string | null;
  presenterName?: string;
  onLeave?: () => void;
}) {
  const supported = call?.canShareScreen ?? false;
  const blockedByOther = Boolean(presenterUid && !state.screen);
  const shareDisabled = !supported || blockedByOther || state.busy.has('screen');
  const [menu, setMenu] = useState<Menu>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [withAudio, setWithAudio] = useState(true);
  const micChooser = useRef<HTMLButtonElement>(null);
  const camChooser = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const audioHelpId = useId();
  const audioLabelId = useId();

  let shareExplanation = '';
  if (call && !supported) {
    shareExplanation = 'Este navegador o dispositivo no permite compartir pantalla. Usa un computador para presentar.';
  } else if (blockedByOther) {
    shareExplanation = presenterUid === uid
      ? 'Ya estás presentando tu pantalla desde otra pestaña.'
      : `${presenterName || 'Otro participante'} ya está presentando su pantalla.`;
  }

  const hasNotice = Boolean(state.busy.size || state.notice);
  const leaveClass = `${roomButton} room-leave border-rose-500 bg-rose-700 hover:bg-rose-800`;
  const leaveContent = <>
    <LogOut size={20} aria-hidden="true" />
    <span className="room-leave-short">Salir</span>
    <span className={label}>Salir de la sala</span>
  </>;
  const leave = onLeave
    ? <button type="button" onClick={onLeave} aria-label="Salir de la sala" title="Salir de la sala" className={leaveClass}>{leaveContent}</button>
    : <Link to="/panel" aria-label="Salir de la sala" title="Salir de la sala" className={leaveClass}>{leaveContent}</Link>;
  const divider = <span aria-hidden="true" className="room-divider h-7 w-px shrink-0 bg-slate-700" />;
  const shareLabel = !supported ? 'No disponible para compartir pantalla en este dispositivo'
    : state.screen ? (state.tabAudio ? 'Dejar de compartir pantalla y audio' : 'Dejar de compartir') : 'Compartir pantalla';

  const toggleMenu = (next: Exclude<Menu, null>) => {
    if (menu !== next) void call?.refreshDevices();
    setMenu(menu === next ? null : next);
  };
  const menuProps = call && {
    devices: state.devices, selected: state.selected,
    onSelect: (kind: DeviceKind, id: string) => void call.selectDevice(kind, id),
    onRefresh: () => void call.refreshDevices(),
    onClose: () => setMenu(null),
  };

  return <footer className="room-controls relative z-30 shrink-0 border-t border-slate-800 bg-slate-900 px-2 sm:px-4 py-2.5 sm:py-3 text-center">
    {call ? <>
      <div role="toolbar" aria-label="Controles de audio, video y salida de la sala" className="room-bar flex items-center justify-center">
        <div className="room-menu-anchor shrink-0">
          <SplitControl tone={state.audio ? 'border-emerald-500 bg-emerald-700' : 'border-rose-500 bg-rose-700'}
            chooserLabel="Elegir micrófono" open={menu === 'audio'} onChooser={() => toggleMenu('audio')} chooserRef={micChooser}>
            <button type="button" aria-pressed={state.audio}
              aria-label={state.audio ? 'Micrófono activo, pulsar para silenciar' : 'Silenciado, pulsar para activar micrófono'}
              title={state.audio ? 'Silenciar micrófono' : 'Activar micrófono'}
              disabled={state.busy.has('audio')} onClick={() => void call.toggle('audio')}
              className={`room-split-main inline-flex items-center justify-center gap-2 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-offset-[-3px] ${state.audio ? 'hover:bg-emerald-800' : 'hover:bg-rose-800'}`}>
              {state.audio ? <Mic size={20} aria-hidden="true" /> : <MicOff size={20} aria-hidden="true" />}
              <span className={label}>{state.audio ? 'Micrófono' : 'Silenciado'}</span>
            </button>
          </SplitControl>
          {menu === 'audio' && menuProps && <DeviceMenu {...menuProps} label="Elegir micrófono" kinds={['audio']} returnFocusRef={micChooser} />}
        </div>

        <div className="room-menu-anchor shrink-0">
          <SplitControl tone={state.video ? 'border-indigo-400 bg-indigo-600' : 'border-slate-500 bg-slate-800'}
            chooserLabel="Elegir cámara" open={menu === 'video'} onChooser={() => toggleMenu('video')} chooserRef={camChooser}>
            <button type="button" aria-pressed={state.video}
              aria-label={state.video ? 'Cámara activa, pulsar para apagar' : 'Cámara apagada, pulsar para activar'}
              title={state.video ? 'Apagar cámara' : 'Activar cámara'}
              disabled={state.busy.has('video')} onClick={() => void call.toggle('video')}
              className={`room-split-main inline-flex items-center justify-center gap-2 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-offset-[-3px] ${state.video ? 'hover:bg-indigo-700' : 'hover:bg-slate-700'}`}>
              {state.video ? <Video size={20} aria-hidden="true" /> : <VideoOff size={20} aria-hidden="true" />}
              <span className={label}>{state.video ? 'Cámara' : 'Cámara apagada'}</span>
            </button>
          </SplitControl>
          {menu === 'video' && menuProps && <DeviceMenu {...menuProps} label="Elegir cámara" kinds={['video']} returnFocusRef={camChooser} />}
        </div>

        <button type="button" aria-pressed={state.screen} disabled={shareDisabled}
          aria-label={shareLabel} title={shareLabel}
          aria-describedby={shareExplanation ? 'screen-share-help' : undefined}
          onClick={() => { if (state.screen) void call.toggleScreen(); else setShareOpen(true); }}
          className={`${roomButton} ${state.screen
            ? 'border-amber-400 bg-amber-700 hover:bg-amber-800'
            : 'border-slate-500 bg-slate-800 hover:bg-slate-700'}`}>
          {state.screen || !supported ? <MonitorOff size={20} aria-hidden="true" /> : <MonitorUp size={20} aria-hidden="true" />}
          <span className={label}>{!supported ? 'No disponible' : state.screen ? 'Dejar de compartir' : 'Compartir pantalla'}</span>
        </button>

        <div className="room-menu-anchor shrink-0">
          <button ref={moreButton} type="button" aria-haspopup="menu" aria-expanded={menu === 'all'}
            aria-label="Dispositivos de audio y video" title="Dispositivos de audio y video"
            onClick={() => toggleMenu('all')}
            className={`${roomButton} room-square ${menu === 'all' ? 'border-indigo-400 bg-indigo-600' : 'border-slate-500 bg-slate-800 hover:bg-slate-700'}`}>
            <EllipsisVertical size={20} aria-hidden="true" />
          </button>
          {menu === 'all' && menuProps && <DeviceMenu {...menuProps} label="Dispositivos de audio y video" align="end"
            kinds={canPickOutput() ? ['output', 'audio', 'video'] : ['audio', 'video']} returnFocusRef={moreButton} />}
        </div>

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

      {/* Fuera de la barra: el diálogo cubre también el encabezado y el panel de la sala. */}
      {shareOpen && createPortal(<Modal isOpen onClose={() => setShareOpen(false)} titleId="share-screen-title" title="Compartir pantalla"
        descriptionId="share-screen-description" description={<p className="text-slate-600">Presenta apuntes, pestañas o ventanas al grupo.</p>}
        closeLabel="Cerrar opciones de pantalla compartida"
        icon={<div className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700" aria-hidden="true"><MonitorUp className="size-5" /></div>}>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-left hover:border-indigo-400 transition-colors">
          <input type="checkbox" checked={withAudio} onChange={event => setWithAudio(event.target.checked)}
            aria-labelledby={audioLabelId} aria-describedby={audioHelpId} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-indigo-600" />
          <span className="min-w-0">
            <span id={audioLabelId} className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Volume2 className="size-4 shrink-0 text-emerald-700" aria-hidden="true" />
              Compartir también el audio de la pestaña
            </span>
            <span id={audioHelpId} className="mt-1 block text-xs text-slate-600 [text-wrap:pretty]">
              Ideal para videos, simuladores o explicaciones con sonido. Al elegir una pestaña, deja activada la opción de compartir su audio.
            </span>
          </span>
        </label>
        <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="outline" onClick={() => setShareOpen(false)}>Cancelar</Button>
          <Button icon={<MonitorUp className="size-4" aria-hidden="true" />}
            onClick={() => { setShareOpen(false); void call.toggleScreen(withAudio); }}>
            Elegir qué compartir
          </Button>
        </div>
      </Modal>, document.body)}
    </> : connecting ? (
      <div className="room-bar flex items-center justify-center">{leave}</div>
    ) : (
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <p className="text-sm text-slate-200">La videollamada no está disponible en esta conexión o navegador. Puedes seguir en el chat.</p>
        {leave}
      </div>
    )}
  </footer>;
}
