import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CallMedia } from '../src/components/CallMedia';

const stream = {} as MediaStream;

afterEach(() => vi.restoreAllMocks());

it('avisa y reintenta el audio remoto con el primer gesto de la página', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  render(<CallMedia stream={stream} local={false} camera={false} name="Luis QA" />);

  await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' });
  fireEvent.pointerDown(document.body);

  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('también reintenta al pulsar el propio aviso', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  render(<CallMedia stream={stream} local={false} camera={false} name="Luis QA" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' }));

  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('oculta el aviso si el navegador arranca el medio por su cuenta', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  render(<CallMedia stream={stream} local={false} camera={false} name="Luis QA" />);

  await screen.findByRole('button', { name: 'Pulsa para escuchar a Luis QA' });
  fireEvent.playing(screen.getByLabelText('Video de Luis QA'));

  await waitFor(() => expect(screen.queryByRole('button', { name: /pulsa para escuchar/i })).not.toBeInTheDocument());
});

it('no muestra el aviso si la reproducción arranca a la primera', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  render(<CallMedia stream={stream} local={false} camera={false} name="Ana QA" />);

  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
