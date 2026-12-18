import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { CallControls, CallMedia } from '../src/components/CallMedia';
import { idleCall, type RoomCall } from '../src/services/roomCall';

function fakeStream(audioTracks: MediaStreamTrack[] = []) {
  return { getAudioTracks: () => audioTracks } as unknown as MediaStream;
}

afterEach(() => vi.restoreAllMocks());

it('avisa y reintenta el audio remoto con el primer gesto de la página', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream()} local={false} camera={false} name="Luis QA" />);

  await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' });
  fireEvent.pointerDown(document.body);

  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('también reintenta al pulsar el propio aviso', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream()} local={false} camera={false} name="Luis QA" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' }));

  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('reintenta el audio cuando la pista remota deja de estar silenciada, sin cámara', async () => {
  const unmute = new Set<() => void>();
  const track = {
    addEventListener: (type: string, listener: () => void) => { if (type === 'unmute') unmute.add(listener); },
    removeEventListener: (type: string, listener: () => void) => { if (type === 'unmute') unmute.delete(listener); },
  } as unknown as MediaStreamTrack;
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream([track])} local={false} camera={false} name="Luis QA" />);

  await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' });
  for (const listener of unmute) listener();

  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('oculta el aviso si el navegador arranca el medio por su cuenta', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  render(<CallMedia stream={fakeStream()} local={false} camera={false} name="Luis QA" />);

  await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' });
  fireEvent.playing(screen.getByLabelText('Audio de Luis QA'));

  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('no muestra el aviso si la reproducción arranca a la primera', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream()} local={false} camera={false} name="Ana QA" />);

  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('button', { name: /pulsa para/i })).not.toBeInTheDocument();
});

it('no monta un elemento de audio para la vista previa local', () => {
  render(<CallMedia stream={fakeStream()} local camera={false} name="Ana QA" />);
  expect(screen.queryByLabelText('Audio de Ana QA')).not.toBeInTheDocument();
});

it('silencia y vuelve a escuchar a otra persona solo para quien escucha', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  const { container } = render(<CallMedia stream={fakeStream()} local={false} camera={false} name="Luis QA" />);
  const audio = container.querySelector('audio')!;
  const mute = screen.getByRole('button', { name: 'Silenciar a Luis QA' });
  expect(mute).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(mute);
  expect(mute).toHaveAttribute('aria-pressed', 'true');
  expect(audio.muted).toBe(true);
  fireEvent.click(mute);
  expect(audio.muted).toBe(false);
});

it('no ofrece silenciar la vista previa propia', () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream()} local camera={false} name="Yo" />);
  expect(screen.queryByRole('button', { name: /silenciar/i })).not.toBeInTheDocument();
});

it('CallControls muestra botones accesibles del prototipo con aria-pressed y sin violaciones de axe', async () => {
  const toggle = vi.fn().mockResolvedValue(undefined);
  const toggleScreen = vi.fn().mockResolvedValue(undefined);
  const call = { canShareScreen: true, toggle, toggleScreen } as unknown as RoomCall;
  const { container, rerender } = render(
    <MemoryRouter>
      <main>
        <CallControls call={call} state={{ ...idleCall, audio: false, video: true }} />
      </main>
    </MemoryRouter>
  );

  const mic = screen.getByRole('button', { name: /Silenciado/ });
  const cam = screen.getByRole('button', { name: /Cámara/ });
  expect(mic).toHaveAttribute('aria-pressed', 'false');
  expect(cam).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('link', { name: 'Salir de la sala' })).toHaveAttribute('href', '/panel');

  fireEvent.click(mic);
  expect(toggle).toHaveBeenCalledWith('audio');

  rerender(
    <MemoryRouter>
      <main>
        <CallControls call={call} state={{ ...idleCall, busy: new Set(['video']), audio: true, video: true }} />
      </main>
    </MemoryRouter>
  );
  expect(screen.getByRole('button', { name: /Cámara/ })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Esperando permiso del navegador');

  const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(results.violations).toEqual([]);
});

it('CallMedia muestra la pantalla compartida aunque la cámara esté apagada', () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  render(<CallMedia stream={fakeStream()} local={false} camera={false} sharing name="Ana Ruiz" />);
  const video = screen.getByLabelText('Pantalla compartida de Ana Ruiz');
  expect(video.className).not.toContain('opacity-0');
  expect(video.className).toContain('object-contain');
});

it('CallControls deshabilita compartir pantalla como «No disponible» si no hay soporte, o con el nombre de quien presenta, y dispara onLeave', () => {
  const onLeave = vi.fn();
  const call = { canShareScreen: false, toggle: vi.fn(), toggleScreen: vi.fn() } as unknown as RoomCall;
  const { rerender } = render(
    <MemoryRouter>
      <main>
        <CallControls call={call} state={idleCall} uid="ana" presenterUid={null} onLeave={onLeave} />
      </main>
    </MemoryRouter>
  );
  const btn = screen.getByRole('button', { name: 'No disponible para compartir pantalla en este dispositivo' });
  expect(btn).toBeDisabled();
  expect(btn).toHaveAccessibleDescription('Este navegador o dispositivo no permite compartir pantalla. Usa un computador para presentar.');

  fireEvent.click(screen.getByRole('button', { name: 'Salir de la sala' }));
  expect(onLeave).toHaveBeenCalledOnce();

  const supportedCall = { canShareScreen: true, toggle: vi.fn(), toggleScreen: vi.fn() } as unknown as RoomCall;
  rerender(
    <MemoryRouter>
      <main>
        <CallControls call={supportedCall} state={idleCall} uid="ana" presenterUid="luis" presenterName="Luis Díaz" onLeave={onLeave} />
      </main>
    </MemoryRouter>
  );
  expect(screen.getByRole('button', { name: 'Compartir pantalla' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Compartir pantalla' })).toHaveAccessibleDescription('Luis Díaz ya está presentando su pantalla.');
});
it('Compartir pantalla abre las opciones con «audio de la pestaña» marcado y respeta la casilla', async () => {
  const toggleScreen = vi.fn().mockResolvedValue(undefined);
  const call = { canShareScreen: true, toggle: vi.fn(), toggleScreen, refreshDevices: vi.fn() } as unknown as RoomCall;
  render(<MemoryRouter><main><CallControls call={call} state={idleCall} onLeave={vi.fn()} /></main></MemoryRouter>);

  fireEvent.click(screen.getByRole('button', { name: 'Compartir pantalla' }));
  const dialog = screen.getByRole('dialog', { name: 'Compartir pantalla' });
  const box = screen.getByRole('checkbox', { name: 'Compartir también el audio de la pestaña' });
  expect(box).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Elegir qué compartir' }));
  expect(toggleScreen).toHaveBeenLastCalledWith(true);
  expect(dialog).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Compartir pantalla' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Compartir también el audio de la pestaña' }));
  fireEvent.click(screen.getByRole('button', { name: 'Elegir qué compartir' }));
  expect(toggleScreen).toHaveBeenLastCalledWith(false);
});

it('los menús de dispositivos se manejan con teclado, marcan el elegido y devuelven el foco', async () => {
  const selectDevice = vi.fn().mockResolvedValue(undefined);
  const refreshDevices = vi.fn().mockResolvedValue(undefined);
  const call = { canShareScreen: true, toggle: vi.fn(), toggleScreen: vi.fn(), selectDevice, refreshDevices } as unknown as RoomCall;
  const state = {
    ...idleCall,
    audio: true,
    devices: {
      audio: [{ id: 'default', label: 'Predeterminado' }, { id: 'usb', label: 'Diadema USB' }],
      video: [{ id: 'cam', label: 'Cámara HD' }],
      output: [{ id: 'parlantes', label: 'Parlantes' }],
    },
    selected: { audio: 'usb', video: '', output: '' },
  };
  const { container } = render(<MemoryRouter><main><CallControls call={call} state={state} onLeave={vi.fn()} /></main></MemoryRouter>);

  const chooser = screen.getByRole('button', { name: 'Elegir micrófono' });
  fireEvent.click(chooser);
  expect(refreshDevices).toHaveBeenCalled();
  expect(chooser).toHaveAttribute('aria-expanded', 'true');
  const menu = screen.getByRole('menu', { name: 'Elegir micrófono' });
  const usb = screen.getByRole('menuitemradio', { name: 'Diadema USB' });
  expect(usb).toHaveAttribute('aria-checked', 'true');
  expect(usb).toHaveFocus();
  fireEvent.keyDown(menu, { key: 'ArrowDown' });
  expect(screen.getByRole('menuitem', { name: 'Buscar dispositivos de nuevo' })).toHaveFocus();
  fireEvent.keyDown(menu, { key: 'Home' });
  expect(screen.getByRole('menuitemradio', { name: 'Predeterminado' })).toHaveFocus();

  const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(results.violations).toEqual([]);

  fireEvent.keyDown(menu, { key: 'Escape' });
  expect(menu).not.toBeInTheDocument();
  expect(chooser).toHaveFocus();

  // El menú ⋮ reúne la salida de audio, el micrófono y la cámara.
  vi.stubGlobal('HTMLMediaElement', class { setSinkId() {} });
  fireEvent.click(screen.getByRole('button', { name: 'Dispositivos de audio y video' }));
  expect(screen.getByRole('group', { name: 'Salida de audio (donde escuchas)' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Cámara HD' }));
  expect(selectDevice).toHaveBeenCalledWith('video', 'cam');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  vi.unstubAllGlobals();
});
