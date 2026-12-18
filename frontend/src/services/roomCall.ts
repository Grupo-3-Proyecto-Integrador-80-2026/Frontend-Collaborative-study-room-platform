import type { Socket } from 'socket.io-client';
import { PeerMedia } from './peerMedia';

export type Medium = 'audio' | 'video';
export type ControlMedium = Medium | 'screen';
/** Micrófono, cámara o salida de audio (altavoces o audífonos). */
export type DeviceKind = Medium | 'output';
export interface DeviceOption { id: string; label: string }
export interface DevicePreferences { chosen: Partial<Record<Medium, string>>; output: string }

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

const fallbackLabel: Record<DeviceKind, string> = { audio: 'Micrófono', video: 'Cámara', output: 'Salida de audio' };
const kindOf: Record<string, DeviceKind | undefined> = { audioinput: 'audio', videoinput: 'video', audiooutput: 'output' };

/** El navegador permite elegir por dónde suena el audio (Chrome, Edge y Firefox; Safari no). */
export const canPickOutput = () => typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

/**
 * Mezcla el micrófono y el audio de la pestaña compartida en una sola pista: así llega a los demás
 * por el mismo canal de audio ya negociado, sin renegociar la conexión ni cambiar el servidor.
 */
class AudioMix {
  private context = new AudioContext();
  private output = this.context.createMediaStreamDestination();
  private sources = new Map<MediaStreamTrack, MediaStreamAudioSourceNode>();
  readonly track = this.output.stream.getAudioTracks()[0];
  constructor() { void this.context.resume().catch(() => {}); }
  use(tracks: MediaStreamTrack[]) {
    for (const [track, source] of this.sources) {
      if (!tracks.includes(track)) { source.disconnect(); this.sources.delete(track); }
    }
    for (const track of tracks) {
      if (this.sources.has(track)) continue;
      const source = this.context.createMediaStreamSource(new MediaStream([track]));
      source.connect(this.output);
      this.sources.set(track, source);
    }
  }
  close() {
    for (const source of this.sources.values()) source.disconnect();
    this.sources.clear();
    this.track.stop();
    void this.context.close().catch(() => {});
  }
}

export const idleCall = {
  streams: new Map<string, MediaStream>(),
  busy: new Set<ControlMedium>(),
  audio: false,
  video: false,
  screen: false,
  /** Se está enviando el audio de la pestaña o ventana compartida. */
  tabAudio: false,
  notice: '',
  permissionDenied: null as Medium | null,
  screenError: null as string | null,
  devices: { audio: [], video: [], output: [] } as Record<DeviceKind, DeviceOption[]>,
  /** Dispositivo elegido o en uso; vacío si es el predeterminado del sistema. */
  selected: { audio: '', video: '', output: '' } as Record<DeviceKind, string>,
};
export const noSubscription = () => () => {};
export const idleSnapshot = () => idleCall;

export class RoomCall {
  private peers = new Map<string, PeerMedia>();
  private local = new MediaStream();
  private audioTrack: MediaStreamTrack | null = null;
  private cameraTrack: MediaStreamTrack | null = null;
  private screenTrack: MediaStreamTrack | null = null;
  private tabAudioTrack: MediaStreamTrack | null = null;
  private mix: AudioMix | null = null;
  /** Dispositivos que eligió la persona; sin elección se usa el predeterminado. */
  private chosen: Partial<Record<Medium, string>> = {};
  private watchingDevices = false;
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
    if (this.tabAudioTrack && (!this.screenTrack || this.tabAudioTrack.readyState !== 'live')) {
      this.tabAudioTrack.onended = null;
      this.tabAudioTrack.stop();
      this.tabAudioTrack = null;
    }

    let outgoingAudio = this.audioTrack;
    if (this.tabAudioTrack) {
      try {
        this.mix ??= new AudioMix();
        this.mix.use([this.audioTrack, this.tabAudioTrack].filter(track => track !== null));
        outgoingAudio = this.mix.track;
      } catch {
        // Sin Web Audio no se puede mezclar: se comparte solo la pantalla.
        this.tabAudioTrack.stop();
        this.tabAudioTrack = null;
      }
    }
    if (!this.tabAudioTrack && this.mix) {
      this.mix.close();
      this.mix = null;
    }

    const desired = new Set<MediaStreamTrack>();
    if (outgoingAudio) desired.add(outgoingAudio);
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
    const tabAudio = Boolean(this.tabAudioTrack);
    const streams = new Map(this.state.streams).set(this.uid, this.local);
    this.update({ audio, video, screen, tabAudio, streams, selected: this.selection() });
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

  /** Lo que se muestra como elegido: la elección de la persona o el dispositivo que está en uso. */
  private selection(): Record<DeviceKind, string> {
    const inUse = (track: MediaStreamTrack | null) => track?.getSettings?.().deviceId ?? '';
    return {
      audio: this.chosen.audio ?? inUse(this.audioTrack),
      video: this.chosen.video ?? inUse(this.cameraTrack),
      output: this.state.selected.output,
    };
  }

  /** Abre el micrófono o la cámara elegidos; si ese dispositivo ya no está, vuelve al predeterminado. */
  private async capture(kind: Medium): Promise<MediaStreamTrack> {
    const open = async (deviceId?: string) => {
      const stream = await navigator.mediaDevices.getUserMedia({ [kind]: deviceId ? { deviceId: { exact: deviceId } } : true });
      const track = stream.getTracks().find(item => item.kind === kind && item.readyState === 'live');
      for (const item of stream.getTracks()) if (this.closed || item !== track) item.stop();
      if (this.closed) throw new DOMException('Sala cerrada', 'AbortError');
      if (!track) throw new DOMException('Sin dispositivo', 'NotFoundError');
      return track;
    };
    const wanted = this.chosen[kind];
    if (!wanted) return open();
    try {
      return await open(wanted);
    } catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') throw error;
      delete this.chosen[kind];
      return open();
    }
  }

  private attach(kind: Medium, track: MediaStreamTrack) {
    if (kind === 'audio') this.audioTrack = track;
    else this.cameraTrack = track;
    track.onended = () => {
      if (kind === 'audio') this.audioTrack = null;
      else this.cameraTrack = null;
      this.publishTracks();
      this.update({ notice: `Se desconectó ${device[kind]}. Puedes volver a activarlo o seguir en el chat.` });
    };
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
      const track = await this.capture(kind);
      this.attach(kind, track);
      this.publishTracks();
      if (kind === 'video' && this.screenTrack) {
        this.update({ notice: 'Cámara activada; se mostrará cuando dejes de compartir pantalla.' });
      }
      // Con el permiso concedido, el navegador ya entrega los nombres de los dispositivos.
      void this.refreshDevices();
    } catch (error) {
      if (this.closed) return;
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

  /** Lista los micrófonos, cámaras y salidas de audio; se actualiza sola al conectar o quitar uno. */
  async refreshDevices() {
    if (this.closed || !navigator.mediaDevices?.enumerateDevices) return;
    if (!this.watchingDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', this.onDeviceChange);
      this.watchingDevices = true;
    }
    try {
      const found = await navigator.mediaDevices.enumerateDevices();
      const devices: Record<DeviceKind, DeviceOption[]> = { audio: [], video: [], output: [] };
      for (const item of found) {
        const kind = kindOf[item.kind];
        // Antes del primer permiso algunos navegadores no dan el identificador: no se puede elegir.
        if (!kind || !item.deviceId) continue;
        devices[kind].push({ id: item.deviceId, label: item.label || `${fallbackLabel[kind]} ${devices[kind].length + 1}` });
      }
      if (this.closed) return;
      for (const kind of ['audio', 'video'] as const) {
        if (this.chosen[kind] && !devices[kind].some(option => option.id === this.chosen[kind])) delete this.chosen[kind];
      }
      const output = devices.output.some(option => option.id === this.state.selected.output) ? this.state.selected.output : '';
      this.update({ devices, selected: { ...this.selection(), output } });
    } catch {
      // Sin acceso a la lista, los controles siguen usando los dispositivos predeterminados.
    }
  }

  private onDeviceChange = () => { void this.refreshDevices(); };

  /** Cambia de micrófono, cámara o salida de audio sin salir de la sala. */
  async selectDevice(kind: DeviceKind, id: string) {
    if (this.closed) return;
    const label = this.state.devices[kind].find(option => option.id === id)?.label ?? fallbackLabel[kind];
    if (kind === 'output') {
      this.update({ selected: { ...this.state.selected, output: id }, notice: `Ahora escuchas la sala por «${label}».` });
      return;
    }
    if (this.state.busy.has(kind)) return;
    this.chosen[kind] = id;
    const current = kind === 'audio' ? this.audioTrack : this.cameraTrack;
    if (!current) {
      this.update({ selected: this.selection(), notice: `Elegiste ${kind === 'audio' ? 'el micrófono' : 'la cámara'} «${label}». Se usará al activarlo.` });
      return;
    }
    if (current.getSettings?.().deviceId === id) {
      this.update({ selected: this.selection() });
      return;
    }
    this.update({ busy: new Set(this.state.busy).add(kind), notice: '' });
    try {
      let track: MediaStreamTrack;
      try {
        track = await this.capture(kind);
      } catch (error) {
        // Algunos equipos no abren dos cámaras a la vez: se suelta la actual y se intenta de nuevo.
        const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
        if (this.closed || kind !== 'video' || name !== 'NotReadableError') throw error;
        current.onended = null;
        current.stop();
        this.cameraTrack = null;
        this.publishTracks();
        track = await this.capture(kind);
      }
      current.onended = null;
      current.stop();
      this.attach(kind, track);
      this.publishTracks();
      this.update({ notice: `Cambiaste ${device[kind]} a «${label}».` });
    } catch (error) {
      if (this.closed) return;
      this.update({ selected: this.selection(), notice: permissionHelp(kind, error) });
    } finally {
      const busy = new Set(this.state.busy);
      busy.delete(kind);
      this.update({ busy });
    }
  }

  /** Comparte pantalla; con `withAudio`, el navegador ofrece incluir el audio de la pestaña o del sistema. */
  async toggleScreen(withAudio = false) {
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
      // Sin el audio del sistema: con la pantalla entera se oirían de vuelta las voces de la llamada.
      const options = withAudio ? { video: true, audio: true, systemAudio: 'exclude' } : { video: true, audio: false };
      const stream = await navigator.mediaDevices.getDisplayMedia(options as DisplayMediaStreamOptions);
      const track = stream.getTracks().find(item => item.kind === 'video' && item.readyState === 'live');
      // Solo algunas fuentes traen audio (una pestaña de Chrome, o la pantalla entera en Windows).
      const sound = withAudio ? stream.getAudioTracks().find(item => item.readyState === 'live') ?? null : null;
      for (const item of stream.getTracks()) if (this.closed || (item !== track && item !== sound)) item.stop();
      if (this.closed) return;
      if (!track) {
        sound?.stop();
        throw new DOMException('Sin pantalla', 'NotFoundError');
      }
      const release = () => { track.stop(); sound?.stop(); };

      let ack: { ok?: boolean; code?: string; presenterUid?: string } | undefined;
      try {
        if (!this.socket.connected) throw new Error('DISCONNECTED');
        ack = await this.socket.timeout(8000).emitWithAck('screen:start', { roomId: this.roomId });
      } catch {
        release();
        this.update({ notice: 'No pudimos iniciar la presentación de pantalla. Revisa tu conexión e inténtalo de nuevo.' });
        return;
      }

      if (this.closed) {
        release();
        if (ack?.ok && this.socket.connected) {
          void this.socket.timeout(8000).emitWithAck('screen:stop', { roomId: this.roomId }).catch(() => {});
        }
        return;
      }

      if (!ack?.ok) {
        release();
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
      if (sound) {
        this.tabAudioTrack = sound;
        sound.onended = () => {
          this.tabAudioTrack = null;
          this.publishTracks();
        };
      }
      this.publishTracks();
      this.update({
        notice: this.tabAudioTrack ? 'Estás compartiendo tu pantalla con el audio de la pestaña.'
          : withAudio ? 'Estás compartiendo tu pantalla sin audio: el navegador solo comparte el sonido de una pestaña cuando activas esa opción al elegirla.'
            : 'Estás compartiendo tu pantalla.',
      });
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
    if (this.tabAudioTrack) {
      this.tabAudioTrack.onended = null;
      this.tabAudioTrack.stop();
      this.tabAudioTrack = null;
    }

    this.publishTracks();
    const restored = this.cameraTrack ? ' Volvió tu cámara.' : '';
    this.update({
      notice: `${fromBrowser ? 'Detuviste la presentación desde el navegador.' : 'Dejaste de compartir pantalla.'}${restored}`,
    });

    if (!this.closed && this.socket.connected) {
      await this.socket.timeout(8000).emitWithAck('screen:stop', { roomId: this.roomId }).catch(() => {});
    }
  }

  /** Dispositivos elegidos, para conservarlos si se corta la conexión y se crea otra llamada. */
  preferences(): DevicePreferences {
    return { chosen: { ...this.chosen }, output: this.state.selected.output };
  }

  restorePreferences({ chosen, output }: DevicePreferences) {
    this.chosen = { ...chosen };
    this.update({ selected: { ...this.selection(), output } });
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
    if (this.watchingDevices) navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDeviceChange);
    const uniqueTracks = new Set([this.audioTrack, this.cameraTrack, this.screenTrack, this.tabAudioTrack, ...this.local.getTracks()]);
    for (const track of uniqueTracks) {
      if (!track) continue;
      track.onended = null;
      track.stop();
    }
    this.audioTrack = null;
    this.cameraTrack = null;
    this.screenTrack = null;
    this.tabAudioTrack = null;
    this.mix?.close();
    this.mix = null;
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
    this.listeners.clear();
  }
}