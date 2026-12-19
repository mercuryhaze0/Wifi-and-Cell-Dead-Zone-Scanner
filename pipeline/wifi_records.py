"""Measured Wi-Fi schema and exports, deliberately separate from the demo importer."""
from datetime import datetime
import json
import math


def finite_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def validate_record(record):
    if (not isinstance(record, dict) or record.get('schemaVersion') != 1
            or record.get('kind') != 'wifi-scan' or record.get('source') != 'measured'):
        raise ValueError('Expected version-1 measured wifi-scan record')
    for key in ('id', 'session', 'deviceId'):
        if not isinstance(record.get(key), str) or not record[key]:
            raise ValueError(f'Missing {key}')
    timestamp = record.get('timestamp')
    if timestamp is not None:
        if not isinstance(timestamp, str):
            raise ValueError('Timestamp must be ISO8601 or null')
        instant = datetime.fromisoformat(timestamp.replace('Z', '+00:00'))
        if instant.tzinfo is None:
            raise ValueError('Timestamp needs a UTC offset')

    if not isinstance(record.get('gpsValid'), bool):
        raise ValueError('gpsValid must be boolean')
    latitude, longitude = record.get('latitude'), record.get('longitude')
    if record['gpsValid']:
        if (not finite_number(latitude) or not -90 <= latitude <= 90
                or not finite_number(longitude) or not -180 <= longitude <= 180):
            raise ValueError('Invalid GPS position')
    elif latitude is not None or longitude is not None:
        raise ValueError('Unavailable GPS must have null coordinates')

    visible = record.get('visibleApCount')
    networks = record.get('networks')
    if not isinstance(visible, int) or isinstance(visible, bool) or visible < 0:
        raise ValueError('Invalid visible AP count')
    if not isinstance(networks, list) or len(networks) > 5 or len(networks) > visible:
        raise ValueError('Invalid top-AP list')
    for network in networks:
        if (not isinstance(network, dict) or not isinstance(network.get('ssid'), str)
                or not isinstance(network.get('bssid'), str) or not network['bssid']
                or not finite_number(network.get('rssiDbm')) or not -150 <= network['rssiDbm'] <= 0
                or not isinstance(network.get('channel'), int) or not 1 <= network['channel'] <= 14):
            raise ValueError('Invalid measured AP')
    if visible > 0 and not networks:
        raise ValueError('Visible APs need at least one stored result')
    return record


def load_records(path):
    records = []
    seen_ids = set()
    with open(path, encoding='utf-8-sig') as stream:
        for line_number, line in enumerate(stream, 1):
            # Arduino Serial Monitor output may include prefixed diagnostics.
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            try:
                record = validate_record(json.loads(line))
            except (ValueError, TypeError) as error:
                raise ValueError(f'Line {line_number}: {error}') from error
            if record['id'] in seen_ids:
                continue  # Combining repeated USB dumps must not double-count a survey.
            seen_ids.add(record['id'])
            records.append(record)
    return records


CSV_FIELDS = [
    'id', 'session', 'timestamp', 'deviceId', 'latitude', 'longitude', 'gpsValid', 'gpsAgeMs',
    'satellites', 'hdop', 'visibleApCount', 'ssid', 'bssid', 'rssiDbm', 'channel', 'metric',
    'marked', 'source', 'observation',
]


def csv_rows(records):
    for record in records:
        base = {key: record.get(key) for key in CSV_FIELDS if key in record}
        base['metric'] = 'RSSI'
        # Preserve zero-AP observations without fabricating -100 dBm measurements.
        if not record['networks']:
            yield {**base, 'observation': 'no-ap-detected'}
        for network in record['networks']:
            yield {**base, **{key: network[key] for key in ('ssid', 'bssid', 'rssiDbm', 'channel')},
                   'observation': 'ap-detected'}


def geojson(records):
    features = []
    for record in records:
        if not record['gpsValid']:
            continue
        strongest = max(record['networks'], key=lambda network: network['rssiDbm'], default=None)
        features.append({
            'type': 'Feature',
            'geometry': {'type': 'Point', 'coordinates': [record['longitude'], record['latitude']]},
            'properties': {
                'id': record['id'], 'session': record['session'], 'timestamp': record['timestamp'],
                'source': 'measured', 'visibleApCount': record['visibleApCount'],
                'strongestRssiDbm': strongest['rssiDbm'] if strongest else None,
                'strongestBssid': strongest['bssid'] if strongest else None,
                'hdop': record.get('hdop'), 'marked': record.get('marked', False),
                'networks': record['networks'],
            },
        })
    return {'type': 'FeatureCollection', 'features': features}
