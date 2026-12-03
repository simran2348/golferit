import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ReviewScreen } from './screens/ReviewScreen';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <ReviewScreen />
  </StrictMode>
);
