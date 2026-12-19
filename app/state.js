import { LOCATIONS, generate, validateWorkspace, average } from './model.js';
import { notify } from './dom.js';

// Keep stable so existing satellite pin edits and imports survive refactors.
export const STORAGE_KEY = 'signal-lab-srm-campus-v1';

function readSavedWorkspace() {
  try {
    return validateWorkspace(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    // Missing, corrupt or inaccessible storage falls back to the demo.
    return null;
  }
}

export function createState() {
  const saved = readSavedWorkspace();
  const locations = saved?.locations ?? structuredClone(LOCATIONS);
  return {
    locations,
    rows: saved?.rows ?? generate(),
    selectedLocationId: locations[0].id,
    layer: 'wifi',
    networkIndex: 0,
    session: 'baseline',
  };
}

export function workspaceSnapshot(state) {
  // UI filters and image objects are transient; only portable data is persisted.
  return { version: 1, locations: state.locations, rows: state.rows };
}

export function saveWorkspace(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaceSnapshot(state)));
  } catch {
    notify('Browser storage is full. Export JSON to save your workspace.');
  }
}

export function sessionRows(state, locationId) {
  return state.rows.filter((row) => row.session === state.session
    && (!locationId || row.locationId === locationId));
}

export function locationReading(state, locationId, networkType) {
  const readings = sessionRows(state, locationId)
    .map((row) => row[networkType][state.networkIndex])
    .filter(Number.isFinite);
  return readings.length ? readings.reduce((sum, value) => sum + value, 0) / readings.length : null;
}

export function resetWorkspace(state) {
  state.locations = structuredClone(LOCATIONS);
  state.rows = generate();
  state.selectedLocationId = state.locations[0].id;
  saveWorkspace(state);
}
