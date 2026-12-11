import { useEffect, useMemo, useState } from 'react';
import type { Participant } from '../services/roomEvents';

const VOICE_THRESHOLD = 4; // Nivel RMS mínimo (escala 0–128) para ignorar ruido de fondo
const HOLD_MS = 450;       // Mantiene el borde verde un instante entre palabras
const POLL_MS = 120;

export function useSpeakingUsers(streams: Map<string, MediaStream>, people: Participant[]): Set<string> {
  const [rawSpeaking, setRawSpeaking] = useState<Set<string>>(() => new Set());

  const activeKey = people
    .filter(p => p.audioEnabled)
    .map(p => p.uid)
    .sort()
    .join(',');

  useEffect(() => {
    if (!activeKey || typeof AudioContext === 'undefined') return;

    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }

    const activeUids = activeKey.split(',');
    const analysers = new Map<string, { analyser: AnalyserNode; data: Uint8Array<ArrayBuffer>; lastSpoke: number }>();

    for (const uid of activeUids) {
      const stream = streams.get(uid);
      const audioTracks = stream?.getAudioTracks().filter(t => t.readyState === 'live') ?? [];
      if (audioTracks.length === 0) continue;
      try {
        const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.4;
        source.connect(analyser); // No se conecta a ctx.destination para evitar eco
        analysers.set(uid, {
          analyser,
          data: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
          lastSpoke: 0,
        });
      } catch {
        // Si el navegador no permite analizar esa pista, se omite sin romper la sala
      }
    }

    if (analysers.size === 0) {
      void ctx.close().catch(() => {});
      return;
    }

    const resume = () => {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    };
    resume();
    document.addEventListener('pointerdown', resume);
    document.addEventListener('keydown', resume);

    const timer = window.setInterval(() => {
      const now = Date.now();
      const next = new Set<string>();
      for (const [uid, entry] of analysers) {
        entry.analyser.getByteTimeDomainData(entry.data);
        let sum = 0;
        for (let i = 0; i < entry.data.length; i++) {
          const delta = entry.data[i] - 128;
          sum += delta * delta;
        }
        const rms = Math.sqrt(sum / entry.data.length);
        if (rms >= VOICE_THRESHOLD) entry.lastSpoke = now;
        if (now - entry.lastSpoke < HOLD_MS) next.add(uid);
      }
      setRawSpeaking(prev =>
        prev.size === next.size && [...prev].every(id => next.has(id)) ? prev : next
      );
    }, POLL_MS);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('pointerdown', resume);
      document.removeEventListener('keydown', resume);
      void ctx.close().catch(() => {});
    };
  }, [streams, activeKey]);

  // Filtra contra quienes realmente tienen el micrófono activo ahora
  return useMemo(() => {
    if (!activeKey) return new Set();
    const active = new Set(activeKey.split(','));
    return new Set([...rawSpeaking].filter(id => active.has(id)));
  }, [rawSpeaking, activeKey]);
}