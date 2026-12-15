/** Local browser fixture: load the real App/LoginScreen while bypassing the
 * unrelated FreeKill asset boot. Firebase popup is exercised without signing
 * into any real account. This entry is not included in the production build. */
import { createRoot } from 'react-dom/client';
import { GameAdapter } from './engine/gameAdapter';
import { useGameStore } from './store/gameStore';
import './styles.css';

GameAdapter.prototype.boot = async () => {
  useGameStore.getState().update({ phase: 'login', error: null });
};

const failPersistenceOnce = new URLSearchParams(location.search).get('fail-persistence-once') === '1';

void (async () => {
  if (failPersistenceOnce) {
    const { gameAuth } = await import('./gameAuth');
    const authImpl = gameAuth as unknown as {
      setPersistence: (persistence: unknown) => Promise<void>;
    };
    const originalSetPersistence = authImpl.setPersistence.bind(authImpl);
    let failed = false;
    authImpl.setPersistence = (persistence: unknown) => {
      if (!failed) {
        failed = true;
        return Promise.reject(new DOMException('Simulated persistence failure', 'SecurityError'));
      }
      return originalSetPersistence(persistence);
    };
  }
  const { default: App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
})();
