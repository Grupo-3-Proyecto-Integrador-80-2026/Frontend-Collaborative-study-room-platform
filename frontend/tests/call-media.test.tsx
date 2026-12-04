import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CallMedia } from '../src/components/CallMedia';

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
