import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

type Handler = (...args: unknown[]) => unknown;
const sockets: FakeSocket[] = [];
class FakeSocket {
  handlers = new Map<string, Handler[]>();
  connected = false;
  id = 'socket-1';
  constructor() { sockets.push(this); }
  on(event: string, handler: Handler) { this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]); return this; }
  async fire(event: string, ...args: unknown[]) { for (const handler of this.handlers.get(event) ?? []) await handler(...args); }
  connect() { this.connected = true; void this.fire('connect'); return this; }
  disconnect() { this.connected = false; void this.fire('disconnect', 'io client disconnect'); return this; }
  removeAllListeners() { this.handlers.clear(); return this; }
  timeout() {
    return { emitWithAck: async (event: string) => event === 'room:join'
      ? { ok: true, roomId: 'room', members: ['ana', 'luis'], participants: [], iceServers: [] } : { ok: true } };
  }
}
const calls: { resume: ReturnType<typeof vi.fn>; activeDevices: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; restorePreferences: ReturnType<typeof vi.fn> }[] = [];
const preferences = { chosen: { audio: 'usb' }, output: 'parlantes' };
vi.mock('socket.io-client', () => ({ io: () => new FakeSocket() }));
vi.mock('../src/services/roomCall', () => ({
  RoomCall: class {
    resume = vi.fn();
    activeDevices = vi.fn(() => ['audio', 'video']);
    preferences = vi.fn(() => preferences);
    restorePreferences = vi.fn();
    offer = vi.fn();
    close = vi.fn();
    constructor() { calls.push(this); }
  },
}));

const getIdToken = vi.fn(async () => 'token');
const user = { uid: 'ana', getIdToken } as unknown as User;
const listeners = () => ({
  joined: vi.fn(), messageReceived: vi.fn(), membersChanged: vi.fn(), profilesChanged: vi.fn(), callChanged: vi.fn(),
  renamed: vi.fn(), deleted: vi.fn(), missing: vi.fn(), unavailable: vi.fn(),
});

beforeEach(() => {
  vi.stubEnv('VITE_REALTIME_URL', 'https://realtime.test');
  vi.stubGlobal('RTCPeerConnection', class {});
  vi.stubGlobal('MediaStream', class {});
  sockets.length = 0; calls.length = 0;
  getIdToken.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function joined() {
  const { watchRoom } = await import('../src/services/roomEvents');
  const stop = watchRoom('room', user, listeners());
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  return { socket: sockets[0], stop };
}

it('tras un corte de red vuelve a encender en la nueva llamada lo que estaba activo', async () => {
  const { socket, stop } = await joined();
  await socket.fire('disconnect', 'transport close');
  expect(calls[0].close).toHaveBeenCalled();
  await socket.fire('connect');
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1].resume).toHaveBeenCalledWith(['audio', 'video']);
  expect(calls[0].resume).not.toHaveBeenCalled();
  // Y con los mismos dispositivos que se eligieron antes del corte.
  expect(calls[0].restorePreferences).not.toHaveBeenCalled();
  expect(calls[1].restorePreferences).toHaveBeenCalledWith(preferences);
  stop();
});

it('no vuelve a encender nada si la desconexión fue a propósito (salir u ocultar la página)', async () => {
  const { socket, stop } = await joined();
  await socket.fire('disconnect', 'io client disconnect');
  await socket.fire('connect');
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1].resume).not.toHaveBeenCalled();
  stop();
});

it('renueva el token sin cortar la llamada cuando recibe auth:expiring', async () => {
  const { socket, stop } = await joined();
  const emit = vi.fn().mockResolvedValue({ ok: true });
  vi.spyOn(socket, 'timeout').mockReturnValue({ emitWithAck: emit });

  await socket.fire('auth:expiring', { expiresAt: new Date(Date.now() + 120_000).toISOString() });

  expect(getIdToken).toHaveBeenCalledWith(true);
  expect(emit).toHaveBeenCalledWith('auth:renew', { token: 'token' });
  expect(calls[0].close).not.toHaveBeenCalled();
  stop();
});