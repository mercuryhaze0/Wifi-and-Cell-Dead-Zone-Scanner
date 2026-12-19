import { parseMeasuredJsonl } from './measured-data.js';
import { gpsToImagePosition } from './campus.js';

function networkKey(network) { return network.ssid || 'Hidden network'; }

// A visible test scenario only. This must never be represented as a phone/modem
// measurement, and it is replaced once actual phone readings are imported.
function simulatedCellularRsrp(scan) {
  if (!scan.gpsValid || !scan.networks.length) return null;
  const strongestWifi = Math.max(...scan.networks.map((network) => network.rssiDbm));
  const estimate = -104 + 0.32 * (strongestWifi + 75)
    + Math.min(scan.networks.length, 4) * 1.5;
  return Math.max(-118, Math.min(-76, Math.round(estimate)));
}

function strongestNetworks(scans) {
  const totals = new Map();
  for (const scan of scans) for (const network of scan.networks) {
    const key = networkKey(network);
    const entry = totals.get(key) ?? { key, total: 0, count: 0 };
    entry.total += network.rssiDbm;
    entry.count++;
    totals.set(key, entry);
  }
  return [...totals.values()].sort((a, b) => b.total / b.count - a.total / a.count)
    .slice(0, 3).map((entry) => entry.key);
}

export function buildMeasuredWorkspace(jsonl) {
  const scans = parseMeasuredJsonl(jsonl);
  const networks = strongestNetworks(scans);
  // A screenshot cannot locate an observation by itself. Do not manufacture map
  // positions for GPS-less scans: they remain available in the table, but cannot
  // affect the coverage surface.
  const locatedScans = scans.filter((scan) => scan.gpsValid);
  const locationsByScanId = new Map(locatedScans.map((scan, index) => {
    const position = gpsToImagePosition(scan.latitude, scan.longitude);
    const location = {
      id: `measured-${scan.id}`,
      name: `GPS sample ${index + 1}`,
      x: position.x,
      y: position.y,
      latitude: scan.latitude,
      longitude: scan.longitude,
    };
    return [scan.id, location];
  }));
  const locations = [...locationsByScanId.values()];
  const rows = scans.map((scan, index) => {
    // A scan can see more than one BSSID for the same SSID. Retain the strongest
    // reading for that SSID so the selector represents the named Wi-Fi network.
    const values = new Map();
    scan.networks.forEach((network) => {
      const key = networkKey(network);
      values.set(key, Math.max(values.get(key) ?? -Infinity, network.rssiDbm));
    });
    const location = locationsByScanId.get(scan.id);
    return {
      id: scan.id, session: 'measured', locationId: location?.id ?? null,
      timestamp: scan.timestamp ?? `Device uptime ${Math.round(scan.uptimeMs / 1000)} s`,
      cellTimestamp: null, x: location?.x ?? null, y: location?.y ?? null,
      wifi: networks.map((network) => values.get(network) ?? null),
      cellular: [simulatedCellularRsrp(scan)],
      source: 'measured-wifi-with-cellular-scenario', scan,
    };
  });
  return {
    scans, networks, locations, rows,
    cellularNetworks: ['Airtel · LTE/NR · cellular preview'],
  };
}

export function applyMeasuredWorkspace(state, workspace) {
  state.measuredMode = true;
  state.measuredScans = workspace.scans;
  state.wifiNetworks = workspace.networks;
  state.cellularNetworks = workspace.cellularNetworks;
  state.cellularScenario = true;
  state.locations = workspace.locations;
  state.rows = workspace.rows;
  state.selectedLocationId = workspace.locations[0]?.id ?? null;
  state.layer = 'wifi';
  state.networkIndex = 0;
  state.session = 'measured';
}
