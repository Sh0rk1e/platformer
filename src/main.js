import { Game } from './core/game.js';

const hud = {
  levelName: document.getElementById('current-lvl-name'),
  timer: document.getElementById('timer'),
  deaths: document.getElementById('death-count'),
  health: document.getElementById('health-count'),
  shards: document.getElementById('shard-count'),
  dash: document.getElementById('dash-count'),
  menu: document.getElementById('menu'),
  levelList: document.getElementById('lvl-list'),
  pauseBtn: document.getElementById('pause-btn'),
  resumeBtn: document.getElementById('resume-btn'),
  restartBtn: document.getElementById('restart-btn'),
  menuBtn: document.getElementById('menu-btn'),
  resetSaveBtn: document.getElementById('reset-save-btn'),
  musicVol: document.getElementById('music-vol'),
  sfxVol: document.getElementById('sfx-vol'),
  muteToggle: document.getElementById('mute-toggle'),
  reduceShake: document.getElementById('reduce-shake'),
  highContrast: document.getElementById('high-contrast'),
  overlay: document.getElementById('overlay'),
  overlayText: document.getElementById('overlay-text'),
  overlayActions: document.getElementById('overlay-actions'),
  nextBtn: document.getElementById('next-btn'),
  overlayMenuBtn: document.getElementById('overlay-menu-btn'),
  toast: document.getElementById('toast'),
  cinematic: document.getElementById('cinematic'),
  cinematicArt: document.getElementById('cinematic-art'),
  cinematicKicker: document.getElementById('cinematic-kicker'),
  cinematicTitle: document.getElementById('cinematic-title'),
  cinematicText: document.getElementById('cinematic-text'),
  cinematicNext: document.getElementById('cinematic-next'),
  cinematicSkip: document.getElementById('cinematic-skip'),
  cinematicProgress: document.getElementById('cinematic-progress')
};

const game = new Game({
  canvas: document.getElementById('gameCanvas'),
  hud
});

game.start();

document.addEventListener('click', () => game.audio.resume(), { once: true });
document.addEventListener('keydown', () => game.audio.resume(), { once: true });
