# Cellular phone bridge

The NodeMCU cannot receive cellular service directly: its ESP8266 radio only uses
2.4 GHz Wi-Fi. The Samsung A25 measures Airtel cellular service and sends its actual
reading through a local Wi-Fi link to the NodeMCU. No cloud service, SIM credentials,
or home Wi-Fi password is used.

## Firmware bridge

After flashing the collector, the NodeMCU creates this WPA2 access point:

| Setting | Value |
| --- | --- |
| Wi-Fi name | `SignalLab-Cell` |
| Password | `signalmap` |
| NodeMCU address | `192.168.4.1` |
| Receiver endpoint | `POST http://192.168.4.1/cell` |

The Android sender will post standard form fields: `operator=Airtel`, `rat=LTE` or
`NR`, and a real `rsrp` in dBm. `rsrq` and `sinr` are optional.

The latest reading appears on OLED page 4. It is attached to a newly recorded Wi-Fi
scan only if it arrived within 15 seconds. A stale or missing phone reading is stored
as `null`; the firmware never invents a cellular value.

When no phone reading has arrived, page 4 may show **CELL ESTIMATE ONLY**. This is a
presentation-only Wi-Fi-derived display proxy; it is explicitly not logged or
exported as cellular telemetry.

## Android sender (next implementation)

No Android Studio is needed. Use **Termux** and **Termux:API** from the same source
(both from F-Droid, for example). Their signing keys must match for the API bridge to
work. In Termux, install the command tools once:

```sh
pkg update
pkg install termux-api jq curl
```

Copy `termux/send_cellular.sh` to the phone, then run:

```sh
chmod +x send_cellular.sh
./send_cellular.sh
```

When Termux:API asks, allow **Location** and **Phone** access. Connect the phone to
`SignalLab-Cell` first. Android may show “no internet” for this local NodeMCU network;
stay connected because the sender needs the local `192.168.4.1` route, not internet.

The script selects only the registered LTE or NR cell. LTE reports `rsrp`/`rsrq`; NR
uses Android's `ss_rsrp`/`ss_rsrq`/`ss_sinr` fields. If the phone reports no value, it
prints that fact and does not send anything.

## Faster manual fallback

If Termux is inconvenient, install **NetMonster** from Google Play. It displays the
real serving-cell LTE/NR RSRP, RSRQ and SINR supplied by Android. Connect to
`SignalLab-Cell`, open `http://192.168.4.1` in the phone browser, and enter the value
you can see in NetMonster. The NodeMCU stores the source as `manual-phone`, shows it
on OLED page 4, and uses the NodeMCU's matching GPS position on the next scan.

The website cellular layer will import these measured records after the sender and
the log parser are added.
