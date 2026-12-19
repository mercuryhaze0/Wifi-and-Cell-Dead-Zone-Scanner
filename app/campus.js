// Geographic frame for the supplied north-up satellite image. It covers the visible
// SRM University Delhi-NCR campus extent, not just the hostel walk. Coordinates are
// WGS84 latitude/longitude; a scan is drawn only when the collector recorded a fix.
export const CAMPUS = {
  image: './assets/srm-campus-satellite.png',
  width: 1580,
  height: 647,
  caption: 'SRM campus · supplied satellite image · GPS-calibrated Wi-Fi observations',
  attribution: 'Satellite screenshot supplied by user. Wi-Fi overlays are drawn only from collector readings with GPS fixes.',
};

// The visible screenshot spans approximately 646 m east-west by 305 m north-south.
// Keep this in one place: if a future calibrated satellite tile is used, update these
// four values and all measured GPS points will reposition automatically.
export const CAMPUS_GEOREFERENCE = {
  westLongitude: 77.12695,
  eastLongitude: 77.13355,
  northLatitude: 28.92070,
  southLatitude: 28.91795,
};

export function gpsToImagePosition(latitude, longitude) {
  const frame = CAMPUS_GEOREFERENCE;
  return {
    x: (longitude - frame.westLongitude) / (frame.eastLongitude - frame.westLongitude),
    y: (frame.northLatitude - latitude) / (frame.northLatitude - frame.southLatitude),
  };
}

// Named blocks follow screenshot labels; other visible areas have provisional names.
// x/y range from 0 to 1 across the full image, not latitude/longitude.
export const CAMPUS_LOCATIONS = [
  ['University north block', 0.19, 0.28],
  ['Engineering block', 0.51, 0.62],
  ['West annex (provisional)', 0.27, 0.49],
  ['Hostel A2 / A3', 0.194, 0.695],
  ['West campus lawn', 0.306, 0.354],
  ['East block (provisional)', 0.635, 0.60],
  ['SRM Hospital', 0.742, 0.64],
  ['Sports complex', 0.883, 0.60],
].map(([name, x, y], index) => ({ id: `loc-${index + 1}`, name, x, y }));

export function mapSize(image) {
  return image
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : { width: CAMPUS.width, height: CAMPUS.height };
}

export function imageDistance(x, y, sample, width, height) {
  // Express both axes in image-width units so wide images have circular heat kernels.
  return Math.hypot(x - sample.x, (y - sample.y) * height / width);
}
