import { useEffect, useRef, useState } from 'react';
import type { ChessExperienceLevel } from './experience';
import { ExperienceLevelChooser } from './ExperienceLevelChooser';
import { useProfileStore } from './profileStore';
import { multiplayerTransport } from '../net/WebSocketTransport';
import { useMultiplayerStore } from '../net/multiplayerStore';

export function FirstLoginExperienceModal() {
  const profile = useProfileStore((state) => state.profile);
  const status = useMultiplayerStore((state) => state.status);
  const error = useMultiplayerStore((state) => state.error);
  const [experienceLevel, setExperienceLevel] = useState<ChessExperienceLevel | ''>('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const requestTimeout = useRef<number | null>(null);

  const gamesPlayed = profile
    ? profile.history.length + profile.stats.wins + profile.stats.losses + profile.stats.draws
    : 0;
  const needsAssessment = Boolean(profile && !profile.experienceLevel && gamesPlayed === 0);

  useEffect(() => {
    if (!profile?.experienceLevel && !error) return;
    if (requestTimeout.current !== null) window.clearTimeout(requestTimeout.current);
    requestTimeout.current = null;
    setBusy(false);
  }, [profile?.experienceLevel, error]);

  useEffect(() => () => {
    if (requestTimeout.current !== null) window.clearTimeout(requestTimeout.current);
  }, []);

  if (!profile || !needsAssessment) return null;

  const canSubmit = status === 'connected' || status === 'playing' || status === 'waiting';
  const saveAssessment = () => {
    if (!experienceLevel || !canSubmit || busy) return;
    setBusy(true);
    setLocalError('');
    useMultiplayerStore.getState().update({ error: null, message: '' });
    multiplayerTransport.send({ type: 'experience-assessment', experienceLevel });
    requestTimeout.current = window.setTimeout(() => {
      requestTimeout.current = null;
      setBusy(false);
      setLocalError('O servidor está demorando para responder. Tente salvar novamente.');
    }, 15_000);
  };

  return <div className="experience-modal-backdrop">
    <section className="experience-modal surface-card" role="dialog" aria-modal="true" aria-labelledby="experience-modal-title">
      <span className="eyebrow">PRIMEIRO ACESSO</span>
      <h2 id="experience-modal-title">Vamos ajustar seu rating inicial</h2>
      <p>Escolha a opção que mais combina com seu momento. Você só precisa responder uma vez.</p>
      <ExperienceLevelChooser value={experienceLevel} onChange={setExperienceLevel} disabled={busy} />
      {error && <small className="network-error" role="alert">{error}</small>}
      {localError && <small className="network-error" role="alert">{localError}</small>}
      {!canSubmit && <small className="experience-connection-note">Conectando à conta para salvar sua escolha…</small>}
      <button className="primary-button experience-submit" type="button" disabled={!experienceLevel || !canSubmit || busy} onClick={saveAssessment}>
        {busy ? 'Salvando…' : 'Salvar nível e começar'}
      </button>
    </section>
  </div>;
}
