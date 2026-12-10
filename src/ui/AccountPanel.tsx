import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import { optimizeAvatar } from '../auth/avatar';
import { PRESET_AVATARS, presetAvatar } from '../auth/types';
import type { CreateAccountPayload } from '../auth/types';
import { useProfileStore } from '../auth/profileStore';
import { multiplayerTransport } from '../net/WebSocketTransport';
import { useMultiplayerStore } from '../net/multiplayerStore';
import { requestMultiplayerAction } from '../net/commandBus';
import { PlayerAvatar } from './PlayerAvatar';
import { ExperienceLevelChooser } from '../auth/ExperienceLevelChooser';
import { isChessExperienceLevel, type ChessExperienceLevel } from '../auth/experience';

type FormMode = 'login' | 'register';
type RegisterStep = 1 | 2;
interface AccountPanelProps { initialMode?: FormMode; compact?: boolean }

export function AccountPanel({ initialMode = 'register', compact = false }: AccountPanelProps) {
  const profile = useProfileStore((state) => state.profile);
  const setProfile = useProfileStore((state) => state.setProfile);
  const clearProfile = useProfileStore((state) => state.clearProfile);
  const status = useMultiplayerStore((state) => state.status);
  const profileError = useMultiplayerStore((state) => state.error);
  const [formMode, setFormMode] = useState<FormMode>(initialMode);
  const [registerStep, setRegisterStep] = useState<RegisterStep>(1);
  const [editing, setEditing] = useState(false);
  const [avatar, setAvatar] = useState(presetAvatar('knight'));
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [sharePublicProfile, setSharePublicProfile] = useState(false);
  const [experienceLevel, setExperienceLevel] = useState<ChessExperienceLevel | ''>('');
  const authTimeout = useRef<number | null>(null);

  useEffect(() => {
    setFormMode(initialMode);
    setRegisterStep(1);
  }, [initialMode]);

  useEffect(() => {
    if (!profile && !profileError) return;
    if (authTimeout.current !== null) window.clearTimeout(authTimeout.current);
    authTimeout.current = null;
    setBusy(false);
  }, [profile, profileError]);

  useEffect(() => () => {
    if (authTimeout.current !== null) window.clearTimeout(authTimeout.current);
  }, []);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    try { setAvatar(await optimizeAvatar(file)); setUploadError(''); }
    catch (error) { setUploadError(error instanceof Error ? error.message : 'Não foi possível carregar essa imagem.'); }
  };

  const submitAuth = (event: FormEvent) => {
    event.preventDefault();
    if (formMode === 'register' && registerStep === 1) {
      if (password !== confirmPassword) { setNotice('As senhas não coincidem.'); return; }
      setRegisterStep(2);
      setNotice('');
      return;
    }
    if (formMode === 'register' && registerStep === 2 && !isChessExperienceLevel(experienceLevel)) {
      setNotice('Escolha seu nível de experiência para definir o rating inicial.');
      return;
    }
    if (status !== 'connected') { setNotice('Conecte-se ao servidor para entrar ou criar sua conta.'); return; }
    setBusy(true); setNotice(''); setUploadError('');
    useMultiplayerStore.getState().update({ error: null, message: '' });
    if (formMode === 'login') multiplayerTransport.login(username, password);
    else {
      if (!isChessExperienceLevel(experienceLevel)) return;
      const account: CreateAccountPayload = { username: username.trim(), password, displayName: displayName.trim(), bio: bio.trim(), avatar, sharePublicProfile, experienceLevel };
      multiplayerTransport.register(account);
    }
    if (authTimeout.current !== null) window.clearTimeout(authTimeout.current);
    authTimeout.current = window.setTimeout(() => {
      authTimeout.current = null;
      setBusy(false);
      setNotice('O servidor está demorando para responder. Verifique a conexão e tente novamente.');
    }, 15_000);
  };

  const saveProfile = (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    const next = { ...profile, displayName: displayName.trim(), bio: bio.trim(), avatar, sharePublicProfile };
    setProfile(next);
    if (status === 'connected') multiplayerTransport.updateProfile({ displayName: next.displayName, bio: next.bio, avatar: next.avatar, sharePublicProfile: next.sharePublicProfile });
    setEditing(false); setNotice(status === 'connected' ? 'Alterações salvas e enviadas para sincronização.' : 'Alterações salvas neste dispositivo. Conecte-se para sincronizar sua conta.');
  };

  const signOut = () => {
    if (useMultiplayerStore.getState().roomCode) requestMultiplayerAction({ type: 'leave-room' });
    multiplayerTransport.logout();
    clearProfile(); setEditing(false); setNotice('Sessão encerrada neste dispositivo.');
  };

  if (profile && !editing) return <section className="account-card" aria-label="Perfil do jogador">
    <div className="account-summary"><PlayerAvatar profile={profile} size="large" /><div className="account-identity"><span className="eyebrow">PERFIL DO JOGADOR</span><strong>{profile.displayName}</strong><small>{profile.sharePublicProfile ? 'Apelido e avatar visíveis em partidas' : 'Perfil privado para adversários'}</small></div><button className="icon-button profile-edit" aria-label="Editar perfil" onClick={() => { setDisplayName(profile.displayName); setBio(profile.bio); setAvatar(profile.avatar); setSharePublicProfile(profile.sharePublicProfile === true); setEditing(true); }}>✎</button></div>
    {profile.bio && <p className="profile-bio">{profile.bio}</p>}
    <div className="profile-stats"><span><strong>{profile.stats.rating}</strong><small>ELO</small></span><span><strong>{profile.stats.wins}</strong><small>VITÓRIAS</small></span><span><strong>{profile.stats.losses}</strong><small>DERROTAS</small></span><span><strong>{profile.stats.draws}</strong><small>EMPATES</small></span></div>
    <details className="match-history"><summary>Histórico de partidas <span>{profile.history.length}</span></summary>
      {profile.history.length ? <ol>{profile.history.slice(0, 8).map((entry) => <li key={entry.id}><span data-result={entry.result}>{entry.result === 'win' ? 'V' : entry.result === 'loss' ? 'D' : 'E'}</span><div><strong>{entry.opponent}</strong><small>{new Date(entry.date).toLocaleDateString()}</small></div><small>{entry.ratingBefore} → {entry.ratingAfter}</small></li>)}</ol> : <p>Ainda sem partidas registradas.</p>}
    </details>
    {profileError && <small className="network-error" role="alert">{profileError}</small>}
    <button className="subtle-button account-signout" onClick={signOut}>Sair da conta</button>
    {notice && <small className="account-notice">{notice}</small>}
  </section>;

  return <section className="account-card" aria-label={profile ? 'Editar perfil' : 'Conta de jogador'}>
    <div className="account-form-heading"><span className="eyebrow">{profile ? 'EDITAR PERFIL' : 'CONTA DE JOGADOR'}</span><strong>{profile ? 'Sua identidade na arena' : formMode === 'register' ? 'Entre para jogar online' : 'Boas-vindas de volta'}</strong></div>
    {!profile && !compact && <div className="auth-tabs"><button type="button" className={formMode === 'register' ? 'tab-active' : ''} onClick={() => { setFormMode('register'); setRegisterStep(1); }}>Criar conta</button><button type="button" className={formMode === 'login' ? 'tab-active' : ''} onClick={() => setFormMode('login')}>Entrar</button></div>}
    {!profile && formMode === 'register' && <ol className="auth-progress" aria-label="Etapas da criação de conta"><li className={registerStep === 1 ? 'active' : 'complete'}><span>1</span>Conta</li><li className={registerStep === 2 ? 'active' : ''}><span>2</span>Nível e perfil</li></ol>}
    <form className="account-form" onSubmit={profile ? saveProfile : submitAuth}>
      {!profile && (formMode === 'login' || registerStep === 1) && <label>Nome de usuário<input autoComplete="username" minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" required value={username} onChange={(event) => setUsername(event.target.value)} placeholder="3–20 letras, números ou _" /></label>}
      {!profile && (formMode === 'login' || registerStep === 1) && <label>Senha<input type="password" autoComplete={formMode === 'register' ? 'new-password' : 'current-password'} minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Mínimo de 8 caracteres" /></label>}
      {!profile && formMode === 'register' && registerStep === 1 && <label>Confirme sua senha<input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Digite a senha novamente" /></label>}
      {(formMode === 'register' && registerStep === 2 || Boolean(profile)) && <>
        {!profile && <ExperienceLevelChooser value={experienceLevel} onChange={setExperienceLevel} />}
        <label>Apelido exibido<input maxLength={28} minLength={2} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Como os rivais verão você" /></label>
        <label>Bio curta<textarea maxLength={160} rows={2} value={bio} onChange={(event) => setBio(event.target.value)} placeholder="Uma frase sobre seu estilo de jogo" /></label>
        <div className="avatar-picker"><span>Foto e insígnia</span><div className="avatar-editor-preview"><PlayerAvatar avatar={avatar} size="hero" /><div><strong>{avatar.startsWith('data:image/') ? 'Sua foto de perfil' : PRESET_AVATARS.find((item) => avatar === presetAvatar(item.id))?.label ?? 'Cavaleiro'}</strong><small>A imagem é recortada em quadrado, otimizada e salva para carregar rápido.</small></div></div><div className="avatar-options">{PRESET_AVATARS.map((preset) => <button type="button" key={preset.id} aria-label={preset.label} aria-pressed={avatar === presetAvatar(preset.id)} className={avatar === presetAvatar(preset.id) ? 'avatar-selected' : ''} style={{ '--avatar-hue': preset.hue } as CSSProperties} onClick={() => setAvatar(presetAvatar(preset.id))}>{preset.glyph}</button>)}
        </div><div className="avatar-upload-actions"><label className="upload-avatar">{avatar.startsWith('data:image/') ? 'Trocar foto' : 'Enviar foto'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseFile} /></label>{avatar.startsWith('data:image/') && <button type="button" className="text-button" onClick={() => setAvatar(presetAvatar('knight'))}>Remover foto</button>}</div></div>
        <label className="privacy-option"><input type="checkbox" checked={sharePublicProfile} onChange={(event) => setSharePublicProfile(event.target.checked)} /><span><strong>Mostrar apelido e avatar aos adversários</strong><small>Desativado por padrão. Usuário, bio, rating e histórico continuam privados.</small></span></label>
        {uploadError && <small className="network-error">{uploadError}</small>}
      </>}
      {profileError && <small className="network-error" role="alert">{profileError}</small>}
      {notice && <small className="account-notice">{notice}</small>}
      <div className="account-actions">{!profile && formMode === 'register' && registerStep === 2 && <button type="button" className="subtle-button" onClick={() => { setRegisterStep(1); setNotice(''); }}>Voltar</button>}{!profile && formMode === 'register' && registerStep === 1 ? <button type="submit" className="primary-button" disabled={busy}>Continuar para o perfil →</button> : <button className="primary-button" disabled={busy || status !== 'connected'}>{profile ? 'Salvar perfil' : formMode === 'register' ? 'Criar conta' : 'Entrar'}</button>}{profile && <button type="button" className="subtle-button" onClick={() => setEditing(false)}>Cancelar</button>}</div>
      {!profile && <small className="account-hint">{status === 'connected' ? 'Seu perfil e resultados online serão sincronizados; dados das aulas ficam neste navegador.' : 'Conectando ao servidor multiplayer…'}</small>}
    </form>
  </section>;
}
