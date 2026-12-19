import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY, createState, saveWorkspace, workspaceSnapshot, sessionRows, locationReading,
} from '../app/state.js';

test('existing version-1 workspace survives save/reload with filters excluded', () => {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  try {
    const state = createState();
    state.locations[0].name = 'Saved campus point';
    state.locations[0].x = 0.42;
    state.session = 'afternoon';
    state.networkIndex = 2;
    saveWorkspace(state);

    const saved = JSON.parse(stored.get(STORAGE_KEY));
    assert.deepEqual(saved, workspaceSnapshot(state));
    assert.deepEqual(Object.keys(saved), ['version', 'locations', 'rows']);
    const reloaded = createState();
    assert.equal(reloaded.locations[0].name, 'Saved campus point');
    assert.equal(reloaded.locations[0].x, 0.42);
    assert.equal(reloaded.rows.length, 96);
    assert.equal(reloaded.session, 'baseline');

    assert.equal(sessionRows(state).length, 48);
    const locationRows = sessionRows(state, state.locations[0].id);
    assert.equal(locationRows.length, 6);
    const expectedAverage = locationRows.reduce((total, row) => total + row.wifi[2], 0) / 6;
    assert.equal(locationReading(state, state.locations[0].id, 'wifi'), expectedAverage);
  } finally {
    delete globalThis.localStorage;
  }
});

test('corrupt saved data falls back to a valid default workspace', () => {
  globalThis.localStorage = { getItem: () => '{invalid json' };
  try {
    const state = createState();
    assert.equal(state.locations.length, 8);
    assert.equal(state.rows.length, 96);
  } finally {
    delete globalThis.localStorage;
  }
});
