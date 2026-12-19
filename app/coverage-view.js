import { NETWORKS, average, status, color, generate } from './model.js';
import { sessionRows, locationReading, saveWorkspace } from './state.js';
import { select, selectAll, escapeHtml, notify } from './dom.js';

/** Renders coverage summaries and owns location editing; canvas drawing lives elsewhere. */
export function createCoverageView(state, onWorkspaceChange) {
  const reading = (locationId, networkType) => locationReading(state, locationId, networkType);

  function renderNetworkOptions() {
    if (state.measuredMode) {
      const networkType = state.layer === 'cellular' ? 'cellular' : 'wifi';
      const networks = networkType === 'cellular' ? state.cellularNetworks : state.wifiNetworks;
      select('#network').innerHTML = networks
        .map((name, index) => `<option value="${index}">${escapeHtml(name)}</option>`).join('');
      select('#network').value = state.networkIndex;
      return;
    }
    const networkType = state.layer === 'both' ? 'wifi' : state.layer;
    select('#network').innerHTML = NETWORKS[networkType].map((name, index) => {
      const comparisonName = state.layer === 'both' ? ` / ${NETWORKS.cellular[index]}` : '';
      return `<option value="${index}">${escapeHtml(name + comparisonName)}</option>`;
    }).join('');
    select('#network').value = state.networkIndex;
  }

  function renderStats(networkType, activeRows) {
    const mean = average(activeRows, networkType, state.networkIndex);
    const deadZoneCount = state.locations.filter((location) => {
      const signal = reading(location.id, networkType);
      return signal !== null && status(signal, networkType) === 'Dead zone';
    }).length;
    const stats = [
      ['Survey locations', state.locations.length, 'Editable image positions'],
      [state.measuredMode ? 'Measured scans' : 'Sample pairs', activeRows.length,
        state.measuredMode ? 'Collector log records' : '6 pairs per survey location'],
      [networkType === 'wifi' ? 'Average Wi-Fi RSSI' : 'Average cellular RSRP',
        mean === null ? '—' : `${mean.toFixed(0)} <small>dBm</small>`,
        state.measuredMode ? (networkType === 'wifi' ? state.wifiNetworks[state.networkIndex] : state.cellularNetworks[state.networkIndex]) : NETWORKS[networkType][state.networkIndex]],
      ['Weak / dead locations', deadZoneCount,
        state.measuredMode ? 'RSSI threshold review' : 'Configurable thresholds'],
    ];
    select('#stats').innerHTML = stats.map(([label, value, note]) => `
      <article class="stat">
        <div class="stat-label">${label}</div>
        <strong>${value}</strong><small>${escapeHtml(note)}</small>
      </article>`).join('');
  }

  function renderLocations(networkType) {
    const query = select('#search').value.toLowerCase();
    select('#location-count').textContent = `${state.locations.length} points`;
    select('#locations').innerHTML = state.locations
      .filter((location) => location.name.toLowerCase().includes(query))
      .map((location) => {
        const signal = reading(location.id, networkType);
        const description = signal === null ? 'No samples'
          : `${Math.round(signal)} dBm · ${status(signal, networkType)}`;
        const selectedClass = state.selectedLocationId === location.id ? 'selected' : '';
        return `
          <button class="location-row ${selectedClass}" data-id="${escapeHtml(location.id)}">
            <span class="loc-number">${state.locations.indexOf(location) + 1}</span>
            <span class="loc-text">${escapeHtml(location.name)}<small>${description}</small></span>
            <span class="signal" style="background:${signal === null ? '#aaa' : color(signal, networkType)}"></span>
          </button>`;
      }).join('');
    selectAll('.location-row').forEach((button) => {
      button.onclick = () => {
        state.selectedLocationId = button.dataset.id;
        onWorkspaceChange();
      };
    });
  }

  function networkDetail(location, networkType) {
    const signal = reading(location.id, networkType);
    const label = networkType === 'wifi' ? 'Wi-Fi RSSI' : 'Cellular RSRP';
    const sampleBars = sessionRows(state, location.id).map((row) => {
      const value = row[networkType][state.networkIndex];
      return Number.isFinite(value) ? `<span style="background:${color(value, networkType)}" title="${value} dBm"></span>` : '';
    }).join('');
    return `
      <div>${label}
        <strong>${signal === null ? '—' : Math.round(signal)} <small>dBm</small></strong>
        <small>${signal === null ? 'No samples' : status(signal, networkType)}</small>
        <div class="mini">${sampleBars}</div>
      </div>`;
  }

  function renderSelectedLocation() {
    const location = state.locations.find((item) => item.id === state.selectedLocationId);
    select('#location-detail').innerHTML = `
      <small>SELECTED LOCATION</small><h2>${escapeHtml(location.name)}</h2>
      <div class="detail-grid">${(state.measuredMode
        ? (state.layer === 'both' ? ['wifi', 'cellular'] : [state.layer])
        : ['wifi', 'cellular']).map((type) => networkDetail(location, type)).join('')}</div>
      <small>${state.measuredMode ? `GPS ${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}` : `Image position ${(location.x * 100).toFixed(1)}%, ${(location.y * 100).toFixed(1)}% · survey position`}</small>
      <div class="controls"><button id="rename">Rename</button><button id="delete-location">Remove</button></div>`;

    select('#rename').onclick = () => {
      const name = prompt('Location name', location.name)?.trim();
      if (!name || name.length > 100) return;
      location.name = name;
      saveWorkspace(state);
      onWorkspaceChange();
    };
    select('#delete-location').onclick = () => {
      if (state.locations.length === 1) return notify('Keep at least one location.');
      // Remove dependent readings as well, avoiding orphan records in later exports.
      state.locations = state.locations.filter((item) => item.id !== location.id);
      state.rows = state.rows.filter((row) => row.locationId !== location.id);
      state.selectedLocationId = state.locations[0].id;
      saveWorkspace(state);
      onWorkspaceChange();
    };
  }

  function renderPriorities(networkType) {
    const priorities = state.locations
      .filter((location) => reading(location.id, networkType) !== null)
      .sort((first, second) => reading(first.id, networkType) - reading(second.id, networkType))
      .slice(0, 3);
    select('#priorities').innerHTML = priorities.map((location) => {
      const signal = reading(location.id, networkType);
      return `<div class="priority"><span>${escapeHtml(location.name)}</span>
        <b>${status(signal, networkType)} · ${Math.round(signal)} dBm</b></div>`;
    }).join('') || '<p>No readings available.</p>';
  }

  function render() {
    // Compare mode keeps the overview summary on Wi-Fi; both metrics remain in details.
    const networkType = state.layer === 'cellular' ? 'cellular' : 'wifi';
    const activeRows = sessionRows(state);
    renderStats(networkType, activeRows);
    renderLocations(networkType);
    renderSelectedLocation();
    renderPriorities(networkType);
  }

  function bindControls() {
    selectAll('[data-layer]').forEach((button) => {
      button.onclick = () => {
        if (state.measuredMode && button.dataset.layer !== 'wifi' && !state.cellularScenario) return notify('Cellular readings will be added from the phone logger.');
        state.layer = button.dataset.layer;
        selectAll('[data-layer]').forEach((item) => item.classList.toggle('active', item === button));
        renderNetworkOptions();
        onWorkspaceChange();
      };
    });
    select('#network').onchange = (event) => {
      state.networkIndex = Number(event.target.value);
      onWorkspaceChange();
    };
    select('#session').onchange = (event) => {
      state.session = event.target.value;
      onWorkspaceChange();
    };
    select('#search').oninput = onWorkspaceChange;
    select('#add-location').onclick = () => {
      const name = prompt('New location name')?.trim();
      if (!name || name.length > 100) return;
      if (state.measuredMode) return notify('Measured points come from the collector log. Use placement mode to reposition them.');
      if (state.locations.length >= 100) return notify('Maximum 100 survey locations.');
      const location = { id: crypto.randomUUID(), name, x: 0.5, y: 0.5 };
      state.locations.push(location);
      state.rows.push(...generate([location]));
      state.selectedLocationId = location.id;
      saveWorkspace(state);
      onWorkspaceChange();
      notify('Added. Enable placement and click the map to reposition it.');
    };
  }

  return { render, renderNetworkOptions, bindControls };
}
