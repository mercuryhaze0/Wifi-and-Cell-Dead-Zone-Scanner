"""Export real collector JSONL to CSV and GPS GeoJSON. No third-party packages required."""
import argparse
import csv
import json
from pathlib import Path

from wifi_records import CSV_FIELDS, csv_rows, geojson, load_records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('--csv', type=Path, required=True, dest='csv_path')
    parser.add_argument('--geojson', type=Path, required=True, dest='geojson_path')
    args = parser.parse_args()
    for destination in [args.csv_path, args.geojson_path]:
        if destination.exists():
            parser.error(f'{destination} already exists; choose a new name')
        if destination.resolve() == args.input.resolve():
            parser.error('Output cannot replace input')
    records = load_records(args.input)
    if not records:
        parser.error('No measured records found')
    points = geojson(records)
    args.csv_path.parent.mkdir(parents=True, exist_ok=True)
    args.geojson_path.parent.mkdir(parents=True, exist_ok=True)
    with args.csv_path.open('x', newline='', encoding='utf-8') as stream:
        writer = csv.DictWriter(stream, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(csv_rows(records))
    with args.geojson_path.open('x', encoding='utf-8') as stream:
        json.dump(points, stream, indent=2)
    print(f'{len(records)} unique measured scans, {len(points["features"])} GPS points. '
          f'{len(records)-len(points["features"])} unlocated scans retained in CSV.')


if __name__ == '__main__':
    main()
