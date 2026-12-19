"""Download measured JSONL over USB without erasing records on the ESP8266.

Close Arduino Serial Monitor first. Run with --port COMx --output output/wifi.jsonl.
Requires only pyserial for the USB transport; JSON export/validation is otherwise stdlib.
"""
import argparse
import json
from pathlib import Path
import time

from wifi_records import validate_record


def stop_and_wait(connection, timeout=25):
    """STOP lets an already active asynchronous scan finish and commit once."""
    deadline = time.monotonic() + timeout
    next_status = 0
    connection.write(b'STOP\n')
    while time.monotonic() < deadline:
        if time.monotonic() >= next_status:
            connection.write(b'STATUS\n')
            next_status = time.monotonic() + 1
        line = connection.readline().decode('utf-8', errors='replace').strip()
        if line.startswith('# STATUS') and 'recording=no' in line and 'scan=idle' in line:
            return
    raise TimeoutError('No idle collector response. Check firmware, port and USB baud.')


def receive_dump(connection, stream, timeout=60):
    expected = None
    record_count = 0
    seen_ids = set()
    deadline = time.monotonic() + timeout
    connection.write(b'DUMP\n')
    while time.monotonic() < deadline:
        line = connection.readline().decode('utf-8', errors='strict').strip()
        if not line:
            continue
        if line.startswith('#BEGIN '):
            expected = int(line.split()[1])
        elif line == '#END':
            if expected is None or record_count != expected:
                raise ValueError(f'Incomplete download: expected {expected}, received {record_count}')
            return record_count
        elif line.startswith('{') and expected is not None:
            record = validate_record(json.loads(line))
            if record['id'] in seen_ids:
                raise ValueError('Duplicate record ID in download')
            seen_ids.add(record['id'])
            stream.write(json.dumps(record, ensure_ascii=True) + '\n')
            stream.flush()
            record_count += 1
            # A larger dump may legitimately take longer than one minute in total.
            deadline = time.monotonic() + timeout
        elif 'ERROR' in line or 'No mounted filesystem' in line:
            raise RuntimeError(line)
    raise TimeoutError('USB dump did not finish. Partial file retained; board logs remain intact.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', required=True, help='Confirmed board port, e.g. COM8')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    try:
        import serial
    except ImportError:
        parser.error('Install USB transport: python -m pip install -r pipeline/requirements-hardware.txt')

    partial = args.output.with_suffix(args.output.suffix + '.partial')
    if args.output.exists() or partial.exists():
        parser.error('Output or .partial file already exists. Choose a new name to preserve it.')
    args.output.parent.mkdir(parents=True, exist_ok=True)

    # Set control-line states before opening to reduce reset pulses on NodeMCU boards.
    # Some USB drivers can still reset the board; status polling tolerates startup.
    connection = serial.Serial(port=None, baudrate=115200, timeout=0.5, write_timeout=2)
    connection.dtr = False
    connection.rts = False
    connection.port = args.port
    try:
        connection.open()
        stop_and_wait(connection)
        with partial.open('x', encoding='utf-8', newline='\n') as stream:
            count = receive_dump(connection, stream)
        partial.rename(args.output)
        print(f'Downloaded {count} measured records to {args.output}. Board logs were not erased.')
    finally:
        connection.close()


if __name__ == '__main__':
    main()
