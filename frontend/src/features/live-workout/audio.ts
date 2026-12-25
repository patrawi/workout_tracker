type AudioContextConstructor = new () => AudioContext;

let audioContext: AudioContext | null = null;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const maybeWebkit = window as Window & {
    webkitAudioContext?: AudioContextConstructor;
  };
  if (typeof window.AudioContext === "function") {
    return window.AudioContext;
  }
  if (typeof maybeWebkit.webkitAudioContext === "function") {
    return maybeWebkit.webkitAudioContext;
  }
  return null;
}

function getAudioContext(): AudioContext | null {
  if (audioContext) return audioContext;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    audioContext = new Ctor();
  } catch {
    return null;
  }
  return audioContext;
}

export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Audio never throws into the UI.
  }
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  durationSec: number,
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.15, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.onended = () => {
    try {
      oscillator.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect failures.
    }
  };
  oscillator.start(startAt);
  oscillator.stop(startAt + durationSec + 0.01);
}

export function playRestCompleteChime(soundEnabled: boolean): void {
  try {
    if (typeof navigator !== "undefined") {
      navigator.vibrate?.([150, 80, 150]);
    }
  } catch {
    // Vibration is best-effort (unsupported on iOS Safari).
  }

  if (!soundEnabled) return;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const schedule = () => {
      const start = ctx.currentTime + 0.01;
      playTone(ctx, 660, start, 0.12);
      playTone(ctx, 880, start + 0.12, 0.18);
    };
    if (ctx.state === "running") {
      schedule();
    } else {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === "running") {
            schedule();
          }
        })
        .catch(() => {});
    }
  } catch {
    // Blocked or suspended Web Audio never throws into the UI.
  }
}
