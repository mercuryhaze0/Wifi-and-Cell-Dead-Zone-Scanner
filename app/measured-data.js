// Real collector records have their own schema. Never pass them through model.generate().
export function validateScan(record) {
  if (!record || record.schemaVersion !== 1 || record.kind !== 'wifi-scan'
    || record.source !== 'measured') throw Error('Expected a measured Wi-Fi collector record.');
  for (const field of ['id', 'session', 'deviceId']) {
    if (typeof record[field] !== 'string' || !record[field]) throw Error(`Missing ${field}.`);
  }
  if (record.timestamp !== null && (typeof record.timestamp !== 'string'
    || !/(Z|[+-]\d{2}:\d{2})$/.test(record.timestamp)
    || !Number.isFinite(Date.parse(record.timestamp)))) throw Error('Invalid UTC timestamp.');
  if (typeof record.gpsValid !== 'boolean') throw Error('Invalid GPS validity flag.');
  if (record.gpsValid) {
    if (!Number.isFinite(record.latitude) || Math.abs(record.latitude) > 90
      || !Number.isFinite(record.longitude) || Math.abs(record.longitude) > 180) {
      throw Error('Invalid GPS coordinates.');
    }
  } else if (record.latitude !== null || record.longitude !== null) {
    throw Error('Unavailable GPS must use null coordinates.');
  }
  if (!Number.isInteger(record.visibleApCount) || record.visibleApCount < 0
    || !Array.isArray(record.networks) || record.networks.length > 5
    || record.networks.length > record.visibleApCount
    || (record.visibleApCount > 0 && !record.networks.length)) throw Error('Invalid scan AP count.');
  for (const network of record.networks) {
    if (typeof network.ssid !== 'string' || typeof network.bssid !== 'string' || !network.bssid
      || !Number.isFinite(network.rssiDbm) || network.rssiDbm < -150 || network.rssiDbm > 0
      || !Number.isInteger(network.channel) || network.channel < 1 || network.channel > 14) {
      throw Error('Invalid measured access point.');
    }
  }
  return record;
}

export function parseMeasuredJsonl(text) {
  const scans = new Map();
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.trim().startsWith('#')) return;
    try {
      const scan = validateScan(JSON.parse(line));
      scans.set(scan.id, scan); // Repeated exports retain one observation per stable ID.
    } catch (error) {
      throw Error(`Line ${index + 1}: ${error.message}`);
    }
  });
  if (!scans.size) throw Error('No measured Wi-Fi scans found.');
  return [...scans.values()];
}

export function measuredGeoJson(scans) {
  return {
    type: 'FeatureCollection',
    features: scans.filter((scan) => scan.gpsValid).map((scan) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [scan.longitude, scan.latitude] },
      properties: { ...scan, latitude: undefined, longitude: undefined },
    })),
  };
}
