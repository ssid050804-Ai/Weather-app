import { useCallback, useEffect, useRef, useState } from 'react';

type AudioGraph = {
  context: AudioContext;
  source: AudioBufferSourceNode;
  lowpass: BiquadFilterNode;
  highpass: BiquadFilterNode;
  tide: OscillatorNode;
  tideGain: GainNode;
  gain: GainNode;
};

export type AmbientWorld = 'spring' | 'summer' | 'autumn' | 'winter' | 'rain' | 'night';

const WORLD_SOUND: Record<AmbientWorld, { lowpass: number; highpass: number; rate: number; gain: number; swell: number; tide: number }> = {
  spring: { lowpass: 1150, highpass: 85, rate: 1, gain: .29, swell: .07, tide: .075 },
  summer: { lowpass: 950, highpass: 55, rate: .88, gain: .28, swell: .24, tide: .055 },
  autumn: { lowpass: 760, highpass: 65, rate: .86, gain: .27, swell: .10, tide: .07 },
  winter: { lowpass: 430, highpass: 55, rate: .68, gain: .21, swell: .035, tide: .035 },
  rain: { lowpass: 1900, highpass: 150, rate: 1.15, gain: .30, swell: .045, tide: .085 },
  night: { lowpass: 540, highpass: 65, rate: .73, gain: .19, swell: .025, tide: .035 },
};

function easeAudio(param: AudioParam, value: number, now: number, timeConstant: number) {
  const current = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(current, now);
  param.setTargetAtTime(value, now, timeConstant);
}

function shapeSound(graph: AudioGraph, world: AmbientWorld, volume: number, audible: boolean, timeConstant = 1.3) {
  const profile = WORLD_SOUND[world];
  const now = graph.context.currentTime;
  const gain = audible ? volume * profile.gain : 0;
  easeAudio(graph.lowpass.frequency, profile.lowpass, now, timeConstant);
  easeAudio(graph.highpass.frequency, profile.highpass, now, timeConstant);
  easeAudio(graph.source.playbackRate, profile.rate, now, timeConstant);
  easeAudio(graph.tide.frequency, profile.tide, now, timeConstant);
  easeAudio(graph.gain.gain, gain, now, timeConstant);
  easeAudio(graph.tideGain.gain, gain * profile.swell, now, timeConstant);
}

/** Sound starts only from an explicit call to toggle, never from a saved preference. */
export function useAmbientSound() {
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolumeState] = useState(.15);
  const [error, setError] = useState('');
  const audioRef = useRef<AudioGraph | null>(null);
  const wantedRef = useRef(false);
  const volumeRef = useRef(.15);
  const worldRef = useRef<AmbientWorld>('spring');
  const mountedRef = useRef(true);

  const setWorld = useCallback((world: AmbientWorld) => {
    worldRef.current = world;
    const graph = audioRef.current;
    if (graph && graph.context.state !== 'closed') shapeSound(graph, world, volumeRef.current, wantedRef.current);
  }, []);

  const setVolume = useCallback((next: number) => {
    if (!Number.isFinite(next)) return;
    const level = Math.max(0, Math.min(1, next));
    volumeRef.current = level;
    setVolumeState(level);
    const graph = audioRef.current;
    if (graph && graph.context.state !== 'closed') {
      const profile = WORLD_SOUND[worldRef.current];
      const gain = wantedRef.current ? level * profile.gain : 0;
      easeAudio(graph.gain.gain, gain, graph.context.currentTime, .12);
      easeAudio(graph.tideGain.gain, gain * profile.swell, graph.context.currentTime, .12);
    }
  }, []);

  const toggle = useCallback(() => {
    const turnOn = !wantedRef.current;
    wantedRef.current = turnOn;
    setError('');
    if (!turnOn) {
      setEnabled(false);
      const graph = audioRef.current;
      if (graph) {
        easeAudio(graph.gain.gain, 0, graph.context.currentTime, .06);
        easeAudio(graph.tideGain.gain, 0, graph.context.currentTime, .06);
        window.setTimeout(() => {
          if (!wantedRef.current && graph.context.state !== 'closed') void graph.context.suspend().catch(() => {});
        }, 240);
      }
      return;
    }

    try {
      if (!audioRef.current) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) throw new Error('Ambient sound is not available in this browser.');
        const context = new Context();
        const buffer = context.createBuffer(1, context.sampleRate * 6, context.sampleRate);
        const channel = buffer.getChannelData(0);
        let last = 0;
        for (let index = 0; index < channel.length; index++) {
          last = (last + .02 * (Math.random() * 2 - 1)) / 1.02;
          channel[index] = last * 3.5;
        }
        // Blend the seam so the looping ambience never clicks.
        const seam = Math.floor(context.sampleRate * .04);
        for (let index = 0; index < seam; index++) {
          const blend = index / seam;
          channel[channel.length - seam + index] = channel[channel.length - seam + index] * (1 - blend) + channel[index] * blend;
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = seam / context.sampleRate;
        const profile = WORLD_SOUND[worldRef.current];
        source.playbackRate.value = profile.rate;
        const lowpass = context.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = profile.lowpass;
        lowpass.Q.value = .4;
        const highpass = context.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = profile.highpass;
        highpass.Q.value = .4;
        const gain = context.createGain();
        gain.gain.value = 0;
        // A very slow, shallow swell gives the water world a soft tidal rhythm.
        const tide = context.createOscillator();
        tide.type = 'sine';
        tide.frequency.value = profile.tide;
        const tideGain = context.createGain();
        tideGain.gain.value = 0;
        tide.connect(tideGain).connect(gain.gain);
        source.connect(lowpass).connect(highpass).connect(gain).connect(context.destination);
        source.start();
        tide.start();
        audioRef.current = { context, source, lowpass, highpass, tide, tideGain, gain };
      }
      const graph = audioRef.current;
      // Call resume synchronously in the gesture handler to satisfy mobile audio policies.
      void graph.context.resume().then(() => {
        if (!mountedRef.current || !wantedRef.current) return;
        shapeSound(graph, worldRef.current, volumeRef.current, true, .45);
        setEnabled(true);
      }).catch(() => {
        wantedRef.current = false;
        if (mountedRef.current) {
          setEnabled(false);
          setError('Sound could not start. Tap the sound control to try again.');
        }
      });
    } catch (cause) {
      wantedRef.current = false;
      setEnabled(false);
      setError(cause instanceof Error ? cause.message : 'Ambient sound could not start.');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      const graph = audioRef.current;
      if (!graph || graph.context.state === 'closed') return;
      if (document.hidden) void graph.context.suspend().catch(() => {});
      else if (wantedRef.current) void graph.context.resume().catch(() => {
        wantedRef.current = false;
        setEnabled(false);
        setError('Tap the sound control to continue listening.');
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mountedRef.current = false;
      wantedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      const graph = audioRef.current;
      audioRef.current = null;
      if (graph) {
        graph.source.stop();
        graph.tide.stop();
        graph.source.disconnect();
        graph.lowpass.disconnect();
        graph.highpass.disconnect();
        graph.tide.disconnect();
        graph.tideGain.disconnect();
        graph.gain.disconnect();
        void graph.context.close().catch(() => {});
      }
    };
  }, []);

  return { enabled, toggle, volume, setVolume, setWorld, error };
}
