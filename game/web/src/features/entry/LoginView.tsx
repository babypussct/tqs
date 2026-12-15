import { useCallback, useEffect, useRef, useState } from 'react';
import { GameAdapter } from '../../engine/gameAdapter';
import { useGameStore } from '../../store/gameStore';
import { userFacingError } from '../../engine/connectionMessages';
import {
  completeGameGoogleRedirect,
  createGameSessionForCurrentUser,
  gameGoogleLoginMode,
  GameAccessError,
  logoutGame,
  prepareGameAuth,
  signInAndCreateGameSession,
  watchGameUser,
} from '../../gameAuth';
import type { PreGameModalId } from '../pregame/PreGameDialogs';
import {
  canStartGoogleLogin,
  deriveAuthLifecycleState,
  isAuthRetryState,
  type AuthPreparePhase,
} from './authInitState';

export interface LoginViewProps {
  adapter: GameAdapter;
  run: (action: () => void | Promise<void>) => void;
  busy: boolean;
  onOpenModal: (modal: PreGameModalId) => void;
}

export default function LoginView({ adapter, run, busy, onOpenModal }: LoginViewProps) {
  const [gameUser, setGameUser] = useState<import('firebase/auth').User | null>(null);
  const [preparePhase, setPreparePhase] = useState<AuthPreparePhase>('initializing');
  const [localError, setLocalError] = useState<string | null>(null);
  const [accessIssue, setAccessIssue] = useState<'pending' | 'suspended' | null>(null);
  const prepareAttemptRef = useRef(0);
  const mountedRef = useRef(true);

  const connection = useGameStore((s) => s.connection);
  const storeError = useGameStore((s) => s.error);

  const runAuthPrepare = useCallback(async (mode: 'initializing' | 'retrying') => {
    const attempt = ++prepareAttemptRef.current;
    setPreparePhase(mode);
    setLocalError(null);
    try {
      await prepareGameAuth();
    } catch {
      if (!mountedRef.current || attempt !== prepareAttemptRef.current) return;
      setPreparePhase('failed');
      setLocalError('Không khởi tạo được phiên đăng nhập trên thiết bị này. Kiểm tra cài đặt lưu trữ của trình duyệt rồi thử lại.');
      return;
    }
    if (!mountedRef.current || attempt !== prepareAttemptRef.current) return;
    try {
      await completeGameGoogleRedirect();
    } catch (error) {
      if (mountedRef.current && attempt === prepareAttemptRef.current) {
        setLocalError(userFacingError(error, 'auth'));
      }
    }
    if (mountedRef.current && attempt === prepareAttemptRef.current) {
      setPreparePhase('ready');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = watchGameUser((user) => {
      if (mountedRef.current) setGameUser(user);
    });
    void runAuthPrepare('initializing');
    return () => {
      mountedRef.current = false;
      prepareAttemptRef.current += 1;
      unsubscribe();
    };
  }, [runAuthPrepare]);

  const authState = deriveAuthLifecycleState(preparePhase, gameUser !== null);

  const connectToBattlefield = () => {
    setLocalError(null);
    setAccessIssue(null);
    run(async () => {
      try {
        const session = gameUser
          ? await createGameSessionForCurrentUser()
          : await signInAndCreateGameSession();
        if (!session) return; // Redirecting to Google in the current tab.
        await adapter.login(session);
      } catch (error) {
        if (error instanceof GameAccessError) {
          if (error.code === 'GAME_ACCESS_PENDING') {
            setAccessIssue('pending');
            return;
          }
          if (error.code === 'GAME_ACCESS_SUSPENDED') {
            setAccessIssue('suspended');
            return;
          }
          setLocalError(userFacingError(error, 'auth'));
          return;
        }
        throw error;
      }
    });
  };

  const isConnecting = connection.kind === 'connecting' || connection.kind === 'authenticating';

  return (
    <section className="panel sg-panel sg-auth-box" aria-labelledby="login-title">
      <h2 id="login-title" className="sg-auth-title">Cổng Doanh Trại</h2>
      <span className="sg-corner sg-corner-tl" />
      <span className="sg-corner sg-corner-tr" />
      <span className="sg-corner sg-corner-bl" />
      <span className="sg-corner sg-corner-br" />

      {accessIssue ? (
        <div className="sg-access-card" role="status">
          <div className="sg-access-icon">
            {accessIssue === 'pending' ? '📜' : '🛡️'}
          </div>
          <h3 className="sg-access-title">
            {accessIssue === 'pending' ? 'Chiến Thư Đang Chờ Phê Chuẩn' : 'Tạm Dừng Lệnh Bài'}
          </h3>
          <p className="sg-access-desc">
            {accessIssue === 'pending'
              ? 'Chiến trường hiện đang mở thử nghiệm giới hạn. Doanh trại đã ghi nhận tài khoản của chúa công. Vui lòng liên hệ Quân Sư để nhận lệnh bài tham chiến sớm nhất.'
              : 'Quyền vào chiến trường của tài khoản hiện đang tạm dừng. Chúa công vui lòng liên hệ Quân Sư để kiểm tra lại lệnh bài.'}
          </p>
          <div className="sg-form-stack" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="button primary sg-btn-hero"
              onClick={() => onOpenModal('support')}
            >
              Gặp Quân Sư Hỗ Trợ
            </button>
            <button
              type="button"
              className="sg-dialog-btn-ghost"
              onClick={() => {
                setAccessIssue(null);
                run(() => logoutGame());
              }}
            >
              Đổi tài khoản khác
            </button>
          </div>
        </div>
      ) : (
        <>
          {(localError || storeError) && (
            <div className="notice error-notice sg-error-notice" role="alert" style={{ marginBottom: 10 }}>
              <span className="sg-error-copy">{localError || storeError}</span>
            </div>
          )}

          <div className="sg-form-stack">
            {gameUser ? (
              <div className="sg-user-preview-card">
                <span className="sg-user-badge">Chúa công sẵn sàng</span>
                <span className="sg-user-name">{gameUser.displayName || gameUser.email || 'Chúa Công'}</span>
                <span className="sg-user-email">{gameUser.email}</span>
              </div>
            ) : (
              <p className="sg-auth-welcome-note">
                Phiên bản thử nghiệm giới hạn. Đăng nhập để nhận lệnh bài xuất quân vào chiến trường.
              </p>
            )}

            {isAuthRetryState(authState) ? (
              <button
                className="button primary sg-btn-hero"
                disabled={busy || authState === 'retrying'}
                type="button"
                onClick={() => { void runAuthPrepare('retrying'); }}
              >
                {authState === 'retrying' ? 'Đang khởi tạo lại…' : 'Thử lại khởi tạo'}
              </button>
            ) : (
              <button
                className="button primary sg-btn-hero"
                disabled={busy || isConnecting || !canStartGoogleLogin(authState) || (!gameUser && gameGoogleLoginMode === 'open-in-browser')}
                type="button"
                onClick={connectToBattlefield}
              >
                {busy && !isConnecting ? (
                  'Đang đăng nhập…'
                ) : connection.kind === 'authenticating' ? (
                  'Đang kiểm tra lệnh bài…'
                ) : connection.kind === 'connecting' ? (
                  'Đang vào chiến trường…'
                ) : authState === 'authenticated' ? (
                  'Vào Chiến Trường'
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Tiếp tục với Google</span>
                  </>
                )}
              </button>
            )}

            {!gameUser && gameGoogleLoginMode === 'open-in-browser' && (
              <p className="sg-auth-welcome-note" role="status">
                Trên iPhone, đăng nhập Google trong ứng dụng đã thêm vào Màn hình chính có thể mất phiên xác thực.
                Hãy <a href="https://tqsvn.pages.dev/" target="_blank" rel="noopener noreferrer">mở trò chơi bằng Safari</a> để đăng nhập và chơi.
              </p>
            )}

            {gameUser && (
              <button
                className="sg-dialog-btn-ghost"
                disabled={busy || isConnecting}
                type="button"
                onClick={() => run(() => logoutGame())}
              >
                Đổi tài khoản khác
              </button>
            )}

            <button type="button" className="sg-forgot-link" onClick={() => onOpenModal('access')}>
              Cần hỗ trợ lệnh bài truy cập?
            </button>
          </div>
        </>
      )}

      <details className="install-help sg-install-accordion" style={{ marginTop: 14 }}>
        <summary className="sg-install-summary">Chơi mượt hơn từ Màn hình chính</summary>
        <div className="sg-install-content">
          <p>
            <strong>iPhone (Safari):</strong> Bấm nút <em>Chia sẻ</em> (biểu tượng ô vuông mũi tên lên) → Chọn <em>Thêm vào Màn hình chính</em>.
          </p>
          <p>
            <strong>Android (Chrome):</strong> Bấm biểu tượng <em>Ba chấm góc phải</em> → Chọn <em>Cài đặt ứng dụng</em> hoặc <em>Thêm vào Màn hình chính</em>.
          </p>
        </div>
      </details>
    </section>
  );
}
