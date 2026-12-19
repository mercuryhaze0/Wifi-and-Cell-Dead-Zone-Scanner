import { CAMPUS, mapSize, imageDistance } from './campus.js';
import { NETWORKS, color, clamp } from './model.js';
import { sessionRows, locationReading, saveWorkspace } from './state.js';
import { select, selectAll, escapeHtml, notify } from './dom.js';

const HEAT_SURFACE_WIDTH = 200;
// A compact kernel stops a few GPS points from colouring unsurveyed campus ground.
const HEAT_RADIUS = 0.052;
const DISTANCE_SMOOTHING = 0.0005;

/** Owns image loading and canvas drawing. Application data stays in shared state. */
export function createMapRenderer(state, onWorkspaceChange) {
  let backgroundImage = null;
  let customImageUrl = null;

  function drawHeatSurface(context, width, height, networkType) {
    const locationId = select('#focus-location').checked ? state.selectedLocationId : undefined;
    const samples = sessionRows(state, locationId)
      .filter((sample) => Number.isFinite(sample.x) && Number.isFinite(sample.y));
    if (!samples.length) return;

    // Calculate on a smaller canvas, then scale up. This avoids recalculating every
    // full-resolution image pixel while preserving the satellite image's proportions.
    const surface = document.createElement('canvas');
    surface.width = HEAT_SURFACE_WIDTH;
    surface.height = Math.max(1, Math.round(surface.width * height / width));
    const surfaceContext = surface.getContext('2d');
    const pixels = surfaceContext.createImageData(surface.width, surface.height);

    for (let y = 0; y < surface.height; y++) {
      for (let x = 0; x < surface.width; x++) {
        let weightedSignal = 0;
        let totalWeight = 0;
        let nearestDistance = 1;

        for (const sample of samples) {
          const distance = imageDistance(x / surface.width, y / surface.height, sample, width, height);
          // Inverse-distance weighting: nearby samples contribute more. The small
          // smoothing term prevents division by zero exactly at a sample position.
          const weight = 1 / (distance * distance + DISTANCE_SMOOTHING);
          const value = sample[networkType]?.[state.networkIndex];
          if (!Number.isFinite(value)) continue;
          weightedSignal += value * weight;
          totalWeight += weight;
          nearestDistance = Math.min(nearestDistance, distance);
        }

        if (!totalWeight) continue;
        const signalColor = color(weightedSignal / totalWeight, networkType);
        const pixelIndex = (y * surface.width + x) * 4;
        pixels.data[pixelIndex] = parseInt(signalColor.slice(1, 3), 16);
        pixels.data[pixelIndex + 1] = parseInt(signalColor.slice(3, 5), 16);
        pixels.data[pixelIndex + 2] = parseInt(signalColor.slice(5, 7), 16);
        // Fade out distant areas rather than suggesting coverage everywhere.
        pixels.data[pixelIndex + 3] = nearestDistance < HEAT_RADIUS
          ? 105 * (1 - nearestDistance / 0.18) : 0;
      }
    }
    surfaceContext.putImageData(pixels, 0, 0);
    context.drawImage(surface, 0, 0, width, height);
  }

  function drawLocationPins(context, width, height, networkType) {
    state.locations.forEach((location, index) => {
      const signal = locationReading(state, location.id, networkType);
      const x = location.x * width;
      const y = location.y * height;
      const radius = location.id === state.selectedLocationId ? 17 : 13;

      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = signal === null ? '#9aa49d' : color(signal, networkType);
      context.fill();
      context.strokeStyle = 'white';
      context.lineWidth = 3;
      context.stroke();
      context.fillStyle = 'white';
      context.font = 'bold 12px Segoe UI';
      context.textAlign = 'center';
      context.fillText(index + 1, x, y + 4);

      if (!state.measuredMode) {
        context.font = '12px Segoe UI';
        context.fillStyle = '#183a29';
        context.strokeStyle = '#ffffffdd';
        context.lineWidth = 4;
        context.strokeText(location.name, x, y + 33);
        context.fillText(location.name, x, y + 33);
      }
    });
  }

  function handleMapClick(event, canvas) {
    const bounds = canvas.getBoundingClientRect();
    // Pointer coordinates are CSS pixels; stored positions are normalized image coordinates.
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;

    if (select('#place-mode').checked) {
      const location = state.locations.find((item) => item.id === state.selectedLocationId);
      const offsetX = x - location.x;
      const offsetY = y - location.y;
      location.x = x;
      location.y = y;
      // Keep each location's sample cluster aligned when its anchor pin is moved.
      state.rows.filter((row) => row.locationId === location.id).forEach((row) => {
        row.x = clamp(row.x + offsetX, 0, 1);
        row.y = clamp(row.y + offsetY, 0, 1);
      });
      saveWorkspace(state);
      onWorkspaceChange();
      notify('Location and its sample cluster moved.');
      return;
    }

    const distanceTo = (location) => Math.hypot(location.x - x, location.y - y);
    const nearest = state.locations.toSorted((first, second) => distanceTo(first) - distanceTo(second))[0];
    if (distanceTo(nearest) < 0.09) {
      state.selectedLocationId = nearest.id;
      onWorkspaceChange();
    }
  }

  function paintCanvas(canvas, networkType) {
    const { width, height } = mapSize(backgroundImage);
    canvas.width = width;
    canvas.height = height;
    canvas.style.aspectRatio = `${width} / ${height}`;
    const context = canvas.getContext('2d');

    if (backgroundImage) context.drawImage(backgroundImage, 0, 0, width, height);
    else drawSchematic(context, width, height);

    if (select('#show-heat').checked) drawHeatSurface(context, width, height, networkType);
    drawLocationPins(context, width, height, networkType);

    // Identify the data source on exports without inventing a field location.
    context.fillStyle = '#ffffffdf';
    context.fillRect(width - 302, height - 32, 302, 32);
    context.fillStyle = '#635f45';
    context.textAlign = 'right';
    context.font = '11px Segoe UI';
    const metric = networkType === 'wifi' ? 'Wi-Fi RSSI' : 'Cellular RSRP';
    const source = state.measuredMode
      ? (networkType === 'cellular' ? 'CELLULAR PREVIEW' : 'MEASURED WI-FI · GPS-CALIBRATED POSITIONS')
      : 'SURVEY WORKSPACE';
    context.fillText(`${source} · ${metric}`, width - 12, height - 12);
    canvas.onclick = (event) => handleMapClick(event, canvas);
  }

  function render() {
    const layers = state.layer === 'both' ? ['wifi', 'cellular'] : [state.layer];
    select('#maps').innerHTML = layers.map((networkType) => {
      const label = networkType === 'wifi' ? 'Wi-Fi' : 'Cellular';
      const networkName = state.measuredMode
        ? (networkType === 'wifi' ? state.wifiNetworks[state.networkIndex] : state.cellularNetworks[state.networkIndex])
        : NETWORKS[networkType][state.networkIndex];
      return `
        <div class="map-wrap">
          <span class="map-label">${label} · ${escapeHtml(networkName)}</span>
          <canvas data-type="${networkType}"
            aria-label="${networkType} campus coverage map. Select locations in the adjacent list."></canvas>
        </div>`;
    }).join('');
    selectAll('#maps canvas').forEach((canvas) => paintCanvas(canvas, canvas.dataset.type));
  }

  function replaceImage(image, objectUrl = null) {
    // Release temporary upload URLs when restoring the bundled image or replacing an upload.
    if (customImageUrl) URL.revokeObjectURL(customImageUrl);
    backgroundImage = image;
    customImageUrl = objectUrl;
  }

  function loadCampusImage() {
    const image = new Image();
    image.onload = () => {
      replaceImage(image);
      select('#image-status').textContent = 'Supplied SRM satellite image · bundled';
      select('#map-caption').textContent = CAMPUS.caption;
      render();
    };
    image.onerror = () => {
      notify('Campus image could not load. Showing schematic.');
      select('#image-status').textContent = 'Satellite image unavailable';
    };
    image.src = CAMPUS.image;
  }

  function uploadImage(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) return notify('Please use an image under 12 MB.');

    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (image.naturalWidth * image.naturalHeight > 16000000) {
        URL.revokeObjectURL(objectUrl);
        return notify('Use an image under 16 megapixels.');
      }
      replaceImage(image, objectUrl);
      select('#image-status').textContent = `${file.name} · session only`;
      select('#map-caption').textContent = 'Custom image · approximate image positions';
      render();
      notify('Image loaded at its original proportions. Place pins to match your campus.');
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      notify('This image could not be opened. Try PNG or JPEG.');
    };
    image.src = objectUrl;
  }

  function bindControls() {
    select('#show-heat').onchange = render;
    select('#focus-location').onchange = render;
    select('#image-upload').onchange = uploadImage;
    select('#clear-image').onclick = loadCampusImage;
  }

  return { render, bindControls, loadCampusImage };
}

/** Temporary fallback while the bundled image loads or when it is unavailable. */
function drawSchematic(context, width, height) {
  context.fillStyle = '#e6eadf';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#f8f8ee';
  context.lineWidth = 27;
  for (const y of [0.14, 0.64, 0.94]) {
    context.beginPath();
    context.moveTo(0, y * height);
    context.lineTo(width, y * height);
    context.stroke();
  }
  for (const x of [0.12, 0.55, 0.9]) {
    context.beginPath();
    context.moveTo(x * width, 0);
    context.lineTo(x * width, height);
    context.stroke();
  }
  const blocks = [
    [0.28, 0.2, 0.21, 0.2], [0.6, 0.19, 0.18, 0.15], [0.16, 0.32, 0.13, 0.2],
    [0.65, 0.43, 0.17, 0.15], [0.73, 0.7, 0.16, 0.16], [0.29, 0.7, 0.27, 0.2],
  ];
  blocks.forEach(([x, y, blockWidth, blockHeight], index) => {
    context.fillStyle = index === 5 ? '#ccd8bf' : '#c2c8b9';
    context.fillRect(x * width, y * height, blockWidth * width, blockHeight * height);
    context.strokeStyle = '#aab6a4';
    context.lineWidth = 2;
    context.strokeRect(x * width + 5, y * height + 5, blockWidth * width - 10, blockHeight * height - 10);
  });
  for (let index = 0; index < 50; index++) {
    const x = ((index * 73) % 997) / 997 * width;
    const y = ((index * 137) % 491) / 491 * height;
    context.fillStyle = '#b3c6a3';
    context.beginPath();
    context.arc(x, y, 5, 0, 7);
    context.fill();
  }
}
