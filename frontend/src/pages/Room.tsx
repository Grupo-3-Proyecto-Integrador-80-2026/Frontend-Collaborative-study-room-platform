import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Copy, LogOut, MessageSquare, Mic, MicOff, MonitorUp, PanelRight, SearchX, ShieldCheck, Users, Video, VideoOff, X } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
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

type LoadState = 'loading' | 'connecting' | 'ready' | 'not-found' | 'forbidden' | 'error' | 'realtime-error';

const backLink =
  'min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-indigo-700 rounded-xl transition-colors';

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
  const [mobilePanel, setMobilePanel] = useState<'chat' | 'people'>('chat');
  const [panelOpen, setPanelOpen] = useState(true);
  const [liveError, setLiveError] = useState(false);
  const [notice, setNotice] = useState('');
  const [loadState, setLoadState] = useState<LoadState>(isRoomId(id) ? 'loading' : 'not-found');
  const [reloadKey, setReloadKey] = useState(0);
  const { copiedId, toast, copy } = useCopyRoomId();
  const createdRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const deletingHere = useRef(false);
  const room = { id, name };
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const cancelLeaveRef = useRef<HTMLButtonElement>(null);
  const leaveDeleted = (host: boolean) => navigate('/panel', { replace: true,
    state: host ? { roomNotice: `Sala «${name}» eliminada.` } : { deletedByHost: name } });
  const onDeletedEvent = useEffectEvent(leaveDeleted);
  const [showCreated, setShowCreated] = useState(() => Boolean(location.state?.justCreated));
  const justCreated = Boolean(isHost && showCreated && !notice);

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
    media={person => {
      const stream = media.streams.get(person.uid);
      return stream && <CallMedia stream={stream} local={person.uid === uid} camera={person.videoEnabled} sharing={person.uid === presenterUid} name={person.displayName} />;
    }}
    controls={chat.connected && (
      <CallControls
        call={call}
        state={media}
        uid={uid}
        presenterUid={presenterUid}
        presenterName={presenterName}
        onLeave={() => setShowLeaveModal(true)}
      />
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

      <header className="bg-white border-b border-slate-200 px-4 sm:px-5 py-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 shrink-0">
              <ShieldCheck size={14} aria-hidden="true" />
              <span><span className="sr-only">Tu rol: </span>{isHost ? 'Anfitrión' : 'Participante'}</span>
            </div>
            <h1 ref={titleRef} tabIndex={-1} id="room-title" className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight [text-wrap:pretty] break-words">
              {room.name}
            </h1>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              <span className="sr-only">ID de la sala</span>
              <span className="font-mono text-xs font-bold text-slate-800 break-all select-all">{room.id}</span>
            </div>
            <Button
              variant="outline"
              onClick={() => void copy(room.id)}
              icon={<Copy className="w-4 h-4 shrink-0" aria-hidden="true" />}
              className="min-h-11 px-3 py-1.5 shrink-0"
              aria-label={`Copiar ID de la sala ${room.name}`}
            >
              {copiedId === room.id ? 'Copiado' : 'Copiar ID'}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isHost && (
              <RoomActions room={room} inRoom
                onDeletingChange={(pending) => { deletingHere.current = pending; }}
                onRenamed={(value) => { setName(value); setNotice(`Nombre actualizado: «${value}».`); }}
                onDeleted={() => leaveDeleted(true)} />
            )}
            <Button
              variant="outline"
              aria-expanded={panelOpen}
              aria-controls="room-panel"
              onClick={() => setPanelOpen(!panelOpen)}
              icon={<PanelRight size={16} aria-hidden="true" />}
              className="min-h-11 px-3.5 py-2 shrink-0"
            >
              {panelOpen ? 'Ocultar panel' : 'Mostrar panel'}
            </Button>
          </div>
        </div>
      </header>

      {(notice || liveError || justCreated) && (
        <div className="bg-slate-950 px-4 pt-3 shrink-0 space-y-2">
          {notice && <Alert tone="success" onDismiss={() => setNotice('')}>{notice}</Alert>}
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

      <div className={`flex-1 min-h-0 grid grid-cols-1 ${panelOpen ? 'lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}>
        <div className="min-w-0 min-h-0 flex flex-col bg-slate-950">
          {stage}
        </div>
        <aside id="room-panel" hidden={!panelOpen} className={`min-w-0 min-h-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 ${panelOpen ? 'flex flex-col' : 'hidden'}`}>
          <div role="group" aria-label="Vista de la sala" className="p-2.5 border-b border-slate-200 bg-slate-50 grid grid-cols-2 gap-1.5 shrink-0">
            <button aria-pressed={mobilePanel === 'chat'} onClick={() => setMobilePanel('chat')} aria-controls="room-chat"
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm cursor-pointer">
              <MessageSquare size={15} /> Chat
            </button>
            <button aria-pressed={mobilePanel === 'people'} onClick={() => setMobilePanel('people')} aria-controls="room-participants"
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm cursor-pointer">
              <Users size={15} /> Participantes ({people.length})
            </button>
          </div>
          <RoomChat uid={uid} visibleOnMobile={mobilePanel === 'chat'} {...chat} />
          <section id="room-participants" hidden={mobilePanel !== 'people'} className={`flex-1 min-h-0 overflow-y-auto bg-white p-4 ${mobilePanel === 'people' ? 'flex flex-col' : 'hidden'}`}>
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900"><Users size={17} className="text-indigo-600" />Participantes ({people.length})</h2>
            <ul className="space-y-2.5">
              {people.map(person => <li key={person.uid} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                {person.avatarUrl ? <img src={person.avatarUrl} alt="" className="size-10 rounded-full object-cover" /> :
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-800">{person.displayName[0]}</span>}
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{person.displayName}</p>
                  <p className="truncate text-xs text-slate-600">{person.username && `@${person.username}`}{person.uid === ownerId && ' · Anfitrión'}</p></div>
                <ParticipantIcons {...person} />
              </li>)}
            </ul>
          </section>
        </aside>
      </div>

      <Modal
        isOpen={showLeaveModal}
        onClose={() => setShowLeaveModal(false)}
        role="alertdialog"
        titleId="leave-room-title"
        title="¿Salir de la sala?"
        descriptionId="leave-room-subtitle"
        description={<p className="text-slate-600">{room.name}</p>}
        icon={
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0" aria-hidden="true">
            <LogOut className="w-5 h-5" />
          </div>
        }
        closeLabel="Cerrar ventana de salir de la sala"
        initialFocusRef={cancelLeaveRef}
      >
        <p className="text-sm text-slate-600 leading-relaxed [text-wrap:pretty]">
          Se cerrará tu conexión de audio y video en esta sesión. Podrás volver a entrar cuando quieras desde tu Panel o con el ID de la sala.
        </p>
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 mt-5 pt-4 border-t border-slate-200">
          <Button ref={cancelLeaveRef} variant="outline" onClick={() => setShowLeaveModal(false)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            icon={<LogOut className="w-4 h-4" aria-hidden="true" />}
            onClick={() => {
              setShowLeaveModal(false);
              call?.close();
              navigate('/panel');
            }}
          >
            Salir de la sala
          </Button>
        </div>
      </Modal>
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