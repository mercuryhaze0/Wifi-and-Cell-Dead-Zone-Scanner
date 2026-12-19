import { select, escapeHtml } from './dom.js';

// Describe the implementation boundary honestly: future integrations remain scaffolds.
const FEATURES = [
  {
    title: 'Functional demo', file: 'app/model.js',
    description: 'Repeatable data, independent network layers, location editing, report exports, session comparison, nearest-time matching and simulated buffering.',
  },
  {
    title: 'Wi-Fi hardware collector', file: 'integrations/firmware/collector/collector.ino',
    description: 'Compile-tested ESP8266 firmware: multi-AP scans, GPS UTC, OLED/four keys and LittleFS records. Wiring/field validation pending. USB logs open in field.html. Cloud and cellular remain deferred.',
  },
  {
    title: 'Cloud upload', file: 'integrations/cloud/Code.gs',
    description: 'TODO-CLOUD: deploy Apps Script, authenticate requests and append normalized readings to Google Sheets.',
  },
  {
    title: 'Cellular phone logs', file: 'integrations/mobile/README.md',
    description: 'TODO-MOBILE: normalize exported phone CSV. Native Android access is required for real cellular measurements.',
  },
  {
    title: 'Fusion and mapping', file: 'pipeline/fuse.py',
    description: 'Runnable CSV nearest-timestamp fusion. TODO-GEO: calibrated latitude/longitude and Folium mapping after actual GPS data arrives.',
  },
  {
    title: 'Future extensions', file: 'integrations/future.js',
    description: 'TODO-LTE, TODO-FLOOR, TODO-ML, TODO-LIVE and TODO-ALERT: explicit interfaces for dedicated LTE hardware, floor mapping, prediction, live mobile viewing and alerts.',
  },
];

export function renderRoadmap() {
  select('#roadmap-items').innerHTML = FEATURES.map((feature) => `
    <div class="roadmap-item">
      <strong>${escapeHtml(feature.title)}</strong>
      <div><code>${escapeHtml(feature.file)}</code><p>${escapeHtml(feature.description)}</p></div>
    </div>`).join('');
}
