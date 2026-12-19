import { NETWORKS, csv, fuse, validateWorkspace } from './model.js';
import { workspaceSnapshot, saveWorkspace, locationReading } from './state.js';
import { select, selectAll, escapeHtml, downloadFile, notify } from './dom.js';

const CSV_HEADERS = [
  'session', 'locationId', 'timestamp', 'x', 'y', 'network', 'signal_dbm', 'metric', 'source',
];

// Match the existing CSV contract used by pipeline/fuse.py. Signal units are dBm.
function normalizedRows(state, networkType) {
  return state.rows.map((row) => ({
    session: row.session,
    locationId: row.locationId,
    timestamp: networkType === 'wifi' ? row.timestamp : row.cellTimestamp,
    x: row.x,
    y: row.y,
    network: NETWORKS[networkType][state.networkIndex],
    signal_dbm: row[networkType][state.networkIndex],
    metric: networkType === 'wifi' ? 'RSSI' : 'RSRP',
    source: row.source,
  }));
}

function exportHeatmaps() {
  const maps = selectAll('#maps canvas');
  const output = document.createElement('canvas');
  output.width = maps.reduce((sum, canvas) => sum + canvas.width, 0);
  output.height = Math.max(...maps.map((canvas) => canvas.height));
  const context = output.getContext('2d');
  let offset = 0;
  // Compare mode exports both full-resolution canvases next to each other.
  maps.forEach((canvas) => {
    context.drawImage(canvas, offset, 0);
    offset += canvas.width;
  });
  output.toBlob((blob) => downloadFile('coverage-map.png', blob, 'image/png'));
}

function exportReport(state) {
  const reading = (locationId, type) => locationReading(state, locationId, type);
  const mapImages = selectAll('#maps canvas').map((canvas) => `
    <img alt="${canvas.dataset.type} heatmap" src="${canvas.toDataURL()}">`).join('');
  const tableRows = state.locations.map((location) => `
    <tr><td>${escapeHtml(location.name)}</td>
      <td>${reading(location.id, 'wifi')?.toFixed(1) ?? 'No data'}</td>
      <td>${reading(location.id, 'cellular')?.toFixed(1) ?? 'No data'}</td></tr>`).join('');

  // Escape user-editable text before embedding it in the standalone HTML download.
  const report = `<!doctype html>
    <meta charset="utf-8"><title>Campus coverage report</title>
    <style>
      body { font: 16px Segoe UI; max-width: 950px; margin: 40px auto; }
      table { border-collapse: collapse; width: 100%; }
      td, th { border-bottom: 1px solid #ddd; padding: 12px; text-align: left; }
      img { max-width: 100%; }
    </style>
    <h1>Campus Signal Lab</h1>
    <p>${state.measuredMode ? 'Measured ESP8266 collector data.' : 'Survey workspace data.'}
      ${escapeHtml(state.session)} session.</p>
    <p>Networks: ${escapeHtml(NETWORKS.wifi[state.networkIndex])} and
      ${escapeHtml(NETWORKS.cellular[state.networkIndex])}. Dead zone thresholds:
      Wi-Fi ≤ -85 dBm RSSI, cellular ≤ -115 dBm RSRP.</p>
    ${mapImages}
    <table><tr><th>Location</th><th>Wi-Fi RSSI</th><th>Cellular RSRP</th></tr>${tableRows}</table>
    <p>Interpolation is illustrative. These results cannot confirm actual campus dead zones.</p>`;
  downloadFile('survey-report.html', report, 'text/html');
}

export function bindDataActions(state, onWorkspaceChange) {
  select('#download-map').onclick = exportHeatmaps;
  select('#export-report').onclick = () => exportReport(state);
  const exportJson = select('#export-json');
  if (exportJson) exportJson.onclick = () => {
    downloadFile('survey-workspace.json', JSON.stringify(workspaceSnapshot(state), null, 2), 'application/json');
  };

  for (const [buttonId, networkType] of [['export-wifi', 'wifi'], ['export-cell', 'cellular']]) {
    const button = select(`#${buttonId}`);
    if (!button) continue;
    button.onclick = () => {
      const content = csv(normalizedRows(state, networkType), CSV_HEADERS);
      downloadFile(`hypothetical-${networkType}.csv`, content, 'text/csv');
    };
  }

  const importJson = select('#import-json');
  if (importJson) importJson.onchange = async (event) => {
    try {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) throw Error('File too large. Limit is 20 MB.');
      // Validate the entire import before replacing any of the current workspace.
      const workspace = validateWorkspace(JSON.parse(await file.text()));
      state.locations = workspace.locations;
      state.rows = workspace.rows;
      state.selectedLocationId = state.locations[0].id;
      saveWorkspace(state);
      onWorkspaceChange();
      select('#fusion-result').textContent = '';
      notify('Survey workspace imported.');
    } catch (error) {
      notify(error.message);
    }
    event.target.value = '';
  };

  const runFusion = select('#run-fusion');
  if (runFusion) runFusion.onclick = () => {
    const toleranceSeconds = Number(select('#tolerance').value);
    if (!Number.isFinite(toleranceSeconds) || toleranceSeconds < 0 || toleranceSeconds > 60) {
      return notify('Tolerance must be between 0 and 60 seconds.');
    }
    const results = fuse(
      normalizedRows(state, 'wifi'), normalizedRows(state, 'cellular'), toleranceSeconds * 1000,
    );
    const matched = results.filter((row) => row.cellularMatch);
    const maximumOffset = matched.length ? Math.max(...matched.map((row) => row.deltaMs)) / 1000 : 0;
    select('#fusion-result').textContent = `${matched.length} / ${results.length} matched within `
      + `${toleranceSeconds}s. ${results.length - matched.length} unmatched. `
      + `Locations and sessions must agree. Matches can reuse cellular rows. `
      + `Maximum matched offset: ${maximumOffset}s.`;
    downloadFile('fused-coverage.json', JSON.stringify(results, null, 2), 'application/json');
  };
}
