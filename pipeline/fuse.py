"""Fuse normalized CSV logs without third-party dependencies. See README for schema."""
import argparse
import csv
from datetime import datetime

def stamp(value):
    result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if result.tzinfo is None:
        raise ValueError('Timestamp requires an explicit UTC offset')
    return result.timestamp()

def fuse(wifi, cellular, tolerance):
    if tolerance < 0:
        raise ValueError('Tolerance must be nonnegative')
    results = []
    for w in wifi:
        wt = stamp(w['timestamp'])
        choices = [(abs(stamp(c['timestamp'])-wt), stamp(c['timestamp']), c) for c in cellular
                   if c['locationId'] == w['locationId'] and c['session'] == w['session']]
        choices.sort(key=lambda item: (item[0], item[1]))
        match = choices[0] if choices and choices[0][0] <= tolerance else None
        results.append({**{'wifi_'+k: v for k, v in w.items()},
                        'cell_timestamp': match[2]['timestamp'] if match else '',
                        'cell_signal_dbm': match[2]['signal_dbm'] if match else '',
                        'cell_metric': match[2]['metric'] if match else '',
                        'cell_source': match[2]['source'] if match else '',
                        'delta_seconds': round(match[0], 6) if match else '',
                        'matched': bool(match)})
    return results

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('wifi_csv')
    parser.add_argument('cellular_csv')
    parser.add_argument('--tolerance', type=float, default=3)
    parser.add_argument('--output', default='fused.csv')
    args = parser.parse_args()
    def read(file):
        with open(file, newline='', encoding='utf-8-sig') as stream:
            return list(csv.DictReader(stream))
    rows = fuse(read(args.wifi_csv), read(args.cellular_csv), args.tolerance)
    if not rows:
        parser.error('Wi-Fi input is empty')
    with open(args.output, 'w', newline='', encoding='utf-8') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(f'{sum(r["matched"] for r in rows)}/{len(rows)} rows matched. Output: {args.output}')
