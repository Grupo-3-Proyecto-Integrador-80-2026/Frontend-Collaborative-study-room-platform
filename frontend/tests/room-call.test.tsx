import { afterEach, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { RoomCall } from '../src/services/roomCall';
import { PeerMedia } from '../src/services/peerMedia';

class TestStream {
  tracks: MediaStreamTrack[] = [];
  getTracks() { return [...this.tracks]; }
  getAudioTracks() { return this.tracks.filter(track => track.kind === 'audio'); }
  getVideoTracks() { return this.tracks.filter(track => track.kind === 'video'); }
  addTrack(track: MediaStreamTrack) { this.tracks.push(track); }
  removeTrack(track: MediaStreamTrack) { this.tracks = this.tracks.filter(item => item !== track); }
}

function fixture() {
  vi.stubGlobal('MediaStream', TestStream);
  const capture = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: capture } });
  const emit = vi.fn().mockResolvedValue({ ok: true });
  const socket = { connected: true, timeout: () => ({ emitWithAck: emit }) };
  const ownState = vi.fn();
  const call = new RoomCall(socket as unknown as Socket, 'room', 'ana', [], ownState);
  return { capture, emit, call, ownState };
}
function device(kind: string) {
  const stream = new TestStream();
  const stop = vi.fn();
  stream.addTrack({ kind, readyState: 'live', stop } as unknown as MediaStreamTrack);
  return { stream, stop };
}
afterEach(() => vi.unstubAllGlobals());

it('conserva el audio si se deniega la cámara y detiene ambos dispositivos al salir', async () => {
  const { call, capture, emit } = fixture();
  const audio = device('audio');
  const video = device('video');
  capture.mockResolvedValueOnce(audio.stream).mockRejectedValueOnce(new DOMException('', 'NotAllowedError')).mockResolvedValueOnce(video.stream);
  await call.toggle('audio');
  await call.toggle('video');
  expect(call.getSnapshot()).toMatchObject({ audio: true, video: false, notice: expect.stringMatching(/permisos del sitio.*chat/) });
  await call.toggle('video');
  expect(emit).toHaveBeenLastCalledWith('media:state', { roomId: 'room', audioEnabled: true, videoEnabled: true });
  call.close();
  expect(audio.stop).toHaveBeenCalledOnce();
  expect(video.stop).toHaveBeenCalledOnce();
});

it('libera la cámara si el permiso llega después de salir y no publica un estado obsoleto', async () => {
  const { call, capture, emit } = fixture();
  const video = device('video');
  let grant!: (stream: TestStream) => void;
  capture.mockReturnValue(new Promise<TestStream>(resolve => { grant = resolve; }));
  const first = call.toggle('video');
  await call.toggle('video');
  expect(capture).toHaveBeenCalledTimes(1);
  call.close();
  grant(video.stream);
  await first;
  expect(video.stop).toHaveBeenCalledOnce();
  expect(emit).not.toHaveBeenCalled();
});

it('explica la ausencia de dispositivo y permite reintentar sin recargar la sala', async () => {
  const { call, capture } = fixture();
  capture.mockRejectedValueOnce(new DOMException('', 'NotFoundError')).mockResolvedValueOnce(device('audio').stream);
  await call.toggle('audio');
  expect(call.getSnapshot().notice).toContain('Conecta un dispositivo');
  await call.toggle('audio');
  expect(call.getSnapshot().audio).toBe(true);
  await call.toggle('audio');
  expect(call.getSnapshot().audio).toBe(false);
});

it('retiene ICE temprano hasta aplicar la oferta y emite una respuesta dirigida', async () => {
  fixture();
  const order: string[] = [];
  class Peer {
    remoteDescription?: RTCSessionDescriptionInit;
    setRemoteDescription(sdp: RTCSessionDescriptionInit) { this.remoteDescription = sdp; order.push('oferta'); }
    addIceCandidate() { order.push('ICE'); }
    getTransceivers() { return []; }
    createAnswer() { return { type: 'answer', sdp: 'respuesta' }; }
    setLocalDescription() { order.push('respuesta'); }
    close() { order.push('salida'); }
  }
  vi.stubGlobal('RTCPeerConnection', Peer);
  const send = vi.fn();
  const peer = new PeerMedia([], new MediaStream(), send, vi.fn(), vi.fn());
  peer.candidate({ candidate: 'candidato' });
  peer.description({ type: 'offer', sdp: 'oferta' });
  await vi.waitFor(() => expect(send).toHaveBeenCalledWith('webrtc:answer', { sdp: { type: 'answer', sdp: 'respuesta' } }));
  peer.close();
  expect(order).toEqual(['oferta', 'ICE', 'respuesta', 'salida']);
});

it('recupera los dispositivos que estaban encendidos y lo avisa', async () => {
  const before = fixture();
  before.capture.mockResolvedValueOnce(device('audio').stream).mockResolvedValueOnce(device('video').stream);
  await before.call.toggle('audio');
  await before.call.toggle('video');
  const kinds = before.call.activeDevices();
  expect(kinds).toEqual(['audio', 'video']);
  before.call.close();

  const after = fixture();
  after.capture.mockResolvedValueOnce(device('audio').stream).mockResolvedValueOnce(device('video').stream);
  await after.call.resume(kinds);
  expect(after.call.getSnapshot()).toMatchObject({ audio: true, video: true, notice: 'Se restableció la conexión y volvimos a activar el micrófono y la cámara.' });
  expect(after.emit).toHaveBeenLastCalledWith('media:state', { roomId: 'room', audioEnabled: true, videoEnabled: true });
});

it('si al reconectar se niega la cámara, conserva el micrófono y explica cómo habilitarla', async () => {
  const { call, capture } = fixture();
  capture.mockResolvedValueOnce(device('audio').stream).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  await call.resume(['audio', 'video']);
  expect(call.getSnapshot()).toMatchObject({ audio: true, video: false, notice: expect.stringMatching(/bloqueó la cámara/) });
});

it('reemplaza la cámara por la pantalla al compartir y restaura la cámara al detener desde app o navegador', async () => {
  const { call, capture, emit } = fixture();
  const display = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: capture, getDisplayMedia: display } });
  const camera = device('video');
  const screen = device('video');
  capture.mockResolvedValueOnce(camera.stream);
  display.mockResolvedValueOnce(screen.stream);

  await call.toggle('video');
  await call.toggleScreen();

  expect(emit).toHaveBeenCalledWith('screen:start', { roomId: 'room' });
  // Decisión BE Lead: videoEnabled sigue en true aunque esté presentando pantalla
  expect(emit).toHaveBeenLastCalledWith('media:state', { roomId: 'room', audioEnabled: false, videoEnabled: true });
  expect(call.getSnapshot()).toMatchObject({ video: true, screen: true });

  // Detiene desde el botón nativo del navegador (track.onended)
  screen.stream.tracks[0].onended?.(new Event('ended'));
  await vi.waitFor(() => expect(emit).toHaveBeenCalledWith('screen:stop', { roomId: 'room' }));
  expect(screen.stop).toHaveBeenCalledOnce();
  expect(camera.stop).not.toHaveBeenCalled();
  expect(call.getSnapshot()).toMatchObject({ video: true, screen: false });
  expect(call.getSnapshot().notice).toContain('Volvió tu cámara');

  call.close();
});

it('cancela el selector sin emitir cambios y detiene la captura si recibe SCREEN_SHARE_BUSY', async () => {
  const capture = vi.fn();
  const display = vi.fn();
  vi.stubGlobal('MediaStream', TestStream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: capture, getDisplayMedia: display } });
  const emit = vi.fn().mockResolvedValue({ ok: false, code: 'SCREEN_SHARE_BUSY', presenterUid: 'luis' });
  const socket = { connected: true, timeout: () => ({ emitWithAck: emit }) };
  const call = new RoomCall(socket as unknown as Socket, 'room', 'ana', [], vi.fn(), uid => (uid === 'luis' ? 'Luis Díaz' : undefined));

  // Cancelación del usuario
  display.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  await call.toggleScreen();
  expect(emit).not.toHaveBeenCalled();
  expect(call.getSnapshot().screen).toBe(false);

  // Condición de carrera: otro ya presentó primero
  const screen = device('video');
  display.mockResolvedValueOnce(screen.stream);
  await call.toggleScreen();
  expect(screen.stop).toHaveBeenCalledOnce();
  expect(call.getSnapshot()).toMatchObject({ screen: false, notice: 'Luis Díaz ya está presentando su pantalla.' });
  call.close();
});