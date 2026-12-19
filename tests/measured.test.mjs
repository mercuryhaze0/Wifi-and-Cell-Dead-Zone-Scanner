import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScan, parseMeasuredJsonl, measuredGeoJson } from '../app/measured-data.js';

// Protocol fixtures only. No actual hardware observations are included in tests.
function fixture() {
  return {
    schemaVersion: 1, kind: 'wifi-scan', source: 'measured', id: 'test-only',
    session: 'unit-test', deviceId: 'fixture', timestamp: '2026-11-04T00:00:00Z',
    gpsValid: true, latitude: 28, longitude: 77, visibleApCount: 1,
    networks: [{ ssid: 'test', bssid: '00:00:00:00:00:01', rssiDbm: -70, channel: 1 }],
  };
}
test('field importer rejects demo values and invalid coordinates', () => {
  assert.throws(() => validateScan({ ...fixture(), source: 'hypothetical' }));
  assert.throws(() => validateScan({ ...fixture(), longitude: 200 }));
  assert.throws(() => validateScan({ ...fixture(), timestamp: '2026-11-04T00:00:00' }));
});
test('repeated USB exports deduplicate, and GeoJSON uses longitude first', () => {
  const input = '# diagnostic\n' + (JSON.stringify(fixture()) + '\n').repeat(2);
  const scans = parseMeasuredJsonl(input);
  assert.equal(scans.length, 1);
  assert.deepEqual(measuredGeoJson(scans).features[0].geometry.coordinates, [77, 28]);
});
test('missing GPS, missing clock and no-AP scans retain null data', () => {
  const scan = { ...fixture(), gpsValid: false, timestamp: null, latitude: null,
    longitude: null, visibleApCount: 0, networks: [] };
  validateScan(scan);
  assert.equal(measuredGeoJson([scan]).features.length, 0);
  assert.equal(parseMeasuredJsonl(JSON.stringify(scan))[0].networks.length, 0);
});
