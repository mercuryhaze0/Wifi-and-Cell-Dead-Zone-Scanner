import { STORAGE_KEY, locationReading } from './state.js';
import { select, notify } from './dom.js';

const QUEUE_KEY = `${STORAGE_KEY}-queue`;
const CAPTURE_INTERVAL_MS = 1500;
const MAX_BUFFERED_EVENTS = 9999;

/** Replay events are separate from the coverage dataset to avoid duplicate samples. */
export function createSurveyConsole(state) {
  let timer = null;
  let captureCount = 0;
  let deliveredCount = 0;
  let markedCount = 0;
  let pendingEvents = readQueue();

  function readQueue() {
    try {
      const saved = JSON.parse(localStorage.getItem(QUEUE_KEY));
      if (Array.isArray(saved) && saved.length < 10000) return saved;
    } catch {
      // Queue persistence is optional when storage is unavailable.
    }
    return [];
  }

  function saveQueue() {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(pendingEvents));
    } catch {
      notify('Queue could not be saved. Export your workspace.');
    }
  }

  function appendLog(message) {
    const log = select('#survey-log');
    const line = document.createElement('div');
    line.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
    log.prepend(line);
    while (log.childNodes.length > 100) log.lastChild.remove();
  }

  function render() {
    const location = state.locations[captureCount % state.locations.length];
    const wifiSignal = Math.round(locationReading(state, location.id, 'wifi') ?? -90);
    const cellularSignal = Math.round(locationReading(state, location.id, 'cellular') ?? -115);
    const uploadStatus = select('#offline').checked ? 'OFFLINE / BUFFERING' : 'DEMO SINK READY';
    select('#device-status').textContent = [
      'SIMULATED DEVICE / ESP8266 + PHONE',
      'GPS FIX: DEMO    NTP: DEMO UTC',
      `LOCATION: ${location.name}`,
      `WIFI: ${wifiSignal} dBm    CELL: ${cellularSignal} dBm`,
      `UPLOAD: ${uploadStatus}`,
      `BUFFER: ${pendingEvents.length}    SENT TO DEMO SINK: ${deliveredCount}`,
    ].join('\n');
    select('#survey-summary').innerHTML = `
      <div class="stat">
        <div class="stat-label">Simulated capture events</div><strong>${captureCount}</strong>
        <small>${pendingEvents.length} buffered · ${deliveredCount} delivered to in-memory demo sink · ${markedCount} marked</small>
      </div>
      <p>The replay uses existing hypothetical readings. It does not add duplicate measurements
        to the coverage dataset. Browser localStorage retains the queue across refreshes.</p>`;
  }

  function captureEvent() {
    const location = state.locations[captureCount % state.locations.length];
    captureCount++;
    if (select('#offline').checked) {
      if (pendingEvents.length >= MAX_BUFFERED_EVENTS) {
        notify('Buffer limit reached. Flush the queue.');
        return;
      }
      pendingEvents.push({
        locationId: location.id,
        timestamp: new Date().toISOString(),
        source: 'hypothetical',
      });
      saveQueue();
      appendLog(`${location.name} · buffered`);
    } else {
      // This is an in-memory sink, not a cloud acknowledgement.
      deliveredCount++;
      appendLog(`${location.name} · delivered to demo sink`);
    }
    render();
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    select('#start-survey').textContent = 'Start simulation';
  }

  function reset() {
    pause();
    captureCount = 0;
    deliveredCount = 0;
    markedCount = 0;
    pendingEvents = [];
    saveQueue();
    render();
  }

  function bindControls() {
    select('#start-survey').onclick = () => {
      if (timer) return pause();
      select('#start-survey').textContent = 'Pause simulation';
      timer = setInterval(captureEvent, CAPTURE_INTERVAL_MS);
      render();
    };
    select('#offline').onchange = render;
    select('#mark-point').onclick = () => {
      markedCount++;
      appendLog('Manual point marked (simulated)');
      render();
    };
    select('#flush').onclick = () => {
      if (select('#offline').checked) {
        return notify('Disable simulated offline mode before flushing.');
      }
      deliveredCount += pendingEvents.length;
      appendLog(`${pendingEvents.length} buffered events delivered to demo sink`);
      pendingEvents = [];
      saveQueue();
      render();
    };
  }

  return { render, bindControls, reset };
}
