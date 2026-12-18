import { io } from 'socket.io-client';
import { RoomCall, type DevicePreferences, type Medium } from './roomCall';
import type { User } from 'firebase/auth';
import { MAX_MESSAGE_LENGTH, type ChatMessage, type SendMessage } from './chat';

export interface Participant {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing?: boolean;
}

interface RoomListeners {
  joined(send: SendMessage): void;
  messageReceived(message: ChatMessage): void;
  membersChanged(members: string[]): void;
  profilesChanged(profiles: Participant[]): void;
  callChanged(call: RoomCall | null): void;
  presenterChanged?(presenterUid: string | null): void;
  renamed(name: string): void;
  deleted(): void;
  missing(): void;
  unavailable(): void;
}

/** Una suscripción por vista. El servidor deja el canal al desconectar el socket. */
export function watchRoom(roomId: string, user: User, listeners: RoomListeners) {
  const url = import.meta.env.VITE_REALTIME_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
  if (!url) {
    listeners.unavailable();
    return () => {};
  }
  let active = true;
  let call: RoomCall | null = null;
  const endCall = () => {
    call?.close();
    call = null;
    if (active) listeners.callChanged(null);
  };
  // Lo que estaba encendido antes de un corte de red se recupera al volver a entrar.
  let resume: Medium[] = [];
  let devicePreferences: DevicePreferences | null = null;
  let joinedBefore = false;
  let admitted = false;
  let presenterUid: string | null = null;
  const members = new Set<string>();
  const profiles = new Map<string, Participant>();
  const publishProfiles = () => listeners.profilesChanged([...profiles.values()]);
  const publishPresenter = (next: string | null) => {
    presenterUid = next;
    for (const [id, profile] of profiles) {
      const sharing = id === next;
      if (Boolean(profile.screenSharing) !== sharing) {
        profiles.set(id, { ...profile, screenSharing: sharing });
      }
    }
    publishProfiles();
    listeners.presenterChanged?.(next);
  };
  const socket = io(url, {
    autoConnect: false,
    auth: (done) => {
      void user.getIdToken(true).then(token => { if (active) done({ token }); })
        .catch(() => { if (active) listeners.unavailable(); });
    },
  });
  const send: SendMessage = async (value) => {
    const text = value.trim();
    if (!active || !admitted || !socket.connected || !text || text.length > MAX_MESSAGE_LENGTH) {
      return { status: 'failed' };
    }
    try {
      const ack = await socket.timeout(8000).emitWithAck('message:send', { roomId, text });
      if (ack?.ok === false) return { status: 'failed' };
      return ack?.ok && ack.message?.roomId === roomId
        ? { status: 'sent', message: ack.message }
        : { status: 'unconfirmed' };
    } catch {
      return { status: 'unconfirmed' };
    }
  };
  socket.on('message:new', (message: ChatMessage) => {
    if (message?.roomId === roomId) listeners.messageReceived(message);
  });
  socket.on('connect', async () => {
    const connection = socket.id;
    try {
      const ack = await socket.timeout(8000).emitWithAck('room:join', { roomId });
      if (!active || !socket.connected || connection !== socket.id) return;
      if (ack.ok && ack.roomId === roomId) {
        members.clear();
        for (const uid of ack.members) members.add(uid);
        profiles.clear();
        for (const profile of ack.participants ?? []) profiles.set(profile.uid, profile);
        publishPresenter(typeof ack.presenterUid === 'string' ? ack.presenterUid : null);
        listeners.membersChanged([...members]);
        joinedBefore = true;
        admitted = true;
        listeners.joined(send);
        if (Array.isArray(ack.iceServers) && typeof RTCPeerConnection !== 'undefined' && typeof MediaStream !== 'undefined') {
          call = new RoomCall(
            socket,
            roomId,
            user.uid,
            ack.iceServers,
            (audioEnabled, videoEnabled, screenSharing) => {
              const me = profiles.get(user.uid);
              if (me) {
                profiles.set(user.uid, {
                  ...me,
                  audioEnabled,
                  videoEnabled,
                  ...(screenSharing !== undefined && { screenSharing }),
                });
              }
              if (screenSharing !== undefined) {
                if (screenSharing) publishPresenter(user.uid);
                else if (presenterUid === user.uid) publishPresenter(null);
                else publishProfiles();
              } else {
                publishProfiles();
              }
            },
            (uid) => profiles.get(uid)?.displayName
          );
          // Tras un corte, la llamada nueva usa los mismos micrófono, cámara y salida que se eligieron.
          if (devicePreferences) call.restorePreferences(devicePreferences);
          listeners.callChanged(call);
          // Solo quien entra ofrece a los ya presentes; no hay ofertas cruzadas.
          for (const uid of members) if (uid !== user.uid) call.offer(uid);
          if (resume.length) void call.resume(resume);
          resume = [];
        }
      } else if (ack.code === 'ROOM_NOT_FOUND' || ack.code === 'INVALID_ROOM_ID') {
        if (joinedBefore) listeners.deleted();
        else listeners.missing();
      } else listeners.unavailable();
    } catch {
      if (active && connection === socket.id) listeners.unavailable();
    }
  });
  socket.on('presence:joined', ({ roomId: id, uid, participant }) => {
    if (id !== roomId) return;
    members.add(uid);
    if (participant) profiles.set(uid, participant);
    publishProfiles();
    listeners.membersChanged([...members]);
  });
  socket.on('presence:left', ({ roomId: id, uid }) => {
    if (id !== roomId) return;
    members.delete(uid);
    call?.leave(uid);
    profiles.delete(uid);
    if (presenterUid === uid) publishPresenter(null);
    else publishProfiles();
    listeners.membersChanged([...members]);
  });
  socket.on('media:updated', ({ roomId: id, uid, audioEnabled, videoEnabled }) => {
    const profile = profiles.get(uid);
    if (id !== roomId || !profile) return;
    profiles.set(uid, { ...profile, audioEnabled, videoEnabled });
    publishProfiles();
  });
  socket.on('screen:started', ({ roomId: id, uid }) => {
    if (id !== roomId || typeof uid !== 'string') return;
    publishPresenter(uid);
  });
  socket.on('screen:stopped', ({ roomId: id, uid }) => {
    if (id !== roomId) return;
    if (presenterUid === uid || typeof uid !== 'string') publishPresenter(null);
    else {
      const profile = profiles.get(uid);
      if (profile) {
        profiles.set(uid, { ...profile, screenSharing: false });
        publishProfiles();
      }
    }
  });
  socket.on('room:updated', (data) => {
    if (data?.roomId === roomId && typeof data.name === 'string') listeners.renamed(data.name);
  });
  for (const event of ['webrtc:offer', 'webrtc:answer']) {
    socket.on(event, ({ roomId: id, from, sdp }) => {
      if (id === roomId && members.has(from)) call?.description(from, sdp);
    });
  }
  socket.on('webrtc:ice-candidate', ({ roomId: id, from, candidate }) => {
    if (id === roomId && members.has(from)) call?.candidate(from, candidate);
  });
  socket.on('room:deleted', (data) => {
    if (data?.roomId === roomId) {
      admitted = false;
      presenterUid = null;
      listeners.presenterChanged?.(null);
      endCall();
      listeners.deleted();
    }
  });
  socket.on('connect_error', listeners.unavailable);
  socket.on('disconnect', (reason) => {
    // Al salir u ocultar la página se apagan los dispositivos a propósito; tras un corte, no.
    resume = reason === 'io client disconnect' ? [] : call?.activeDevices() ?? resume;
    devicePreferences = call?.preferences() ?? devicePreferences;
    admitted = false;
    presenterUid = null;
    endCall();
    members.clear();
    profiles.clear();
    listeners.membersChanged([]);
    publishProfiles();
    listeners.presenterChanged?.(null);
    listeners.unavailable();
    // El servidor cierra la conexión cuando vence el token.
    if (reason === 'io server disconnect') socket.connect();
  });
  socket.on('auth:expiring', async () => {
    try {
      const token = await user.getIdToken(true);
      if (!active || !socket.connected) return;
      const ack = await socket.timeout(8000).emitWithAck('auth:renew', { token });
      if (!ack?.ok) {
        console.warn('No se pudo renovar el token en tiempo real:', ack?.code);
      }
    } catch {
      // Si falla la renovación, el servidor cerrará el socket al vencer y el cliente reconectará.
    }
  });
  socket.connect();
  const hide = () => socket.disconnect();
  const restore = (event: PageTransitionEvent) => { if (event.persisted) socket.connect(); };
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', restore);
  return () => {
    active = false;
    endCall();
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', restore);
    socket.removeAllListeners();
    socket.disconnect();
  };
}