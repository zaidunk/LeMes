import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './theme/lms.css';

import {createRoot} from 'react-dom/client';
import {Theme} from '@astryxdesign/core/theme';
import {lmsTheme} from './theme/lms.js';
import {App} from './App';

createRoot(document.getElementById('root')!).render(
  <Theme theme={lmsTheme} mode="system">
    <App />
  </Theme>,
);
