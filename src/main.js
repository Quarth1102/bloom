import './style.css';
import { load } from './storage.js';

const state = load();

const STAGES = [
  [400, 'City'],
  [150, 'Town'],
  [50, 'Village'],
  [15, 'Hamlet'],
  [0, 'Islet'],
];

function stageName(pieces) {
  return STAGES.find(([min]) => pieces >= min)[1];
}

// Placeholder until the town is drawn: count logs as pieces.
const pieces = state.log.length;
document.getElementById('stage').textContent =
  `${stageName(pieces)} · ${pieces} building${pieces === 1 ? '' : 's'}`;

// Offline support + home-screen install.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js');
  });
}
