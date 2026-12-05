import { createRoot } from 'react-dom/client';
import { PROTOCOL_VERSION } from '@fart-together/shared';
import './styles.css';

function WebApp() {
  return (
    <main>
      <h1>Fart Together</h1>
      <p>Web interface scaffold</p>
      <p>Protocol v{PROTOCOL_VERSION}</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<WebApp />);
