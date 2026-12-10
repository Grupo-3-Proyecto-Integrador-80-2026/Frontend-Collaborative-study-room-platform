import type { Socket } from 'socket.io-client';
import { PeerMedia } from './peerMedia';

export type Medium = 'audio' | 'video';
export type ControlMedium = Medium | 'screen';

const device = { audio: 'el micrófono', video: 'la cámara' };

function permissionHelp(kind: Medium, error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `El navegador bloqueó ${device[kind]}. Abre los permisos del sitio junto a la dirección, permite su uso y vuelve a activarlo. Puedes seguir en el chat.`;
  if (name === 'NotFoundError')
    return `No encontramos ${device[kind]}. Conecta un dispositivo y vuelve a intentarlo. Puedes seguir en el chat.`;
  return `No pudimos abrir ${device[kind]}. Revisa el dispositivo y cierra otras aplicaciones que lo estén usando. El chat sigue disponible.`;
}

function isPermissionDeniedError(error: unknown): boolean {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  return name === 'NotAllowedError' || name === 'SecurityError';
}

function screenHelp(error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError')
    return 'Cancelaste la selección de pantalla. No se realizaron cambios en la sala.';
  if (name === 'NotFoundError')
    return 'No encontramos una pantalla o ventana disponible para compartir.';
  return 'No pudimos compartir la pantalla. Revisa los permisos del navegador.';
}

export const idleCall = {
  streams: new Map<string, MediaStream>(),
  busy: new Set<ControlMedium>(),
  audio: false,
  video: false,
  screen: false,
  notice: '',
  permissionDenied: null as Medium | null,
  screenError: null as string | null,
};
export const noSubscription = () => () => {};
export const idleSnapshot = () => idleCall;

export class RoomCall {
  private peers = new Map<string, PeerMedia>();
  private local = new MediaStream();
  private audioTrack: MediaStreamTrack | null = null;
  private cameraTrack: MediaStreamTrack | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private listeners = new Set<() => void>();
  private state = { ...idleCall, streams: new Map<string, MediaStream>(), busy: new Set<ControlMedium>() };
  private closed = false;
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private socket: Socket;
  private roomId: string;
  private uid: string;
  private ice: RTCIceServer[];
  private ownState: (audio: boolean, video: boolean, screen?: boolean) => void;
  private participantName?: (uid: string) => string | undefined;
  constructor(
    socket: Socket,
    roomId: string,
    uid: string,
    ice: RTCIceServer[],
    ownState: (audio: boolean, video: boolean, screen?: boolean) => void,
    participantName?: (uid: string) => string | undefined
  ) {
    this.socket = socket;
    this.roomId = roomId;
    this.uid = uid;
    this.ice = ice;
    this.ownState = ownState;
    this.participantName = participantName;
  }

  get canShareScreen(): boolean {
    return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  }

  private update(changes: Partial<typeof idleCall>) {
    if (this.closed) return;
    this.state = { ...this.state, ...changes };
    for (const notify of this.listeners) notify();
  }

  private async send(event: string, payload: object, peer?: string) {
    if (this.closed || !this.socket.connected) return;
    try {
      const ack = await this.socket.timeout(8000).emitWithAck(event, { ...payload, roomId: this.roomId });
      if (!ack?.ok && ack?.code !== 'PEER_NOT_IN_ROOM') throw new Error();
    } catch {
      if (!peer || this.peers.has(peer)) this.connectionFailed();
    }
  }

  private connectionFailed = () => this.update({ notice: 'No pudimos conectar el audio y el video. Sal de la sala y vuelve a entrar para reintentar. El chat sigue disponible.' });

  private peer(uid: string) {
    if (this.closed || uid === this.uid) return;
    const existing = this.peers.get(uid);
    if (existing) return existing;
    try {
      const peer = new PeerMedia(this.ice, this.local,
        (event, data) => void this.send(event, { to: uid, ...data }, uid),
        stream => this.update({ streams: new Map(this.state.streams).set(uid, stream) }),
        this.connectionFailed);
      this.peers.set(uid, peer);
      return peer;
    } catch { this.connectionFailed(); }
  }

  offer(uid: string) { this.peer(uid)?.offer(); }
  description(from: string, sdp: RTCSessionDescriptionInit) { this.peer(from)?.description(sdp); }
  candidate(from: string, candidate: RTCIceCandidateInit) { this.peer(from)?.candidate(candidate); }
  leave(uid: string) {
    this.peers.get(uid)?.close();
    this.peers.delete(uid);
    const streams = new Map(this.state.streams);
    streams.delete(uid);
    this.update({ streams });
  }

  /** Mantiene en `this.local` las pistas salientes: la pantalla tiene prioridad sobre la cámara. */
  private syncLocalStream() {
    if (this.audioTrack && this.audioTrack.readyState !== 'live') this.audioTrack = null;
    if (this.cameraTrack && this.cameraTrack.readyState !== 'live') this.cameraTrack = null;
    if (this.screenTrack && this.screenTrack.readyState !== 'live') this.screenTrack = null;

    const desired = new Set<MediaStreamTrack>();
    if (this.audioTrack) desired.add(this.audioTrack);
    const activeVideo = this.screenTrack ?? this.cameraTrack;
    if (activeVideo) desired.add(activeVideo);

    const current = this.local.getTracks();
    for (const track of current) {
      if (!desired.has(track)) this.local.removeTrack(track);
    }
    for (const track of desired) {
      if (!current.includes(track)) this.local.addTrack(track);
    }
  }

  private publishTracks() {
    this.syncLocalStream();
    const audio = Boolean(this.audioTrack);
    // Decisión BE Lead: videoEnabled siempre indica la cámara, aunque esté presentando pantalla.
    const video = Boolean(this.cameraTrack);
    const screen = Boolean(this.screenTrack);
    const streams = new Map(this.state.streams).set(this.uid, this.local);
    this.update({ audio, video, screen, streams });
    for (const peer of this.peers.values()) peer.tracksChanged();
    this.ownState(audio, video, screen);
    void this.send('media:state', { audioEnabled: audio, videoEnabled: video });
  }

  dismissPermissionError() {
    this.update({ permissionDenied: null });
  }

  async retryPermission() {
    const kind = this.state.permissionDenied;
    if (!kind) return;
    this.update({ permissionDenied: null });
    await this.toggle(kind);
  }

  dismissScreenError() {
    this.update({ screenError: null });
  }

  async toggle(kind: Medium) {
    if (this.closed || this.state.busy.has(kind)) return;
    const current = kind === 'audio' ? this.audioTrack : this.cameraTrack;
    if (current) {
      current.onended = null;
      current.stop();
      if (kind === 'audio') this.audioTrack = null;
      else this.cameraTrack = null;
      this.publishTracks();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.update({ notice: 'Para usar cámara y micrófono, abre la sala con HTTPS en un navegador compatible. Puedes seguir en el chat.' });
      return;
    }
    this.update({ busy: new Set(this.state.busy).add(kind), notice: '', permissionDenied: null });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
      const track = stream.getTracks().find(item => item.kind === kind && item.readyState === 'live');
      for (const item of stream.getTracks()) if (this.closed || item !== track) item.stop();
      if (this.closed) return;
      if (!track) throw new DOMException('Sin dispositivo', 'NotFoundError');
      if (kind === 'audio') this.audioTrack = track;
      else this.cameraTrack = track;
      track.onended = () => {
        if (kind === 'audio') this.audioTrack = null;
        else this.cameraTrack = null;
        this.publishTracks();
        this.update({ notice: `Se desconectó ${device[kind]}. Puedes volver a activarlo o seguir en el chat.` });
      };
      this.publishTracks();
      if (kind === 'video' && this.screenTrack) {
        this.update({ notice: 'Cámara activada; se mostrará cuando dejes de compartir pantalla.' });
      }
    } catch (error) {
      this.update({
        notice: permissionHelp(kind, error),
        permissionDenied: isPermissionDeniedError(error) ? kind : null,
      });
    } finally {
      const busy = new Set(this.state.busy);
      busy.delete(kind);
      this.update({ busy });
    }
  }

  async toggleScreen() {
    if (this.closed || this.state.busy.has('screen')) return;
    if (this.screenTrack) {
      await this.stopScreenShare(false);
      return;
    }
    if (!this.canShareScreen) {
      const msg = 'Tu navegador o dispositivo no permite compartir pantalla. Usa un computador para presentar.';
      this.update({ notice: msg, screenError: msg });
      return;
    }

    this.update({ busy: new Set(this.state.busy).add('screen'), notice: '', screenError: null });
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getTracks().find(item => item.kind === 'video' && item.readyState === 'live');
      for (const item of stream.getTracks()) if (this.closed || item !== track) item.stop();
      if (this.closed) return;
      if (!track) throw new DOMException('Sin pantalla', 'NotFoundError');

      let ack: { ok?: boolean; code?: string; presenterUid?: string } | undefined;
      try {
        if (!this.socket.connected) throw new Error('DISCONNECTED');
        ack = await this.socket.timeout(8000).emitWithAck('screen:start', { roomId: this.roomId });
      } catch {
        track.stop();
        this.update({ notice: 'No pudimos iniciar la presentación de pantalla. Revisa tu conexión e inténtalo de nuevo.' });
        return;
      }

      if (this.closed) {
        track.stop();
        if (ack?.ok && this.socket.connected) {
          void this.socket.timeout(8000).emitWithAck('screen:stop', { roomId: this.roomId }).catch(() => {});
        }
        return;
      }

      if (!ack?.ok) {
        track.stop();
        if (ack?.code === 'SCREEN_SHARE_BUSY') {
          const presenter = typeof ack.presenterUid === 'string' ? this.participantName?.(ack.presenterUid) : undefined;
          this.update({
            notice: presenter
              ? `${presenter} ya está presentando su pantalla.`
              : 'Otro participante ya está presentando su pantalla.',
          });
        } else {
          this.update({ notice: 'No pudimos iniciar la presentación de pantalla. Inténtalo de nuevo.' });
        }
        return;
      }

      this.screenTrack = track;
      track.onended = () => {
        void this.stopScreenShare(true);
      };
      this.publishTracks();
      this.update({ notice: 'Estás compartiendo tu pantalla.' });
    } catch (error) {
      const msg = screenHelp(error);
      const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
      const cancelled = name === 'NotAllowedError' || name === 'AbortError';
      this.update({ notice: msg, screenError: cancelled ? null : msg });
    } finally {
      const busy = new Set(this.state.busy);
      busy.delete('screen');
      this.update({ busy });
    }
  }

  async stopScreenShare(fromBrowser = false) {
    if (!this.screenTrack) return;
    const track = this.screenTrack;
    this.screenTrack = null;
    track.onended = null;
    track.stop();

    this.publishTracks();
    const restored = this.cameraTrack ? ' Volvió tu cámara.' : '';
    this.update({
      notice: `${fromBrowser ? 'Detuviste la presentación desde el navegador.' : 'Dejaste de compartir pantalla.'}${restored}`,
    });

    if (!this.closed && this.socket.connected) {
      await this.socket.timeout(8000).emitWithAck('screen:stop', { roomId: this.roomId }).catch(() => {});
    }
  }

  /** Dispositivos encendidos, para recuperarlos si se corta la conexión. */
  activeDevices(): Medium[] {
    return (['audio', 'video'] as const).filter(kind => this.state[kind]);
  }

  /** Tras reconectar, vuelve a encender lo que estaba activo y lo avisa. */
  async resume(kinds: Medium[]) {
    let failed = false;
    for (const kind of kinds) {
      await this.toggle(kind);
      if (!this.state[kind]) failed = true;
    }
    if (!failed && kinds.length) {
      const names = kinds.map(kind => device[kind]).join(' y ');
      this.update({ notice: `Se restableció la conexión y volvimos a activar ${names}.` });
    }
  }

  close() {
    this.closed = true;
    const uniqueTracks = new Set([this.audioTrack, this.cameraTrack, this.screenTrack, ...this.local.getTracks()]);
    for (const track of uniqueTracks) {
      if (!track) continue;
      track.onended = null;
      track.stop();
    }
    this.audioTrack = null;
    this.cameraTrack = null;
    this.screenTrack = null;
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
    this.listeners.clear();
  }
}