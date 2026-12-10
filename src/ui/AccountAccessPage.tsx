import { AccountPanel } from './AccountPanel';
import type { AppPage } from './navigation';
import { useProfileStore } from '../auth/profileStore';

interface AccountAccessPageProps {
  mode: 'login' | 'register';
  navigate: (page: AppPage) => void;
}

export function AccountAccessPage({ mode, navigate }: AccountAccessPageProps) {
  const profile = useProfileStore((state) => state.profile);

  if (profile) return <div className="hub-page auth-page"><section className="surface-card auth-welcome"><span className="auth-brand-mark">♞</span><span className="eyebrow">PLxchess3D</span><h1>Você já está conectado</h1><p>Seu perfil e suas partidas estão prontos.</p><button className="primary-button" onClick={() => navigate('profile')}>Abrir perfil</button></section></div>;

  return <div className="hub-page auth-page">
    <section className="auth-story">
      <span className="auth-brand"><span className="auth-brand-mark">♞</span><strong>PLxchess3D</strong></span>
      <span className="eyebrow">SUA ARENA · SEU PRÓXIMO LANCE</span>
      <h1>{mode === 'register' ? 'Crie seu perfil de jogador.' : 'Retome sua jornada.'}</h1>
      <p>Guarde seu apelido, foto, rating e histórico para jogar com amigos em qualquer tela.</p>
      <div className="auth-benefits"><span>♟ <strong>Partidas online</strong><small>Salas e convites para amigos</small></span><span>✦ <strong>Seu estilo</strong><small>Fotos, peças e tabuleiros personalizados</small></span><span>♜ <strong>Privacidade sob seu controle</strong><small>Escolha o que outros jogadores veem</small></span></div>
    </section>
    <section className="auth-form-wrap">
      <div className="auth-page-switch" aria-label="Acesso à conta">
        <button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => navigate('login')}>Entrar</button>
        <button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => navigate('register')}>Criar conta</button>
      </div>
      <AccountPanel initialMode={mode} compact />
      <p className="auth-privacy-copy">A foto é enviada para sua conta para aparecer no seu perfil e, conforme sua escolha, nas partidas. Bio, usuário e senha não são exibidos aos adversários.</p>
    </section>
  </div>;
}
