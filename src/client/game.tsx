import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadPhysics } from './game/physics/loadPhysics';

// Start the physics download (the biggest file by far) right away, while
// React, the course and the 3D scene get ready; the engine reuses it.
loadPhysics().catch(() => {
  // The engine retries and shows the error when it mounts.
});

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
