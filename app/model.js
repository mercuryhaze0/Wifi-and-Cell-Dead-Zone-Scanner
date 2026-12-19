import { CAMPUS_LOCATIONS } from './campus.js';

// Pure data rules have no browser dependencies and can be tested on their own.
export const NETWORKS = {
  wifi: ['Campus Connect', 'Library AP', 'Hostel Net'],
  cellular: ['Carrier A · LTE', 'Carrier B · LTE', 'Carrier C · LTE'],
};
export const LOCATIONS = CAMPUS_LOCATIONS;
export const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

// RSSI and RSRP use different scales. Never compare their raw values directly.
export function quality(signalDbm, networkType) {
  const minimum = networkType === 'wifi' ? -95 : -125;
  const range = networkType === 'wifi' ? 50 : 45;
  return clamp((signalDbm - minimum) / range, 0, 1);
}

export function status(signalDbm, networkType) {
  const thresholds = networkType === 'wifi' ? [-85, -75, -65] : [-115, -105, -95];
  if (signalDbm <= thresholds[0]) return 'Dead zone';
  if (signalDbm <= thresholds[1]) return 'Weak';
  if (signalDbm <= thresholds[2]) return 'Moderate';
  return 'Strong';
}

export function color(signalDbm, networkType) {
  const normalizedSignal = quality(signalDbm, networkType);
  if (normalizedSignal < 0.24) return '#d95752';
  if (normalizedSignal < 0.46) return '#dc9560';
  if (normalizedSignal < 0.67) return '#dfc45e';
  return '#43a775';
}

/** Produce repeatable synthetic readings, never observations from real hardware. */
export function generate(locations = LOCATIONS) {
  const rows = [];
  const wifiBaselines = [-79, -53, -49, -61, -69, -82, -91, -88];
  const cellularBaselines = [-90, -101, -106, -110, -95, -99, -116, -108];
  const phoneClockOffsetsMs = [1000, -2000, 500, 1200, -700, 800];

  for (const [sessionIndex, session] of ['baseline', 'afternoon'].entries()) {
    for (const [locationIndex, location] of locations.entries()) {
      for (let sampleIndex = 0; sampleIndex < 6; sampleIndex++) {
        const timestamp = new Date(Date.UTC(
          2026, 9, 21, 3 + sessionIndex * 6, 0, locationIndex * 40 + sampleIndex * 5,
        )).toISOString();
        // Deterministic variation makes demonstrations reproducible across runs.
        const variation = Math.sin(locationIndex * 17 + sampleIndex * 3) * 3;
        rows.push({
          id: `${session}-${location.id}-${sampleIndex}`,
          session,
          locationId: location.id,
          timestamp,
          cellTimestamp: new Date(
            Date.parse(timestamp) + phoneClockOffsetsMs[sampleIndex],
          ).toISOString(),
          x: clamp(location.x + Math.sin(sampleIndex * 5 + locationIndex) * 0.025, 0, 1),
          y: clamp(location.y + Math.cos(sampleIndex * 4 + locationIndex) * 0.025, 0, 1),
          wifi: NETWORKS.wifi.map((_, networkIndex) => {
            const libraryAdjustment = networkIndex === 1 && locationIndex === 2 ? -15 : 0;
            const signal = wifiBaselines[locationIndex % 8] + networkIndex * 8
              + variation + sessionIndex * 5 + libraryAdjustment;
            return Math.round(clamp(signal, -100, -35));
          }),
          cellular: NETWORKS.cellular.map((_, networkIndex) => {
            const signal = cellularBaselines[locationIndex % 8] + networkIndex * 4
              - variation + sessionIndex * 3;
            return Math.round(clamp(signal, -135, -75));
          }),
          source: 'hypothetical',
        });
      }
    }
  }
  return rows;
}

export function average(rows, networkType, networkIndex = 0) {
  if (!rows.length) return null;
  return rows.reduce((total, row) => total + row[networkType][networkIndex], 0) / rows.length;
}

/** Match phone rows within the same location/session and the allowed time offset. */
export function fuse(wifiRows, cellularRows, toleranceMs) {
  return wifiRows.map((wifiRow) => {
    const candidates = cellularRows
      .filter((cellRow) => cellRow.locationId === wifiRow.locationId
        && cellRow.session === wifiRow.session)
      .map((cellRow) => ({
        row: cellRow,
        deltaMs: Math.abs(Date.parse(cellRow.timestamp) - Date.parse(wifiRow.timestamp)),
      }))
      .filter((candidate) => candidate.deltaMs <= toleranceMs)
      // Ties choose the earlier timestamp; phone rows may be reused by other matches.
      .sort((first, second) => first.deltaMs - second.deltaMs
        || Date.parse(first.row.timestamp) - Date.parse(second.row.timestamp));
    return {
      ...wifiRow,
      cellularMatch: candidates[0]?.row ?? null,
      deltaMs: candidates[0]?.deltaMs ?? null,
    };
  });
}

function isImageCoordinate(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

/** Validate imported or persisted data before it enters the demo workspace. */
export function validateWorkspace(workspace) {
  if (!workspace || workspace.version !== 1
    || !Array.isArray(workspace.locations) || !Array.isArray(workspace.rows)
    || !workspace.locations.length || workspace.locations.length > 100
    || workspace.rows.length > 100000) {
    throw Error('Invalid workspace schema or size.');
  }
  const locationIds = new Set();
  for (const location of workspace.locations) {
    if (typeof location.id !== 'string' || locationIds.has(location.id)
      || typeof location.name !== 'string' || !location.name.trim() || location.name.length > 100
      || ![location.x, location.y].every(isImageCoordinate)) {
      throw Error('Invalid or duplicate location.');
    }
    locationIds.add(location.id);
  }
  for (const row of workspace.rows) {
    const validTimestamps = [row.timestamp, row.cellTimestamp].every(
      (timestamp) => typeof timestamp === 'string' && Number.isFinite(Date.parse(timestamp)),
    );
    const validSignals = [row.wifi, row.cellular].every(
      (signals) => Array.isArray(signals) && signals.length === 3
        && signals.every((signal) => Number.isFinite(signal) && signal >= -150 && signal <= 0),
    );
    // Real observations need their own store and validation schema in a future adapter.
    if (!locationIds.has(row.locationId) || !['baseline', 'afternoon'].includes(row.session)
      || row.source !== 'hypothetical' || !validTimestamps || !validSignals
      || ![row.x, row.y].every(isImageCoordinate)) {
      throw Error('Invalid reading. Demo imports require hypothetical provenance.');
    }
  }
  return workspace;
}

export function csv(rows, headers) {
  // Quoting every field preserves commas, quotes and newlines during round trips.
  const escapeField = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  const values = [headers, ...rows.map((row) => headers.map((header) => row[header]))];
  return values.map((row) => row.map(escapeField).join(',')).join('\r\n');
}
