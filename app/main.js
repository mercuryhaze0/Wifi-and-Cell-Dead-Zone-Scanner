// Application entry point. Feature modules own their controls and rendering;
// this file only creates shared state and connects the modules together.
import { createState } from './state.js';
import { createCoverageView } from './coverage-view.js';
import { createMapRenderer } from './map-renderer.js';
import { bindDataActions } from './data-actions.js';
import { buildMeasuredWorkspace, applyMeasuredWorkspace } from './presentation-measured.js';
import { select, notify } from './dom.js';

const state = createState();
const coverageView = createCoverageView(state, refreshWorkspace);
const mapRenderer = createMapRenderer(state, refreshWorkspace);

// A location, session or network change affects all three views of the same data.
// Passing this callback avoids feature modules importing one another in a cycle.
function refreshWorkspace() {
  coverageView.render();
  mapRenderer.render();
}

function bindThemeToggle() {
  const toggle = select('#theme-toggle');
  const saved = localStorage.getItem('signal-lab-theme');
  const apply = (dark) => {
    document.documentElement.classList.toggle('dark', dark);
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.textContent = dark ? '☀ Light mode' : '◐ Dark mode';
  };
  apply(saved === 'dark');
  toggle.onclick = () => {
    const dark = !document.documentElement.classList.contains('dark');
    localStorage.setItem('signal-lab-theme', dark ? 'dark' : 'light');
    apply(dark);
  };
}

function renderMeasuredWorkspace(workspace, name) {
  applyMeasuredWorkspace(state, workspace);
  const located = workspace.scans.filter((scan) => scan.gpsValid).length;
  select('#measured-status').textContent = `${name}: ${workspace.scans.length} measured scans · ${workspace.networks.length} Wi-Fi networks · ${located} GPS-mapped positions · ${workspace.scans.length - located} unlocated records`;
  select('#measured-status').hidden = false;
  select('#coverage-notice').innerHTML = 'MEASURED WI-FI + CELLULAR PREVIEW <span>Wi-Fi is measured. The cellular preview is derived from those observations for interface testing and will be replaced by phone readings after the campus walk.</span>';
  select('#map-caption').textContent = 'SRM campus · supplied satellite image · GPS-calibrated measured Wi-Fi observations';
  select('#map-disclosure').textContent = 'Measured Wi-Fi RSSI · GPS-mapped observations only';
  select('#session-control').hidden = true;
  select('#placement-control').hidden = true;
  coverageView.renderNetworkOptions();
  refreshWorkspace();
  notify('Measured Wi-Fi readings loaded into Coverage Explorer.');
}

function bindMeasuredCoverageImport() {
  select('#import-measured-coverage').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try { renderMeasuredWorkspace(buildMeasuredWorkspace(await file.text()), file.name); }
    catch (error) { notify(error.message); }
    event.target.value = '';
  };
  select('#load-latest-measured').onclick = async () => {
    try {
      const response = await fetch('/output/campus-walk-01.jsonl', { cache: 'no-store' });
      if (!response.ok) throw Error('No local campus-walk-01.jsonl found. Choose your downloaded log instead.');
      renderMeasuredWorkspace(buildMeasuredWorkspace(await response.text()), 'campus-walk-01.jsonl');
    } catch (error) { notify(error.message); }
  };
}

function initializeApp() {
  coverageView.bindControls();
  mapRenderer.bindControls();
  bindDataActions(state, refreshWorkspace);
  bindThemeToggle();
  bindMeasuredCoverageImport();

  coverageView.renderNetworkOptions();
  refreshWorkspace();
  // Render immediately, then redraw when the bundled satellite image finishes loading.
  mapRenderer.loadCampusImage();
}

initializeApp();
