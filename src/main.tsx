import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { startZaehlen } from './data/kurse';

startZaehlen(); // EF: Start zählen, bevor die Startseite die Kurs-Karte prüft (LFSM: keine Wirkung)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
