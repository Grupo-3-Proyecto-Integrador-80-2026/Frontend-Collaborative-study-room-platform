import type { Socket } from 'socket.io-client';
import { PeerMedia } from './peerMedia';

export type Medium = 'audio' | 'video';
const device = { audio: 'el micrófono', video: 'la cámara' };

function permissionHelp(kind: Medium, error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `El navegador bloqueó ${device[kind]}. Abre los permisos del sitio junto a la dirección, permite su uso y vuelve a activarlo. Puedes seguir en el chat.`;
  if (name === 'NotFoundError')
    return `No encontramos ${device[kind]}. Conecta un dispositivo y vuelve a intentarlo. Puedes seguir en el chat.`;
  return `No pudimos abrir ${device[kind]}. Revisa el dispositivo y cierra otras aplicaciones que lo estén usando. El chat sigue disponible.`;
}

export const idleCall = {
  streams: new Map<string, MediaStream>(), busy: new Set<Medium>(), audio: false, video: false, notice: '',
};
export const noSubscription = () => () => {};
export const idleSnapshot = () => idleCall;

export class RoomCall {
  private peers = new Map<string, PeerMedia>();
  private local = new MediaStream();
  private listeners = new Set<() => void>();
  private state = { ...idleCall, streams: new Map<string, MediaStream>() };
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
  private ownState: (audio: boolean, video: boolean) => void;
  constructor(socket: Socket, roomId: string, uid: string, ice: RTCIceServer[],
    ownState: (audio: boolean, video: boolean) => void) {
    this.socket = socket;
    this.roomId = roomId;
    this.uid = uid;
    this.ice = ice;
    this.ownState = ownState;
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

  private publishTracks() {
    const audio = this.local.getAudioTracks().length > 0;
    const video = this.local.getVideoTracks().length > 0;
    const streams = new Map(this.state.streams).set(this.uid, this.local);
    this.update({ audio, video, streams });
    for (const peer of this.peers.values()) peer.tracksChanged();
    this.ownState(audio, video);
    void this.send('media:state', { audioEnabled: audio, videoEnabled: video });
  }

  async toggle(kind: Medium) {
    if (this.closed || this.state.busy.has(kind)) return;
    const current = this.local.getTracks().find(track => track.kind === kind);
    if (current) {
      current.onended = null;
      current.stop();
      this.local.removeTrack(current);
      this.publishTracks();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.update({ notice: 'Para usar cámara y micrófono, abre la sala con HTTPS en un navegador compatible. Puedes seguir en el chat.' });
      return;
    }
    this.update({ busy: new Set(this.state.busy).add(kind), notice: '' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ [kind]: true });
      const track = stream.getTracks().find(item => item.kind === kind && item.readyState === 'live');
      for (const item of stream.getTracks()) if (this.closed || item !== track) item.stop();
      if (this.closed) return;
      if (!track) throw new DOMException('Sin dispositivo', 'NotFoundError');
      this.local.addTrack(track);
      track.onended = () => {
        this.local.removeTrack(track);
        this.publishTracks();
        this.update({ notice: `Se desconectó ${device[kind]}. Puedes volver a activarlo o seguir en el chat.` });
      };
      this.publishTracks();
    } catch (error) {
      this.update({ notice: permissionHelp(kind, error) });
    } finally {
      const busy = new Set(this.state.busy);
      busy.delete(kind);
      this.update({ busy });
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
    for (const track of this.local.getTracks()) {
      track.onended = null;
      track.stop();
    }
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
    this.listeners.clear();
  }
}
