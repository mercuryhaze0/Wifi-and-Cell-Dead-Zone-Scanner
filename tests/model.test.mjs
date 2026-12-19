import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOCATIONS, generate, validateWorkspace, fuse, status, csv } from '../app/model.js';
import { mapSize, imageDistance } from '../app/campus.js';

test('satellite aspect ratio and heat distances preserve image geometry', () => {
  assert.deepEqual(mapSize(null), { width: 1580, height: 647 });
  assert.deepEqual(mapSize({ naturalWidth: 800, naturalHeight: 600 }), { width: 800, height: 600 });

  const center = { x: 0.5, y: 0.5 };
  const horizontalDistance = imageDistance(0.6, 0.5, center, 1580, 647);
  const verticalDistance = imageDistance(0.5, 0.5 + 0.1 * 1580 / 647, center, 1580, 647);
  assert.ok(Math.abs(horizontalDistance - verticalDistance) < 1e-10);
  assert.equal(new Set(LOCATIONS.map((location) => location.name)).size, 8);
});

test('demo generates valid deterministic data across networks and sessions', () => {
  const rows = generate();
  assert.equal(rows.length, 96);
  assert.deepEqual(rows, generate());
  validateWorkspace({ version: 1, locations: LOCATIONS, rows });
  assert.equal(status(-85, 'wifi'), 'Dead zone');
  assert.equal(status(-115, 'cellular'), 'Dead zone');
});

test('fusion enforces tolerance, location, session and deterministic ties', () => {
  const wifiRow = { locationId: 'A', session: 'am', timestamp: '2026-10-21T00:00:02Z' };
  const earlyRow = { ...wifiRow, timestamp: '2026-10-21T00:00:01Z' };
  const lateRow = { ...wifiRow, timestamp: '2026-10-21T00:00:03Z' };

  assert.equal(fuse([wifiRow], [lateRow, earlyRow], 1000)[0].cellularMatch, earlyRow);
  assert.equal(fuse([wifiRow], [earlyRow], 999)[0].cellularMatch, null);
  assert.equal(fuse([wifiRow], [{ ...earlyRow, locationId: 'B' }], 1000)[0].cellularMatch, null);
  assert.equal(fuse([wifiRow], [{ ...earlyRow, session: 'pm' }], 1000)[0].cellularMatch, null);
});

test('import rejects invalid coordinates, readings, duplicate identifiers and unmarked data', () => {
  const invalidChanges = [
    (workspace) => { workspace.locations[0].x = 2; },
    (workspace) => { workspace.rows[0].wifi = [null, 2, 3]; },
    (workspace) => { workspace.locations.push(workspace.locations[0]); },
    (workspace) => { workspace.rows[0].source = 'measured'; },
  ];
  for (const invalidate of invalidChanges) {
    const workspace = { version: 1, locations: structuredClone(LOCATIONS), rows: generate() };
    invalidate(workspace);
    assert.throws(() => validateWorkspace(workspace));
  }
});

test('CSV preserves commas, newlines and quotes', () => {
  const rows = [{ name: 'a,"b"\nc' }];
  assert.equal(csv(rows, ['name']), '"name"\r\n"a,""b""\nc"');
});
