import { NOTES, midiToFrequency, noteName, selectedPitch } from './pitch.js';
import { TonePlayer } from './audio.js';

const byId = (id) => document.getElementById(id);
const start = byId('start-note');
const end = byId('end-note');
const pitch = byId('pitch');
const volume = byId('volume');
const waveform = byId('waveform');
const snap = byId('snap');
const theme = byId('theme');
const play = byId('play');
const piano = byId('piano');
const player = new TonePlayer();
let starting = false;

for (const select of [start, end]) {
  for (const note of NOTES) select.add(new Option(note.name, String(note.midi)));
}
start.value = '48';
end.value = '49';

const pianoKeys = new Map();
let whiteKeyCount = 0;
for (const note of NOTES) {
  const key = document.createElement('button');
  const isBlack = note.name.includes('#');
  key.type = 'button';
  key.className = `piano-key ${isBlack ? 'black-key' : 'white-key'}`;
  key.style.setProperty('--key-index', whiteKeyCount);
  key.setAttribute('aria-label', note.name);
  key.tabIndex = note.midi === 49 ? 0 : -1;

  const label = document.createElement('span');
  label.className = 'key-label';
  label.textContent = note.name;
  key.append(label);
  if (!isBlack) whiteKeyCount++;
  key.addEventListener('click', () => {
    const ascending = Number(start.value) <= Number(end.value);
    if (note.midi < Math.min(Number(start.value), Number(end.value))) {
      (ascending ? start : end).value = String(note.midi);
    } else if (note.midi > Math.max(Number(start.value), Number(end.value))) {
      (ascending ? end : start).value = String(note.midi);
    }
    const span = Number(end.value) - Number(start.value);
    pitch.value = span ? String((note.midi - Number(start.value)) / span * 100) : '0';
    render();
    schedulePitchChange();
  });
  pianoKeys.set(note.midi, key);
  piano.append(key);
}
piano.style.setProperty('--white-key-count', whiteKeyCount);

piano.addEventListener('focusin', (event) => {
  if (!event.target.classList.contains('piano-key')) return;
  piano.querySelector('[tabindex="0"]').tabIndex = -1;
  event.target.tabIndex = 0;
});

piano.addEventListener('keydown', (event) => {
  const offset = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
  if (offset === undefined || !event.target.classList.contains('piano-key')) return;
  event.preventDefault();
  const index = NOTES.findIndex((note) => pianoKeys.get(note.midi) === event.target);
  const next = NOTES[Math.max(0, Math.min(NOTES.length - 1, index + offset))];
  pianoKeys.get(next.midi).focus();
});

try {
  const stored = localStorage.getItem('pitch-slider-theme');
  if ([...theme.options].some((option) => option.value === stored)) theme.value = stored;
} catch { /* Private browsing may disable storage; themes still work for this visit. */ }
document.body.dataset.theme = theme.value;

function currentPitch() {
  return selectedPitch(Number(start.value), Number(end.value), Number(pitch.value), snap.checked);
}

function updatePiano(midi) {
  const nearest = Math.round(midi);
  // Continuous slider positions can round by up to .002 semitones at this range.
  const isSemitone = Math.abs(midi - nearest) < .002;
  const hasFocus = piano.contains(document.activeElement);
  for (const [note, key] of pianoKeys) {
    const selected = note === nearest;
    if (!hasFocus) key.tabIndex = selected ? 0 : -1;
    if (selected) key.setAttribute('aria-current', 'true');
    else key.removeAttribute('aria-current');
    key.classList.toggle('held', selected && isSemitone && Boolean(player.voice));
  }
}

const randomEnabled = byId('random-enabled');
const timingMode = byId('timing-mode');
const period = byId('period');
const meanPeriod = byId('mean-period');
const variance = byId('variance');
let pitchTimer;

function schedulePitchChange() {
  clearTimeout(pitchTimer);
  const variable = timingMode.value === 'variable';
  period.disabled = variable;
  meanPeriod.disabled = !variable;
  variance.disabled = !variable;
  const activePeriod = variable ? meanPeriod : period;
  const mean = activePeriod.valueAsNumber;
  const intervalVariance = variable ? variance.valueAsNumber : 0;
  let message = '';
  if (!activePeriod.validity.valid) {
    message = 'Enter a period between 0.05 and 86400 seconds.';
  } else if (variable && !variance.validity.valid) {
    message = 'Enter a variance of zero or greater.';
  }
  const running = player.voice && player.context.state === 'running';
  if (!message && randomEnabled.checked) {
    if (!running) message = 'Press Play tone to start random changes.';
    else if (start.value === end.value) message = 'Choose two different notes to hear pitch changes.';
  }
  byId('timing-help').textContent = message || (randomEnabled.checked ? 'Random pitch changes are active.' : '');
  if (message || !randomEnabled.checked || !running) return;
  let delay = mean;
  if (intervalVariance > 0) {
    // A log-normal period stays positive even when variance exceeds the squared mean.
    const logVariance = intervalVariance > mean ** 2
      ? Math.log(intervalVariance) - 2 * Math.log(mean) + Math.log1p(mean ** 2 / intervalVariance)
      : Math.log1p(intervalVariance / mean ** 2);
    const normal = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    delay *= Math.exp(Math.sqrt(logVariance) * normal - logVariance / 2);
  }
  function jump() {
    const span = Math.abs(Number(end.value) - Number(start.value));
    if (span > 0) {
      // Sample every slider step (or semitone) except the current one.
      const steps = snap.checked ? span : 10000;
      const current = snap.checked ? Math.abs(currentPitch().midi - Number(start.value)) : Math.round(Number(pitch.value) * 100);
      const draw = Math.floor(Math.random() * steps);
      pitch.value = String(100 * (draw >= current ? draw + 1 : draw) / steps);
      render();
    }
    schedulePitchChange();
  }
  // Browser timers accept a signed 32-bit millisecond delay.
  function wait(milliseconds) {
    const limit = 2147483647;
    pitchTimer = milliseconds > limit
      ? setTimeout(() => wait(milliseconds - limit), limit)
      : setTimeout(jump, milliseconds);
  }
  wait(delay * 1000);
}

for (const control of [randomEnabled, timingMode, period, meanPeriod, variance, start, end]) {
  control.addEventListener(control.matches('select, [type=checkbox]') ? 'change' : 'input', schedulePitchChange);
}

function updatePlayback() {
  const active = Boolean(player.voice);
  const running = active && player.context.state === 'running';
  play.setAttribute('aria-pressed', String(active));
  play.textContent = active ? 'Stop tone' : 'Play tone';
  byId('playback-status').classList.toggle('playing', running);
  byId('status-text').textContent = active ? (running ? 'Playing' : 'Audio paused') : 'Stopped';
  updatePiano(currentPitch().midi);
  schedulePitchChange();
}
player.onStateChange = updatePlayback;

function render() {
  const selected = currentPitch();
  const format = (frequency) => `${frequency.toFixed(1)} Hz`;
  byId('start-frequency').value = format(midiToFrequency(Number(start.value)));
  byId('end-frequency').value = format(midiToFrequency(Number(end.value)));
  byId('selected-frequency').value = format(selected.frequency);
  byId('start-name').textContent = `(${noteName(Number(start.value))})`;
  byId('end-name').textContent = `(${noteName(Number(end.value))})`;
  byId('selected-name').textContent = `(${selected.name})`;
  byId('pitch-position').value = `${Math.round(Number(pitch.value))}%`;
  byId('volume-value').value = `${Number(volume.value).toFixed(2)}×`;
  pitch.style.setProperty('--progress', `${pitch.value}%`);
  volume.style.setProperty('--progress', `${Number(volume.value) / 2.5 * 100}%`);
  pitch.setAttribute('aria-valuetext', `${format(selected.frequency)}, ${selected.name}${snap.checked ? ', snapped to semitone' : ', continuous'}`);
  volume.setAttribute('aria-valuetext', Number(volume.value) === 0 ? 'Silent' : `${Number(volume.value).toFixed(2)} times full level`);
  updatePiano(selected.midi);
  player.update(selected.frequency, Number(volume.value), waveform.value);
}

for (const control of [start, end, pitch, volume, waveform, snap]) control.addEventListener('input', render);
theme.addEventListener('change', () => {
  document.body.dataset.theme = theme.value;
  try { localStorage.setItem('pitch-slider-theme', theme.value); } catch { /* Optional storage. */ }
});

play.addEventListener('click', async () => {
  if (starting) return;
  byId('audio-error').hidden = true;
  if (player.voice) {
    player.stop();
    return;
  }
  starting = true;
  play.disabled = true;
  try {
    await player.start(currentPitch().frequency, Number(volume.value), waveform.value);
    // Controls may have changed while the browser was resuming its audio context.
    render();
  } catch (error) {
    player.stop();
    byId('audio-error').textContent = `Unable to play audio. ${error.message}`;
    byId('audio-error').hidden = false;
  } finally {
    starting = false;
    play.disabled = false;
    updatePlayback();
  }
});

window.addEventListener('pagehide', () => { void player.dispose(); });
render();
updatePlayback();
