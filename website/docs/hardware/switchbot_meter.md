---
description: Read temperature, humidity, and battery level from a SwitchBot Thermo-Hygrometer over Raspberry Pi BLE and send them to MiniViz for flexible visualization and charting.
---

# Save and Visualize SwitchBot Thermo-Hygrometer Data (MiniViz / Raspberry Pi)

This guide shows how to read temperature, humidity, and battery level from a SwitchBot Thermo-Hygrometer (IP65) over BLE on a Raspberry Pi, send the values to MiniViz, and build charts.
If you also want CO2, see [Integrate with SwitchBot CO2 sensor](./switchbot_co2).

<img src="/images/swbot_meter/swbot_meter_product.png" alt="SwitchBot Thermo-Hygrometer" width="640" />

## What We'll Do

Send the temperature, humidity, and battery level from a SwitchBot Thermo-Hygrometer to MiniViz, store them in the database, and build charts.
The SwitchBot app shows the same values, but sending them to MiniViz makes it easier to compare multiple sensors, keep long-term history, and trigger automations such as webhooks.

:::info
The SwitchBot API does not provide real-time temperature or humidity values, so this guide reads them from BLE advertisements (beacon packets).
**No pairing or connection is required** — you only receive the packets the sensor already broadcasts.
:::

## Example Use Cases

- Long-term charts of room temperature and humidity (to check how well an AC or humidifier works)
- Monitoring outdoor, balcony, and garden environments (IP65 waterproof rating)
- Watching battery level so you can replace it before it dies
- Using temperature or humidity as a trigger for webhooks or appliance control

## Required Items

- Raspberry Pi (such as Raspberry Pi 3 B+ or Zero 2 W) with BLE support
- [SwitchBot Thermo-Hygrometer (IP65)](https://link.amazon/B0g3bR8gF)
- MiniViz project ID and token

## Available Values and Advertisement Layout

The Thermo-Hygrometer carries its values in the manufacturer data of its BLE advertisement. Data from the real device looks like this.

```text
aabbccddeeff 600e 0392 b000
└── first 6 bytes ─┘ └─ remaining 6 bytes (temperature/humidity) ─┘
```

- The manufacturer data company code is `0x0969` (SwitchBot)
- The first 6 bytes are the device ID itself (for example `AABBCCDDEEFF`)
- Temperature and humidity sit at these positions in the remaining 6 bytes
  - 3rd byte (lower 4 bits): the first decimal digit of the temperature
  - 4th byte: when the highest bit (`0x80`) is set the temperature is **positive**, otherwise negative. The lower 7 bits are the integer part
  - 5th byte (lower 7 bits): humidity (%)

:::caution
The temperature sign is the **opposite** of a normal signed integer. When `0x80` is set, the value is positive.
Reading it as a normal `int8` turns 18.3°C into -18.3°C.
:::

:::info
Even within the SwitchBot thermo-hygrometer family, the byte layout may differ by model.
If you try another model, first check in step 1 that `rest_hex` and the values decode correctly.
:::

Battery level is not in the manufacturer data. It is the last byte of the service data (UUID `0xFD3D`), masked with `0x7F`.
`0x64` means 100%.

:::info
If several devices that use `0x0969` are nearby (a CO2 sensor, for example), values mix unless you filter by device ID.
Set the ID you get in step 1 in the script.
:::

## Get Your MiniViz Project ID and Token

Create a project, then check the project details screen to get your project ID and token. For more information, see [Quick Start](../quickstart).

## Steps

1. Receive BLE advertisements and get the device ID of the Thermo-Hygrometer
2. Create a script that sends data to MiniViz
3. Run the script continuously on Raspberry Pi
4. Check the database and charts in MiniViz

## 1. Receive BLE Advertisements and Get the Device ID

First, get the device ID of the Thermo-Hygrometer. Run the following script on a local PC (Mac / Linux) and watch for packets from the nearby sensor.

```python
import asyncio
import json

from bleak import BleakScanner

SWITCHBOT_MFR_ID = 0x0969
SCAN_SECONDS = 30


def decode(rest: bytes):
    """Read temperature/humidity from everything after the first 6 bytes"""
    if len(rest) < 5:
        return None
    b3, b4, b5 = rest[2], rest[3], rest[4]
    temperature = (1 if b4 & 0x80 else -1) * ((b4 & 0x7F) + (b3 & 0x0F) / 10.0)
    return round(temperature, 1), b5 & 0x7F


def callback(device, adv):
    raw = (adv.manufacturer_data or {}).get(SWITCHBOT_MFR_ID)
    if not raw or len(raw) < 6:
        return

    rest = raw[6:]
    decoded = decode(rest)
    print(json.dumps({
        "address": device.address,
        "device_id": raw[:6].hex().upper(),
        "temperature_c": decoded[0] if decoded else None,
        "humidity": decoded[1] if decoded else None,
        "rest_hex": rest.hex(),
        "rssi": adv.rssi,
    }, ensure_ascii=False))


async def main():
    async with BleakScanner(detection_callback=callback):
        await asyncio.sleep(SCAN_SECONDS)


asyncio.run(main())
```

Here is sample output. Save the `"device_id"` value (the example below uses dummy values).

```bash
python3 switchbot_meter_receive_sample.py
```

```json
{"address": "AA:BB:CC:DD:EE:FF", "device_id": "AABBCCDDEEFF", "temperature_c": 18.3, "humidity": 48, "rest_hex": "600e0392b000", "rssi": -44}
```

:::tip
If `temperature_c` is `None`, check whether `rest_hex` is 6 bytes.
A CO2 sensor (Meter Pro CO2) has 10 remaining bytes, and the CO2 value sits in the second half.
See [Integrate with SwitchBot CO2 sensor](./switchbot_co2) for reading CO2.
:::

## 2. Send Data to MiniViz

### Configuration

Fill in the configuration values in the script.

```python
# ===== User settings =====
MINIVIZ_API_URL = "https://api.miniviz.net"
MINIVIZ_PROJECT_ID = "PROJECT_ID"  # MiniViz project ID
MINIVIZ_TOKEN = "PROJECT_TOKEN"    # Project token

# Label key shown in MiniViz (device name, installation location, etc.)
LABEL_KEY = "switchbot_meter"

# 60 seconds for Free, 15 seconds for Pro (60 seconds in this example)
SEND_INTERVAL_SECONDS = 60

# SwitchBot BLE
SWITCHBOT_MFR_ID = 0x0969
TARGET_DEVICE_ID = "TARGET_DEVICE_ID"  # Device ID from step 1
# ===== End settings =====
```

### Sender Script

```python
"""
Read temperature, humidity, and battery level from a SwitchBot
Thermo-Hygrometer BLE advertisement and POST them to MiniViz.

Requirements:
  pip install bleak requests
"""

import asyncio
import json
import time
from datetime import datetime, timezone
from typing import Optional

import requests
from bleak import BleakScanner

# ===== User settings =====
MINIVIZ_API_URL = "https://api.miniviz.net"
MINIVIZ_PROJECT_ID = "PROJECT_ID"
MINIVIZ_TOKEN = "PROJECT_TOKEN"
LABEL_KEY = "switchbot_meter"
SEND_INTERVAL_SECONDS = 60

SWITCHBOT_MFR_ID = 0x0969
TARGET_DEVICE_ID = "TARGET_DEVICE_ID"
# ===== End settings =====

FD3D_UUID = "0000fd3d-0000-1000-8000-00805f9b34fb"


def decode_meter(rest: bytes) -> Optional[dict]:
    """Temperature/humidity of the Thermo-Hygrometer. No CO2."""
    if len(rest) < 5:
        return None

    # rest[2]=decimal (lower 4 bits), rest[3]=sign (0x80 means positive)+integer, rest[4]=humidity (lower 7 bits)
    b3, b4, b5 = rest[2], rest[3], rest[4]
    temperature = (1 if b4 & 0x80 else -1) * ((b4 & 0x7F) + (b3 & 0x0F) / 10.0)

    return {"temperature_c": round(temperature, 1), "humidity": b5 & 0x7F}


async def read_once() -> dict:
    """Read one advertisement (waits up to 30 seconds)"""
    found = None

    def callback(device, adv):
        nonlocal found
        if found is not None:
            return

        raw = (adv.manufacturer_data or {}).get(SWITCHBOT_MFR_ID)
        if not raw or len(raw) < 6:
            return
        if raw[:6].hex().upper() != TARGET_DEVICE_ID:
            return

        decoded = decode_meter(raw[6:])
        if decoded is None:
            return

        # Battery comes from the service data. It is missing from some packets
        service_data = (adv.service_data or {}).get(FD3D_UUID)
        decoded["battery"] = (service_data[-1] & 0x7F) if service_data else None
        decoded["rssi"] = adv.rssi
        found = decoded

    async with BleakScanner(detection_callback=callback):
        for _ in range(30):
            if found is not None:
                break
            await asyncio.sleep(1)

    if found is None:
        raise RuntimeError(
            "BLE advertisement not found. Move closer to the sensor or press its button to wake it."
        )
    return found


def post_to_miniviz(reading: dict) -> None:
    url = f"{MINIVIZ_API_URL}/api/project/{MINIVIZ_PROJECT_ID}"
    headers = {"Authorization": f"Bearer {MINIVIZ_TOKEN}"}
    timestamp_ms = int(datetime.now(timezone.utc).timestamp() * 1000)

    payload = {
        "temperature": reading["temperature_c"],
        "humidity": reading["humidity"],
    }
    # Optional fields (a payload allows up to 8 keys)
    if reading["battery"] is not None:
        payload["battery"] = reading["battery"]
    if reading["rssi"] is not None:
        payload["rssi"] = reading["rssi"]

    body = {"timestamp": timestamp_ms, "label_key": LABEL_KEY, "payload": payload}

    r = requests.post(url, headers=headers, json=body, timeout=20)
    if r.status_code == 429:
        retry_after = int(r.headers.get("Retry-After", "60"))
        raise RuntimeError(f"MiniViz rate limit (429). Retry-After={retry_after}")
    r.raise_for_status()
    print(r.json())


def main() -> None:
    print("Starting BLE -> MiniViz sender (Ctrl+C to stop)")
    while True:
        try:
            reading = asyncio.run(read_once())
            print(json.dumps(reading, ensure_ascii=False))
            post_to_miniviz(reading)
            time.sleep(SEND_INTERVAL_SECONDS)
        except KeyboardInterrupt:
            print("Stopped.")
            return
        except Exception as e:
            print(f"[ERROR] {e}")
            time.sleep(10)


if __name__ == "__main__":
    main()
```

:::info
`battery` is sent only sometimes. Do not make it required on the app side; record it when it arrives.
:::

## 3. Run It Continuously on Raspberry Pi

Use a systemd unit so the script starts automatically when Raspberry Pi boots.

### 1. Place the Script

```bash
sudo mkdir -p /opt/miniviz
sudo nano /opt/miniviz/miniviz_raspi_switchbot_meter.py
sudo chmod +x /opt/miniviz/miniviz_raspi_switchbot_meter.py
```

### 2. Install Python Libraries

```bash
sudo pip3 install bleak requests --break-system-packages
```

### 3. Create a systemd Unit

```bash
sudo nano /etc/systemd/system/miniviz-meter.service
```

```ini
[Unit]
Description=MiniViz SwitchBot Meter BLE Sender
After=bluetooth.target network-online.target
Wants=network-online.target

[Service]
Type=simple
User=pi
ExecStartPre=/usr/bin/bluetoothctl power on
ExecStart=/usr/bin/python3 /opt/miniviz/miniviz_raspi_switchbot_meter.py
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal

AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN
CapabilityBoundingSet=CAP_NET_RAW CAP_NET_ADMIN

[Install]
WantedBy=multi-user.target
```

### 4. Start It

```bash
sudo systemctl daemon-reload
sudo systemctl enable miniviz-meter
sudo systemctl start miniviz-meter
```

Check the logs with:

```bash
journalctl -u miniviz-meter -f
```

## 4. Check Data and Visualize

### Check the Database

From the `Database` menu, you can confirm that the data is being stored. You can also export it as CSV.

The main stored fields are:

- Temperature
- Humidity
- Battery level
- RSSI

### Visualization and Graphing

MiniViz lets you build your layout freely.

## Common errors

### No data is sent / the script keeps printing `[ERROR] BLE advertisement not found`

- Does `TARGET_DEVICE_ID` match the value from step 1 (12 uppercase hex characters, no hyphens)?
- Is the sensor within range? (RSSI worse than -80 tends to drop packets.)
- Has `bluetoothctl power on` been run on the Raspberry Pi?

### The temperature flips to -18.3°C

The temperature sign bit is the opposite of a normal signed integer. Treat `rest[3]` as positive when `0x80` is set.

### Values mix with the CO2 sensor

When several `0x0969` devices are nearby, values mix if you do not filter by device ID. Always set `TARGET_DEVICE_ID`.

### A 429 error is returned

Increase the sending interval. On the Free plan, once per 60 seconds is a good rule of thumb.
