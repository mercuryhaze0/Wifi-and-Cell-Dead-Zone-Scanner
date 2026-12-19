import { parseMeasuredJsonl, measuredGeoJson } from './measured-data.js';
import { select, escapeHtml, downloadFile } from './dom.js';

let scans = [];

function selectedAp(scan) {
  const bssid = select('#field-network').value;
  if (bssid !== 'best') return scan.networks.find((network) => network.bssid === bssid);
  return scan.networks.toSorted((first, second) => second.rssiDbm - first.rssiDbm)[0];
}

function signalColor(signal) {
  if (signal === undefined) return '#8b9690';
  if (signal >= -65) return '#359d70';
  if (signal >= -75) return '#d2b449';
  if (signal >= -85) return '#ce8a4a';
  return '#d05a55';
}

function plotPoints() {
  const canvas = select('#field-plot');
  const context = canvas.getContext('2d');
  const points = scans.filter((scan) => scan.gpsValid);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#53685c';
  context.font = '15px Segoe UI';
  if (!points.length) {
    context.fillText('No GPS fixes to plot. Unlocated Wi-Fi scans remain in the table.', 30, 50);
    return;
  }
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const minimumLatitude = Math.min(...latitudes);
  const maximumLatitude = Math.max(...latitudes);
  const minimumLongitude = Math.min(...longitudes);
  const maximumLongitude = Math.max(...longitudes);
  const latitudeSpan = Math.max(0.0001, maximumLatitude - minimumLatitude);
  const longitudeSpan = Math.max(0.0001, maximumLongitude - minimumLongitude);
  const margin = 50;
  // This is a labelled coordinate scatter plot, not a satellite projection.
  context.strokeStyle = '#dce4da';
  for (let index = 0; index <= 5; index++) {
    const x = margin + index / 5 * (canvas.width - margin * 2);
    const y = margin + index / 5 * (canvas.height - margin * 2);
    context.beginPath(); context.moveTo(x, margin); context.lineTo(x, canvas.height - margin); context.stroke();
    context.beginPath(); context.moveTo(margin, y); context.lineTo(canvas.width - margin, y); context.stroke();
  }
  context.fillText(`N ↑  latitude ${minimumLatitude.toFixed(6)} to ${maximumLatitude.toFixed(6)}`, margin, 25);
  context.fillText(`Longitude ${minimumLongitude.toFixed(6)} to ${maximumLongitude.toFixed(6)} → E`, margin, canvas.height - 10);
  points.forEach((scan) => {
    const x = margin + (scan.longitude - minimumLongitude) / longitudeSpan * (canvas.width - margin * 2);
    const y = canvas.height - margin - (scan.latitude - minimumLatitude) / latitudeSpan * (canvas.height - margin * 2);
    context.beginPath();
    context.arc(x, y, scan.marked ? 8 : 5, 0, Math.PI * 2);
    context.fillStyle = signalColor(selectedAp(scan)?.rssiDbm);
    context.fill();
    context.strokeStyle = scan.marked ? '#173d29' : 'white';
    context.stroke();
  });
}

function render() {
  const located = scans.filter((scan) => scan.gpsValid).length;
  const apIds = new Set(scans.flatMap((scan) => scan.networks.map((network) => network.bssid)));
  select('#field-stats').innerHTML = [
    ['Measured scans', scans.length], ['GPS fixes', located],
    ['Unique retained APs', apIds.size], ['Without GPS', scans.length - located],
  ].map(([label, value]) => `<div class="stat"><div class="stat-label">${label}</div><strong>${value}</strong></div>`).join('');
  select('#field-rows').innerHTML = scans.map((scan) => {
    const network = selectedAp(scan);
    const position = scan.gpsValid ? `${scan.latitude.toFixed(6)}, ${scan.longitude.toFixed(6)}` : 'No fresh GPS fix';
    const name = network ? `${network.ssid || '(hidden SSID)'} / ${network.bssid}`
      : scan.visibleApCount === 0 ? 'No AP detected' : 'Not in retained top APs';
    return `<tr><td>${escapeHtml(scan.timestamp ?? `No UTC · ${scan.uptimeMs ?? '?'} ms`)}</td>
      <td>${position}</td><td>${scan.visibleApCount}</td><td>${escapeHtml(name)}</td>
      <td>${network ? `${network.rssiDbm} dBm` : 'Unavailable'}</td><td>${scan.marked ? '★' : ''}</td></tr>`;
  }).join('');
  select('#field-export').disabled = !located;
  plotPoints();
}

select('#field-file').onchange = async (event) => {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) throw Error('Use a collector log under 12 MB.');
    const imported = parseMeasuredJsonl(await file.text());
    if (imported.length > 5000) throw Error('Limit is 5000 scans per view. Split larger surveys.');
    scans = imported;
    const networks = new Map();
    scans.forEach((scan) => scan.networks.forEach((network) => networks.set(network.bssid, network.ssid)));
    select('#field-network').innerHTML = '<option value="best">Best observed AP per scan</option>'
      + [...networks].map(([bssid, ssid]) => `<option value="${escapeHtml(bssid)}">${escapeHtml(ssid || '(hidden SSID)')} / ${escapeHtml(bssid)}</option>`).join('');
    select('#field-message').textContent = `${file.name}: ${scans.length} unique measured scans loaded. Missing GPS/time remain explicit.`;
    render();
  } catch (error) {
    select('#field-message').textContent = error.message;
  }
};
select('#field-network').onchange = render;
select('#field-export').onclick = () => {
  downloadFile('measured-wifi.geojson', JSON.stringify(measuredGeoJson(scans), null, 2), 'application/geo+json');
};
render();
