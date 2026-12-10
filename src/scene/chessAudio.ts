export type ChessSoundKind = 'move' | 'capture' | 'check';
export type ChessSoundTheme = 'classic' | 'soft' | 'off';

let audioContext: AudioContext | null = null;

function getAudioContext(theme: ChessSoundTheme): AudioContext | null {
  if (theme === 'off' || typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return null;
  try {
    audioContext ??= new window.AudioContext();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => undefined);
    return audioContext;
  } catch {
    return null;
  }
}

export function unlockChessAudio(theme: ChessSoundTheme): void {
  void getAudioContext(theme);
}

export function playChessSound(kind: ChessSoundKind, theme: ChessSoundTheme): void {
  const context = getAudioContext(theme);
  if (!context) return;

  try {
    const notes = kind === 'capture' ? [196, 392] : kind === 'check' ? [523.25, 784] : [330, 494];
    const now = context.currentTime;
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + index * (kind === 'move' ? 0.018 : 0.045);
      const duration = theme === 'soft' ? 0.085 : 0.12;
      oscillator.type = theme === 'soft' ? 'sine' : kind === 'capture' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * (kind === 'capture' ? 0.72 : 0.92)), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(theme === 'soft' ? 0.035 : 0.055, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    });
  } catch {
    // Audio is optional; blocked audio must never interfere with a legal move.
  }
}
