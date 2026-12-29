import './style.css';
import { SoundEngine } from './audio.js';
import { NewYearScene } from './scene.js';

const body = document.body;
const sceneCanvas = document.getElementById('scene-canvas');
const fallbackCanvas = document.getElementById('fallback-canvas');

const btnAudio = document.getElementById('btn-audio');
const audioLabel = document.getElementById('audio-label');
const btnOpen = document.getElementById('btn-open');
const btnToggleCard = document.getElementById('btn-toggle-card');
const btnSalvo = document.getElementById('btn-salvo');
const btnReplay = document.getElementById('btn-replay');

const sound = new SoundEngine();
let appState = 'envelope'; // 'envelope' | 'opening' | 'revealed'
let pureSky = false;
let isPointerDown = false;
let lastLaunchTime = 0;

const scene = new NewYearScene(sceneCanvas, fallbackCanvas, {
  onLaunch(pan) {
    sound.playLaunch(pan);
  },
  onBurst(type, pan) {
    sound.playBurst(type, pan);
  },
  onRevealed() {
    appState = 'revealed';
    body.dataset.state = 'revealed';
  },
});

function updateAudioUi() {
  const muted = sound.isMuted();
  btnAudio.classList.toggle('is-muted', muted);
  btnAudio.setAttribute('aria-pressed', String(muted));
  audioLabel.textContent = muted ? '静音' : '声音开';
}

function handleOpenEnvelope() {
  if (appState !== 'envelope') return;
  appState = 'opening';
  body.dataset.state = 'opening';
  pureSky = false;
  body.classList.remove('pure-sky');
  btnToggleCard.textContent = '纯享烟花';

  sound.unlock().then(() => {
    if (!sound.isMuted()) {
      sound.playUnwrap();
      sound.startBgm();
    }
  });

  scene.openEnvelope();
}

function handleTogglePureSky() {
  if (appState !== 'revealed') return;
  pureSky = !pureSky;
  body.classList.toggle('pure-sky', pureSky);
  btnToggleCard.textContent = pureSky ? '显示祝福' : '纯享烟花';
  scene.setPureSkyMode(pureSky);
}

function handleSalvo() {
  sound.unlock();
  if (appState === 'envelope') {
    handleOpenEnvelope();
    return;
  }
  scene.triggerSalvo(6);
}

function handleReplay() {
  appState = 'envelope';
  pureSky = false;
  body.dataset.state = 'envelope';
  body.classList.remove('pure-sky');
  btnToggleCard.textContent = '纯享烟花';
  scene.replayEnvelope();
}

btnOpen.addEventListener('click', (e) => {
  e.stopPropagation();
  handleOpenEnvelope();
});

btnAudio.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  const nextMuted = !sound.isMuted();
  sound.setMuted(nextMuted);
  if (!nextMuted && appState !== 'envelope') {
    sound.startBgm();
  }
  updateAudioUi();
});

btnToggleCard.addEventListener('click', (e) => {
  e.stopPropagation();
  handleTogglePureSky();
});

btnSalvo.addEventListener('click', (e) => {
  e.stopPropagation();
  handleSalvo();
});

btnReplay.addEventListener('click', (e) => {
  e.stopPropagation();
  handleReplay();
});

function isInteractiveUi(target) {
  return Boolean(target && target.closest('button, .blessing-editorial, #action-dock, #top-bar'));
}

function launchFromPointer(clientX, clientY) {
  const now = performance.now();
  if (now - lastLaunchTime < 155) return;
  lastLaunchTime = now;
  sound.unlock();
  scene.launchFireworkAtScreen(clientX, clientY);
}

window.addEventListener('pointerdown', (e) => {
  if (isInteractiveUi(e.target)) return;

  if (appState === 'envelope') {
    if (scene.hitTestEnvelope(e.clientX, e.clientY)) {
      handleOpenEnvelope();
    }
    return;
  }

  isPointerDown = true;
  launchFromPointer(e.clientX, e.clientY);
});

window.addEventListener('pointermove', (e) => {
  if (!isPointerDown || appState !== 'revealed') return;
  if (isInteractiveUi(e.target)) return;
  launchFromPointer(e.clientX, e.clientY);
});

window.addEventListener('pointerup', () => {
  isPointerDown = false;
});

window.addEventListener('pointercancel', () => {
  isPointerDown = false;
});

window.addEventListener('beforeunload', () => {
  sound.stopBgm();
  scene.dispose();
});

updateAudioUi();
