import './style.css'

// -- Configuration & State --
let PIN_CODE = localStorage.getItem('app_pin') || "1234";
let SENSITIVITY_THRESHOLD = parseFloat(localStorage.getItem('app_sensitivity') || "2.5");
const COUNTDOWN_SECONDS = 5;

let state: 'IDLE' | 'COUNTDOWN' | 'ARMED' | 'ALARM' | 'SETTINGS' = 'IDLE';
let lastX: number | null = null;
let lastY: number | null = null;
let lastZ: number | null = null;
let enteredPin = "";

// Audio Context
let audioCtx: AudioContext | null = null;
let oscillator: OscillatorNode | null = null;
let gainNode: GainNode | null = null;
let sirenInterval: number | null = null;
let flashInterval: number | null = null;

// -- Elements --
const views = {
  setup: document.getElementById('view-setup')!,
  countdown: document.getElementById('view-countdown')!,
  armed: document.getElementById('view-armed')!,
  alarm: document.getElementById('view-alarm')!,
  settings: document.getElementById('view-settings')!
};

const elements = {
  activateBtn: document.getElementById('btn-activate')!,
  countdownDisplay: document.getElementById('countdown-number')!,
  unlockBtn: document.getElementById('btn-deactivate-armed')!,
  pinDisplay: document.querySelector('.pin-display')!,
  keypad: document.querySelector('.grid-keys')!,
  settingsBtn: document.getElementById('btn-settings')!,
  settingsBackBtn: document.getElementById('btn-settings-back')!,
  saveSettingsBtn: document.getElementById('btn-save-settings')!,
  inputSensitivity: document.getElementById('input-sensitivity') as HTMLInputElement,
  inputPin: document.getElementById('input-pin') as HTMLInputElement
};

// -- Initialization --
function init() {
  // Detect language
  const userLang = navigator.language || (navigator as any).userLanguage;
  if (userLang.startsWith('ar')) {
    document.documentElement.setAttribute('lang', 'ar');
  }

  elements.activateBtn.addEventListener('click', handleActivateClick);

  elements.keypad.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('key')) {
      const val = target.dataset.num;
      if (val) handlePinInput(val);
    }
  });

  elements.unlockBtn.addEventListener('click', () => {
    triggerAlarm("Manual Unlock Request");
  });

  // Settings Events
  elements.settingsBtn.addEventListener('click', () => switchView('settings'));
  elements.settingsBackBtn.addEventListener('click', () => switchView('setup'));
  elements.saveSettingsBtn.addEventListener('click', saveSettings);

  // Load current settings into inputs
  elements.inputSensitivity.value = (11 - (SENSITIVITY_THRESHOLD / 0.5)).toString();
}

function saveSettings() {
  const newPin = elements.inputPin.value.trim();
  if (newPin.length === 4) {
    PIN_CODE = newPin;
    localStorage.setItem('app_pin', newPin);
  }

  const sliderVal = parseInt(elements.inputSensitivity.value);
  // Map slider 1-10 to threshold 5.0 - 0.5
  SENSITIVITY_THRESHOLD = 5.5 - (sliderVal * 0.5);
  localStorage.setItem('app_sensitivity', SENSITIVITY_THRESHOLD.toString());

  alert(document.documentElement.getAttribute('lang') === 'ar' ? 'تم حفظ الإعدادات' : 'Settings Saved');
  switchView('setup');
}

// -- State Actions --

async function handleActivateClick() {
  if (typeof (DeviceMotionEvent as any).requestPermission === 'function') {
    try {
      const response = await (DeviceMotionEvent as any).requestPermission();
      if (response !== 'granted') {
        alert('Permission Denied / تم رفض الإذن');
        return;
      }
    } catch (e) {
      console.error(e);
    }
  }

  startCountdown();
}

function startCountdown() {
  switchView('countdown');
  state = 'COUNTDOWN';
  let remaining = COUNTDOWN_SECONDS;
  elements.countdownDisplay.textContent = remaining.toString();

  const timer = setInterval(() => {
    remaining--;
    elements.countdownDisplay.textContent = remaining.toString();
    if (remaining <= 0) {
      clearInterval(timer);
      armSystem();
    }
  }, 1000);
}

function armSystem() {
  switchView('armed');
  state = 'ARMED';
  lastX = null; lastY = null; lastZ = null;
  window.addEventListener('devicemotion', handleMotion);
}

function handleMotion(event: DeviceMotionEvent) {
  if (state !== 'ARMED') return;
  const acc = event.accelerationIncludingGravity;
  if (!acc || acc.x === null || acc.y === null || acc.z === null) return;

  if (lastX !== null && lastY !== null && lastZ !== null) {
    const deltaX = Math.abs(acc.x - lastX);
    const deltaY = Math.abs(acc.y - lastY);
    const deltaZ = Math.abs(acc.z - lastZ);

    if (deltaX > SENSITIVITY_THRESHOLD || deltaY > SENSITIVITY_THRESHOLD || deltaZ > SENSITIVITY_THRESHOLD) {
      triggerAlarm("Motion Detected");
    }
  }

  lastX = acc.x; lastY = acc.y; lastZ = acc.z;
}

function triggerAlarm(reason: string) {
  if (state === 'ALARM') return;
  state = 'ALARM';
  window.removeEventListener('devicemotion', handleMotion);
  switchView('alarm');

  startSiren();
  startFlash();
  resetPin();

  if (navigator.vibrate) {
    navigator.vibrate([1000, 500, 1000, 500, 1000]);
  }
}

function stopAlarm() {
  state = 'IDLE';
  stopSiren();
  stopFlash();
  navigator.vibrate?.(0);
  switchView('setup');
}

// -- Siren (Web Audio API) --
function startSiren() {
  if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();

  oscillator = audioCtx.createOscillator();
  gainNode = audioCtx.createGain();

  oscillator.type = 'triangle';
  oscillator.frequency.value = 400;
  oscillator.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  oscillator.start();

  let pitch = 400;
  let direction = 1;
  sirenInterval = setInterval(() => {
    if (!oscillator) return;
    pitch += (direction * 40);
    if (pitch > 1000) direction = -1;
    if (pitch < 400) direction = 1;
    oscillator.frequency.setValueAtTime(pitch, audioCtx!.currentTime);
  }, 30) as unknown as number;
}

function stopSiren() {
  if (oscillator) { oscillator.stop(); oscillator.disconnect(); oscillator = null; }
  if (sirenInterval) { clearInterval(sirenInterval); sirenInterval = null; }
}

function startFlash() {
  let isWhite = false;
  flashInterval = setInterval(() => {
    isWhite = !isWhite;
    views.alarm.classList.toggle('flashing-white', isWhite);
  }, 80) as unknown as number;
}

function stopFlash() {
  if (flashInterval) clearInterval(flashInterval);
  views.alarm.classList.remove('flashing-white');
}

function handlePinInput(val: string) {
  if (val === 'C') { resetPin(); return; }
  if (val === 'OK') return;

  if (enteredPin.length < 4) {
    enteredPin += val;
    updatePinDisplay();
    if (enteredPin.length === 4) checkPin();
  }
}

function resetPin() {
  enteredPin = "";
  updatePinDisplay();
}

function updatePinDisplay() {
  const dots = document.querySelectorAll('.pin-dot');
  dots.forEach((dot, i) => dot.classList.toggle('filled', i < enteredPin.length));
}

function checkPin() {
  if (enteredPin === PIN_CODE) {
    stopAlarm();
  } else {
    const anim = elements.pinDisplay.animate([
      { transform: 'translateX(-10px)' }, { transform: 'translateX(10px)' }, { transform: 'translateX(0)' }
    ], { duration: 200 });
    anim.onfinish = () => setTimeout(resetPin, 300);
  }
}

function switchView(viewName: keyof typeof views) {
  Object.values(views).forEach(el => {
    el.classList.add('hidden');
    el.classList.remove('active');
  });
  views[viewName].classList.remove('hidden');
  views[viewName].classList.add('active');
}

init();
