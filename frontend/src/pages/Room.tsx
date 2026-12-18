import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Copy, MessageSquare, Mic, MicOff, MonitorUp, PanelRightClose, PanelRightOpen, SearchX, ShieldCheck, Users, Video, VideoOff, Volume2, VolumeX, X } from 'lucide-react';
import { LeaveRoomModal } from '../components/LeaveRoomModal';
import { useAuth } from '../context/AuthContext';
import { ApiError, roomsApi } from '../services/api';
import { isRoomId, missingRoomHelp, roomIdHelp } from '../utils/roomInvitation';
import { watchRoom, type Participant } from '../services/roomEvents';
import { RoomStage } from '../components/RoomStage';
import { CallControls, CallMedia } from '../components/CallMedia';
import { type RoomCall, idleSnapshot, noSubscription } from '../services/roomCall';
import { RoomActions } from '../components/RoomActions';
import { RoomChat } from '../components/RoomChat';
import { useRoomChat } from '../hooks/useRoomChat';
import { Alert } from '../components/ui/Alert';
import { useCopyRoomId } from '../hooks/useCopyRoomId';
import { Button } from '../components/ui/Button';
import { Toast } from '../components/ui/Toast';
import { ErrorBanner, LoadingBanner } from '../components/ui/StatusBanner';
import { useSpeakingUsers } from '../hooks/useSpeakingUsers';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import { APP_NAME } from '../components/layout/AppHeader';

type LoadState = 'loading' | 'connecting' | 'ready' | 'not-found' | 'forbidden' | 'error' | 'realtime-error';

const backLink =
  'min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-indigo-700 rounded-xl transition-colors';

/** Celular y tableta: el panel de la sala se abre encima de la llamada en vez de al lado. */
const narrowQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(max-width: 1023.98px)') : null);
const subscribeNarrow = (notify: () => void) => {
  const query = narrowQuery();
  query?.addEventListener('change', notify);
  return () => query?.removeEventListener('change', notify);
};

export default function Room() {
  const { id = '' } = useParams();
  return <RoomView key={id} id={id} />;
}

function RoomView({ id }: { id: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, firebaseUser } = useAuth();
  const fullName = profile ? `${profile.firstName} ${profile.lastName}`.trim() : '';
  const uid = firebaseUser?.uid ?? '';
  const { received, setSender, syncHistory, ...chat } = useRoomChat(id, uid, fullName);
  const onMessage = useEffectEvent(received);
  const [name, setName] = useState('Sala de estudio');
  const [ownerId, setOwnerId] = useState('');
  const isHost = ownerId === firebaseUser?.uid;
  const [members, setMembers] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<Participant[]>([]);
  const [call, setCall] = useState<RoomCall | null>(null);
  const [presenterUid, setPresenterUid] = useState<string | null>(null);
  const media = useSyncExternalStore(call?.subscribe ?? noSubscription, call?.getSnapshot ?? idleSnapshot);
  const [panelTab, setPanelTab] = useState<'chat' | 'people'>('chat');
  // En computador el panel arranca abierto al lado; en celular y tableta se abre encima, a pedido.
  const [panelOpen, setPanelOpen] = useState(() => !narrowQuery()?.matches);
  const narrow = useSyncExternalStore(subscribeNarrow, () => narrowQuery()?.matches ?? false, () => false);
  // Silenciar a alguien solo afecta a quien escucha; vive aquí para usarlo desde el recuadro y desde la lista.
  const [silencedUids, setSilencedUids] = useState<ReadonlySet<string>>(() => new Set());
  const setSilenced = (personUid: string, value: boolean) => setSilencedUids(previous => {
    const next = new Set(previous);
    if (value) next.add(personUid); else next.delete(personUid);
    return next;
  });
  const desktopToggleRef = useRef<HTMLButtonElement>(null);
  const narrowToggleRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const panelCloseRef = useRef<HTMLButtonElement>(null);
  const [liveError, setLiveError] = useState(false);
  const [notice, setNotice] = useState('');
  const [loadState, setLoadState] = useState<LoadState>(isRoomId(id) ? 'loading' : 'not-found');
  const [reloadKey, setReloadKey] = useState(0);
  const { copiedId, toast, copy } = useCopyRoomId();
  const createdRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const deletingHere = useRef(false);

  // Título de la pestaña: el nombre de la sala en cuanto se conoce, como en el prototipo.
  const nameKnown = loadState === 'connecting' || loadState === 'ready' || loadState === 'realtime-error';
  const tabTitle = loadState === 'not-found' ? 'Sala no encontrada'
    : loadState === 'forbidden' ? 'Sala sin acceso'
    : nameKnown ? name : 'Sala';
  useEffect(() => {
    document.title = `${tabTitle} · ${APP_NAME}`;
  }, [tabTitle]);
  const room = { id, name };
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const leaveDeleted = (host: boolean) => navigate('/panel', { replace: true,
    state: host ? { roomNotice: `Sala «${name}» eliminada.` } : { deletedByHost: name } });
  const onDeletedEvent = useEffectEvent(leaveDeleted);
  const [showCreated, setShowCreated] = useState(() => Boolean(location.state?.justCreated));
  const justCreated = Boolean(isHost && showCreated && !notice);

  // Al pasar a una pantalla angosta el panel se cierra para no tapar la llamada.
  useEffect(() => {
    const query = narrowQuery();
    if (!query) return;
    const onChange = (event: MediaQueryListEvent) => { if (event.matches) setPanelOpen(false); };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (location.state?.justCreated) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  useEffect(() => {
    if (!justCreated) return;
    const timer = window.setTimeout(() => {
      const hadFocus = createdRef.current?.contains(document.activeElement);
      setShowCreated(false);
      if (hadFocus) titleRef.current?.focus();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [justCreated]);

  // Los avisos de confirmación (p. ej., «Nombre actualizado») se cierran solos a los 6 s,
  // salvo mientras el puntero o el foco están sobre ellos.
  useAutoDismiss(notice, () => {
    const hadFocus = noticeRef.current?.contains(document.activeElement);
    setNotice('');
    if (hadFocus) titleRef.current?.focus();
  }, { ref: noticeRef });

  useEffect(() => {
    if (!firebaseUser || !isRoomId(id)) return;
    const controller = new AbortController();
    let stop: (() => void) | undefined;
    roomsApi
      .getById(id, controller.signal)
      .then(({ room }) => {
        if (controller.signal.aborted) return;
        // Revalidar también al recargar o abrir desde el historial; el enlace no acredita el rol.
        const own = room.ownerId === firebaseUser.uid;
        setOwnerId(room.ownerId);
        setName(room.name);
        setLoadState(own ? 'ready' : 'connecting');
        // El anfitrión también puede leer el historial si el servicio realtime está caído.
        if (own) syncHistory();
        let admitted = own;
        stop = watchRoom(id, firebaseUser, {
          joined: (send) => {
            admitted = true;
            setSender(() => send);
            setLiveError(false);
            setLoadState('ready');
            syncHistory();
          },
          messageReceived: onMessage,
          membersChanged: setMembers,
          profilesChanged: setProfiles,
          callChanged: setCall,
          presenterChanged: setPresenterUid,
          renamed: setName,
          // El evento bloquea la sala antes de que la API termine de borrar los mensajes.
          // Quien inició el DELETE espera su 204; los demás salen de inmediato.
          deleted: () => {
            setPresenterUid(null);
            if (!deletingHere.current) onDeletedEvent(own);
          },
          missing: () => setLoadState('not-found'),
          unavailable: () => {
            setSender(null);
            setLiveError(true);
            setPresenterUid(null);
            if (!admitted) setLoadState('realtime-error');
          },
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadState(err instanceof ApiError && err.code === 'ROOM_NOT_FOUND' ? 'not-found'
          : err instanceof ApiError && err.statusCode === 403 ? 'forbidden' : 'error');
      });
    return () => {
      controller.abort();
      stop?.();
    };
  }, [id, firebaseUser, reloadKey, setSender, syncHistory]);

  // Tras crear la sala, el foco va a la confirmación para que el lector la lea.
  useEffect(() => {
    if (loadState !== 'ready') return;
    (createdRef.current ?? titleRef.current)?.focus();
  }, [loadState]); // El foco solo cambia al entrar, no al renombrar la sala.

  const people = members.map(member => profiles.find(person => person.uid === member) ?? {
    uid: member, displayName: member === uid ? fullName || 'Tú' : 'Participante',
    username: member === uid ? profile?.username ?? '' : '', avatarUrl: null,
    audioEnabled: false, videoEnabled: false, screenSharing: member === presenterUid,
  });
  const speakingUids = useSpeakingUsers(media.streams, people);
  const presenterName = presenterUid
    ? people.find(person => person.uid === presenterUid)?.displayName
    : undefined;
  // Mensajes en vivo que llegaron con el chat cerrado (insignia del botón Chat, como en Meet).
  const chatVisible = panelOpen && panelTab === 'chat';
  const [seenLive, setSeenLive] = useState(chat.liveCount);
  if (chatVisible && seenLive !== chat.liveCount) setSeenLive(chat.liveCount);
  const unreadChat = chatVisible ? 0 : Math.max(0, chat.liveCount - seenLive);

  const showPanel = (tab: 'chat' | 'people') => {
    setPanelTab(tab);
    setPanelOpen(true);
    // Encima de la llamada (celular y tableta), el foco entra al panel.
    if (narrowQuery()?.matches) requestAnimationFrame(() => panelCloseRef.current?.focus());
  };
  const closePanel = () => {
    setPanelOpen(false);
    // Se espera a que la llamada deje de estar inerte para devolver el foco al botón del encabezado.
    const opener = (narrowQuery()?.matches ? narrowToggleRef : desktopToggleRef).current;
    requestAnimationFrame(() => opener?.focus());
  };
  const unreadText = unreadChat > 0 ? `, ${unreadChat > 9 ? 'más de 9' : unreadChat} ${unreadChat === 1 ? 'mensaje nuevo' : 'mensajes nuevos'}` : '';
  // El nombre de los botones sale de su contenido, con textos solo para el lector: así siempre
  // contiene lo que se ve (WCAG 2.5.3), también el número de la insignia.
  const unreadBadge = unreadChat > 0 && (
    <span className="absolute -right-1.5 -top-1.5 grid min-w-5 h-5 place-items-center rounded-full bg-rose-600 px-1 text-xs font-bold text-white">
      <span aria-hidden="true">{unreadChat > 9 ? '9+' : unreadChat}</span>
      <span className="sr-only">{unreadText}</span>
    </span>
  );
  const headerButton = 'relative min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap';
  // Como en el prototipo: en computador el panel se oculta o se muestra desde el encabezado;
  // en celular y tableta, el botón «Chat» lo abre encima de la llamada.
  const panelToggles = <>
    <button ref={desktopToggleRef} type="button" aria-expanded={panelOpen} aria-controls="room-panel"
      title={panelOpen ? 'Ocultar panel lateral' : 'Mostrar panel lateral'}
      onClick={() => (panelOpen ? closePanel() : showPanel(panelTab))}
      className={`${headerButton} hidden lg:inline-flex ${panelOpen
        ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
      {panelOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
      <span>{panelOpen ? 'Ocultar panel' : 'Mostrar panel'}{' '}<span className="sr-only">de chat y participantes</span></span>
      {!panelOpen && unreadBadge}
    </button>
    <button ref={narrowToggleRef} type="button" aria-expanded={panelOpen} aria-controls="room-panel"
      title="Abrir chat y participantes" onClick={() => showPanel('chat')}
      className={`${headerButton} inline-flex lg:hidden !px-2.5 sm:!px-3 border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100`}>
      <MessageSquare size={16} aria-hidden="true" />
      <span>Chat</span>{' '}
      <span className="rounded-full bg-indigo-600 px-1.5 text-xs font-bold tabular-nums text-white">
        {people.length}{' '}<span className="sr-only">{people.length === 1 ? 'persona conectada' : 'personas conectadas'}</span>
      </span>
      {!chatVisible && unreadBadge}
    </button>
  </>;
  const stage = <RoomStage
    people={people}
    uid={uid}
    ownerId={ownerId}
    presenterUid={presenterUid}
    speakingUids={speakingUids}
    connected={chat.connected}
    unavailable={liveError}
    permissionDenied={media.permissionDenied}
    onRetryPermission={() => void call?.retryPermission()}
    onDismissPermission={() => call?.dismissPermissionError()}
    screenError={media.screenError}
    onDismissScreenError={() => call?.dismissScreenError()}
    onShowParticipants={() => showPanel('people')}
    obscured={panelOpen && narrow}
    media={person => {
      const stream = media.streams.get(person.uid);
      return stream && <CallMedia stream={stream} local={person.uid === uid} camera={person.videoEnabled} sharing={person.uid === presenterUid} name={person.displayName}
        output={media.selected.output}
        silenced={silencedUids.has(person.uid)} onSilencedChange={value => setSilenced(person.uid, value)} />;
    }}
    controls={chat.connected ? (
      <CallControls
        call={call}
        state={media}
        uid={uid}
        presenterUid={presenterUid}
        presenterName={presenterName}
        onLeave={() => setShowLeaveModal(true)}
      />
    ) : (
      <CallControls call={null} state={media} connecting onLeave={() => setShowLeaveModal(true)} />
    )}
  />;
  const retry = () => {
    setLoadState('loading');
    setReloadKey((key) => key + 1);
  };

  if (loadState === 'loading' || loadState === 'connecting') {
    return (
      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        <LoadingBanner>{loadState === 'connecting' ? 'Conectando con la sala…' : 'Cargando la sala de estudio...'}</LoadingBanner>
      </div>
    );
  }

  if (loadState === 'error' || loadState === 'realtime-error') {
    return (
      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        <ErrorBanner title={loadState === 'realtime-error' ? 'Encontramos la sala, pero no pudimos conectar en tiempo real.' : 'No pudimos consultar la sala en la API.'} onRetry={retry}>
          Revisa tu conexión e inténtalo de nuevo.
        </ErrorBanner>
        <Link to="/panel" className={backLink}>
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Volver al panel</span>
        </Link>
      </div>
    );
  }

  if (loadState === 'not-found' || loadState === 'forbidden') {
  return (
    <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
      <section aria-labelledby="room-missing" className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 text-center w-full">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4" aria-hidden="true">
          <SearchX className="w-7 h-7" />
        </div>
        <h1 id="room-missing" className="text-lg font-bold text-slate-900 mb-2">
          {loadState === 'forbidden' ? 'Tu cuenta no tiene acceso a esta sala' : 'No encontramos esta sala'}
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6 [text-wrap:pretty]">
          {loadState === 'forbidden' ? 'Vuelve al panel para continuar.' : isRoomId(id) ? missingRoomHelp : roomIdHelp}
        </p>
        <Link to="/panel" className={backLink}>
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Volver al panel</span>
        </Link>
      </section>
    </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 flex-col w-full bg-slate-950">
      <Toast message={toast} />

      <header className="relative z-40 bg-white border-b border-slate-200 px-3 sm:px-5 py-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 p-1.5 sm:px-2.5 sm:py-1 text-xs font-semibold text-indigo-700"
              title={isHost ? 'Anfitrión' : 'Participante'}>
              <ShieldCheck size={14} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only"><span className="sr-only">Tu rol: </span>{isHost ? 'Anfitrión' : 'Participante'}</span>
            </div>
            <h1 ref={titleRef} tabIndex={-1} id="room-title" className="min-w-0 truncate text-base sm:text-lg font-extrabold text-slate-900 tracking-tight" title={room.name}>
              {room.name}
            </h1>
            <div className="hidden md:flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              <span className="sr-only">ID de la sala</span>
              <span className="font-mono text-xs font-bold text-slate-800 select-all">{room.id}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              fullWidthOnMobile={false}
              onClick={() => void copy(room.id)}
              icon={<Copy className="w-4 h-4 shrink-0" aria-hidden="true" />}
              className="min-h-11 min-w-11 !px-3 py-1.5 shrink-0 [&>span]:hidden sm:[&>span]:inline"
              aria-label={`Copiar ID de la sala ${room.name}`}
              title="Copiar ID de la sala"
            >
              {copiedId === room.id ? 'Copiado' : 'Copiar ID'}
            </Button>
            {isHost && (
              <RoomActions room={room} inRoom
                onDeletingChange={(pending) => { deletingHere.current = pending; }}
                onRenamed={(value) => { setName(value); setNotice(`Nombre actualizado: «${value}».`); }}
                onDeleted={() => leaveDeleted(true)} />
            )}
            {panelToggles}
          </div>
        </div>
      </header>

      {(notice || liveError || justCreated) && (
        <div className="bg-slate-950 px-4 pt-3 shrink-0 space-y-2">
          {notice && <div ref={noticeRef}><Alert tone="success" onDismiss={() => { setNotice(''); titleRef.current?.focus(); }}>{notice}</Alert></div>}
          {liveError && (
            <ErrorBanner title="Se perdió la conexión con la sala." onRetry={retry}>
              Conservamos tu borrador. Podrás enviar mensajes al reconectar.
            </ErrorBanner>
          )}
          {justCreated && (
            <div
              ref={createdRef}
              tabIndex={-1}
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3 text-sm text-emerald-800 font-medium"
            >
              <div className="flex items-start sm:items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Sala «{room.name}» creada. Eres el anfitrión: comparte el ID de la sala para que tus compañeros puedan unirse.</span>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => {
                  setShowCreated(false);
                  titleRef.current?.focus();
                }}
                className="min-h-11 min-w-11 -m-1.5 flex items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fuera del panel: los mensajes nuevos se anuncian aunque el chat esté cerrado (US-15, escenario 3).
          Los lotes se anuncian con un resumen, no leyendo hasta 50 mensajes seguidos. */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {chat.latestLive && !chat.latestLive.status && <span key={chat.latestLive.id}>{chat.latestLive.authorName}: {chat.latestLive.text}</span>}
      </div>
      <div className="relative flex flex-1 min-h-0">
        <div className="flex min-w-0 min-h-0 flex-1 flex-col bg-slate-950">
          {stage}
        </div>
        {/* Al lado en computador; encima de la llamada en celular y tableta, con Esc para cerrarlo.
            Siempre montado: se desliza al abrir y al cerrar en lugar de aparecer de golpe. */}
        <aside id="room-panel" aria-label="Panel de la sala" inert={!panelOpen}
          onKeyDown={e => { if (e.key === 'Escape' && narrowQuery()?.matches) { e.stopPropagation(); closePanel(); } }}
          className={`room-panel ${panelOpen ? 'is-open' : ''} absolute inset-0 z-30 min-w-0 min-h-0 bg-white lg:static lg:z-auto lg:shrink-0 lg:overflow-hidden`}>
          <div className="room-panel-body flex h-full min-h-0 w-full flex-col lg:border-l border-slate-200">
          <div className="flex items-center gap-1.5 p-2.5 border-b border-slate-200 bg-slate-50 shrink-0">
            <div role="group" aria-label="Vista de la sala" className="grid flex-1 grid-cols-2 gap-1.5">
              <button aria-pressed={panelTab === 'chat'} onClick={() => setPanelTab('chat')} aria-controls="room-chat"
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm cursor-pointer">
                <MessageSquare size={15} aria-hidden="true" /> Chat
              </button>
              <button aria-pressed={panelTab === 'people'} onClick={() => setPanelTab('people')} aria-controls="room-participants"
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm cursor-pointer">
                <Users size={15} aria-hidden="true" /> Participantes ({people.length})
              </button>
            </div>
            <button ref={panelCloseRef} type="button" onClick={closePanel} aria-label="Cerrar panel" title="Cerrar panel"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-200 hover:text-slate-900 transition-colors cursor-pointer">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <RoomChat uid={uid} visibleOnMobile={panelTab === 'chat'} {...chat} />
          <section id="room-participants" hidden={panelTab !== 'people'} className={`flex-1 min-h-0 overflow-y-auto bg-white p-4 ${panelTab === 'people' ? 'flex flex-col' : 'hidden'}`}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900"><Users size={17} className="text-indigo-600" />Participantes ({people.length})</h2>
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50 p-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-800">ID de la sala para invitar</p>
                <p className="font-mono text-sm font-bold text-slate-900 break-all select-all">{room.id}</p>
              </div>
              <Button variant="outline" fullWidthOnMobile={false} onClick={() => void copy(room.id)}
                icon={<Copy className="w-4 h-4 shrink-0" aria-hidden="true" />} className="min-h-11 !px-3 shrink-0"
                aria-label={`Copiar ID de la sala ${room.name} para invitar`}>
                {copiedId === room.id ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
            <ul className="space-y-2.5">
              {people.map(person => <li key={person.uid} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                {person.avatarUrl ? <img src={person.avatarUrl} alt="" className="size-10 rounded-full object-cover" /> :
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-800">{person.displayName[0]}</span>}
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{person.displayName}{person.uid === uid && ' (tú)'}</p>
                  <p className="truncate text-xs text-slate-600">{person.username && `@${person.username}`}{person.uid === ownerId && ' · Anfitrión'}</p></div>
                <ParticipantIcons {...person} />
                {person.uid !== uid && media.streams.has(person.uid) && (
                  <button type="button" aria-pressed={silencedUids.has(person.uid)} aria-label={`Silenciar a ${person.displayName}`}
                    title={silencedUids.has(person.uid) ? `Volver a escuchar a ${person.displayName}` : `Silenciar a ${person.displayName}`}
                    onClick={() => setSilenced(person.uid, !silencedUids.has(person.uid))}
                    className={`grid size-9 shrink-0 place-items-center rounded-full border transition-colors cursor-pointer ${silencedUids.has(person.uid)
                      ? 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'}`}>
                    {silencedUids.has(person.uid) ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
                  </button>
                )}
              </li>)}
            </ul>
          </section>
          </div>
        </aside>
      </div>

      <LeaveRoomModal
        isOpen={showLeaveModal}
        roomName={room.name}
        presenting={media.screen}
        onStay={() => setShowLeaveModal(false)}
        onLeave={() => {
          setShowLeaveModal(false);
          call?.close();
          navigate('/panel');
        }}
      />
    </div>
  );
}

function ParticipantIcons({ audioEnabled, videoEnabled, screenSharing }: Participant) {
  const Microphone = audioEnabled ? Mic : MicOff;
  const Camera = videoEnabled ? Video : VideoOff;
  return <span className="flex shrink-0 gap-1">
    {screenSharing && (
      <MonitorUp role="img" aria-label="Compartiendo pantalla"
        className="size-7 rounded-md border border-indigo-300 bg-indigo-50 p-1 text-indigo-700" />
    )}
    <Microphone role="img" aria-label={audioEnabled ? 'Micrófono activo' : 'Micrófono apagado'}
      className={`size-7 rounded-md border p-1 ${audioEnabled ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'}`} />
    <Camera role="img" aria-label={videoEnabled ? 'Cámara activa' : 'Cámara apagada'}
      className={`size-7 rounded-md border p-1 ${videoEnabled ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'}`} />
  </span>;
}