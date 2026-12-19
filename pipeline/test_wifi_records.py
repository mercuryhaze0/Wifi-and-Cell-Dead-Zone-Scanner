"""Synthetic fixtures test the real-data protocol; these are not field observations."""
import io
import json
from pathlib import Path
import tempfile
import unittest

from capture_wifi import receive_dump
from wifi_records import validate_record, csv_rows, geojson, load_records


def fixture():
    return {
        'schemaVersion': 1, 'kind': 'wifi-scan', 'source': 'measured',
        'id': 'test-only-1', 'session': 'unit-test', 'deviceId': 'fixture',
        'timestamp': '2026-11-04T03:00:00Z', 'gpsValid': True,
        'latitude': 28.0, 'longitude': 77.0, 'visibleApCount': 1,
        'networks': [{'ssid': 'test-only', 'bssid': '00:00:00:00:00:01', 'rssiDbm': -72, 'channel': 1}],
    }


class WifiRecordTests(unittest.TestCase):
    def test_real_schema_and_geojson_longitude_order(self):
        record = validate_record(fixture())
        self.assertEqual(geojson([record])['features'][0]['geometry']['coordinates'], [77.0, 28.0])
        self.assertEqual(list(csv_rows([record]))[0]['metric'], 'RSSI')

    def test_no_fix_no_signal_does_not_invent_values(self):
        record = fixture()
        record.update(gpsValid=False, latitude=None, longitude=None, timestamp=None,
                      visibleApCount=0, networks=[])
        validate_record(record)
        self.assertEqual(geojson([record])['features'], [])
        exported = list(csv_rows([record]))[0]
        self.assertNotIn('rssiDbm', exported)
        self.assertEqual(exported['observation'], 'no-ap-detected')

    def test_reject_demo_corrupt_coordinates_and_bad_signal(self):
        for field, value in [('source', 'hypothetical'), ('latitude', 200), ('timestamp', '2026-11-04T03:00:00')]:
            record = fixture()
            record[field] = value
            with self.assertRaises(ValueError):
                validate_record(record)
        record = fixture()
        record['networks'][0]['rssiDbm'] = float('nan')
        with self.assertRaises(ValueError):
            validate_record(record)

    def test_repeated_dump_deduplicates_stable_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'fixture.jsonl'
            path.write_text('# diagnostics\n' + (json.dumps(fixture()) + '\n') * 2)
            self.assertEqual(len(load_records(path)), 1)

    def test_incomplete_usb_dump_is_not_accepted(self):
        class FakeSerial:
            def __init__(self, lines): self.lines = iter(lines)
            def write(self, value): pass
            def readline(self): return next(self.lines)
        output = io.StringIO()
        good = FakeSerial([b'#BEGIN 1\n', json.dumps(fixture()).encode(), b'#END\n'])
        self.assertEqual(receive_dump(good, output), 1)
        broken = FakeSerial([b'#BEGIN 2\n', json.dumps(fixture()).encode(), b'#END\n'])
        with self.assertRaises(ValueError):
            receive_dump(broken, io.StringIO())


if __name__ == '__main__':
    unittest.main()
