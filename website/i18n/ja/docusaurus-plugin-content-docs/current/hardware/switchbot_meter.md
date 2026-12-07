---
description: SwitchBot 防水温湿度計の温湿度と電池残量を Raspberry Pi の BLE から取得して MiniViz に送り、柔軟に可視化/グラフ化する手順です。
---

# SwitchBot 防水温湿度計のデータを保存・可視化/グラフ化する（MiniViz / Raspberry Pi）

このページでは、SwitchBot 防水温湿度計（IP65）の温湿度と電池残量を Raspberry Pi の BLE で読み取り、MiniViz に送って可視化/グラフ化する方法を紹介します。
CO2 も取りたい場合は [SwitchBot CO2 センサーと連携する](./switchbot_co2) を参照してください。

<img src="/images/swbot_meter/swbot_meter_product.png" alt="SwitchBot 防水温湿度計" width="640" />

## ここで行うこと

SwitchBot 防水温湿度計の温湿度と電池残量を MiniViz に送信し、データベースに保存してグラフを作成します。
SwitchBot アプリでも値は確認できますが、MiniViz に送ることで、複数センサーの比較や長期間の保存、Webhook などの自動化に使いやすくなります。

:::info
SwitchBot の API からは温湿度のリアルタイム値を取得できないため、BLE のアドバタイズ（ビーコン電波）から読み取ります。
**ペアリングや接続は不要**で、センサーが定期的に発信している電波を受信するだけです。
:::

## 活用イメージ

- 室温・湿度の長期グラフ（エアコンや加湿器の効果確認）
- 屋外・ベランダ・園芸の環境監視（IP65 の防水仕様）
- 電池残量の監視（切れる前に交換）
- 温湿度をトリガーにした Webhook 連携や家電の制御

## 必要なもの

- Raspberry Pi（Raspberry Pi 3 B+ / Zero 2 W など、BLE が使えるもの）
- [SwitchBot 防水温湿度計（IP65）](https://link.amazon/B0g3bR8gF)
- MiniViz のプロジェクト ID とトークン

## 取得できる値と生データの並び

防水温湿度計は、BLE アドバタイズの manufacturer data に値を載せています。実機で確認したデータは次の形でした。

```text
aabbccddeeff 600e 0392 b000
└── 先頭6バイト ─┘ └─ 残り6バイト（温湿度）─┘
```

- manufacturer data のカンパニーコードは `0x0969`（SwitchBot）
- 先頭 6 バイトがそのままデバイス ID（例: `AABBCCDDEEFF`）
- 温湿度は残り 6 バイトの中の次の位置に入っています
  - 3 バイト目（下位 4bit）: 温度の小数第 1 位
  - 4 バイト目: 最上位 bit（`0x80`）が立っていれば**プラス**、立っていなければマイナス。下位 7bit が温度の整数部
  - 5 バイト目（下位 7bit）: 湿度（%）

:::caution
温度の符号は一般的な符号付き整数とは**逆**です。`0x80` が立っているとプラスです。
一般的な `int8` として読むと、18.3℃ が -18.3℃ になります。
:::

:::info
同じ SwitchBot の温湿度計シリーズでも、機種によって生データの並びが違う可能性があります。
別モデルで試す場合は、まず手順 1 で `rest_hex` と温湿度が正しく出るか確認してください。
:::

電池残量は manufacturer data ではなく、service data（UUID `0xFD3D`）の末尾 1 バイト（`& 0x7F`）に入ります。
`0x64` なら 100% です。

:::info
同じ `0x0969` を使う機器が近くに複数ある場合（CO2 センサーなど）、デバイス ID で絞り込まないと別の機器の値が混ざります。
手順 1 で取得した ID をスクリプトに設定してください。
:::

## MiniViz のプロジェクト ID とトークンを取得

プロジェクト ID とトークンを取得します。プロジェクトを作成し、プロジェクト詳細画面から確認してください。詳細は[クイックスタート](../quickstart)を参照してください。

## 手順

1. BLE アドバタイズを受信して温湿度計のデバイス ID を取得
2. MiniViz にデータを送信するスクリプトを作成
3. Raspberry Pi でスクリプトを常時稼働
4. MiniViz でデータベースとグラフを確認

## 1. BLE アドバタイズを受信してデバイス ID を取得

まずは温湿度計のデバイス ID を取得します。ローカル PC（Mac / Linux）で以下のスクリプトを実行し、近くにある温湿度計の電波を確認します。

```python
import asyncio
import json

from bleak import BleakScanner

SWITCHBOT_MFR_ID = 0x0969
SCAN_SECONDS = 30


def decode(rest: bytes):
    """manufacturer data の先頭6バイトより後ろを温湿度として読む"""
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

実行例です。ここで `"device_id"` の値を控えておいてください（下の例はダミー値です）。

```bash
python3 switchbot_meter_receive_sample.py
```

```json
{"address": "AA:BB:CC:DD:EE:FF", "device_id": "AABBCCDDEEFF", "temperature_c": 18.3, "humidity": 48, "rest_hex": "600e0392b000", "rssi": -44}
```

:::tip
`temperature_c` が `None` になる場合は、`rest_hex` が 6 バイトかどうかを見てください。
CO2 センサー（Meter Pro CO2）は残りが 10 バイトで、CO2 はその後半に入っています。
CO2 の取り方は [SwitchBot CO2 センサーと連携する](./switchbot_co2) にまとめています。
:::

## 2. MiniViz へデータを送信する

### 設定項目

スクリプト内の設定値を入力してください。

```python
# ===== ユーザー設定 =====
MINIVIZ_API_URL = "https://api.miniviz.net"
MINIVIZ_PROJECT_ID = "PROJECT_ID"  # MiniViz のプロジェクト ID
MINIVIZ_TOKEN = "PROJECT_TOKEN"    # トークン

# MiniViz 上で表示されるラベル（設置場所やデバイス名）
LABEL_KEY = "switchbot_meter"

# Free は 60 秒、Pro は 15 秒が目安（この例では 60 秒）
SEND_INTERVAL_SECONDS = 60

# SwitchBot BLE
SWITCHBOT_MFR_ID = 0x0969
TARGET_DEVICE_ID = "TARGET_DEVICE_ID"  # 手順 1 で取得したデバイス ID
# ===== ここまで =====
```

### 送信スクリプト

```python
"""
SwitchBot 温湿度計の BLE アドバタイズから温湿度と電池残量を読み、
MiniViz に POST する。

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

# ===== ユーザー設定 =====
MINIVIZ_API_URL = "https://api.miniviz.net"
MINIVIZ_PROJECT_ID = "PROJECT_ID"
MINIVIZ_TOKEN = "PROJECT_TOKEN"
LABEL_KEY = "switchbot_meter"
SEND_INTERVAL_SECONDS = 60

SWITCHBOT_MFR_ID = 0x0969
TARGET_DEVICE_ID = "TARGET_DEVICE_ID"
# ===== ここまで =====

FD3D_UUID = "0000fd3d-0000-1000-8000-00805f9b34fb"


def decode_meter(rest: bytes) -> Optional[dict]:
    """温湿度計の温湿度。CO2 は持たない。"""
    if len(rest) < 5:
        return None

    # rest[2]=小数(下位4bit), rest[3]=符号(0x80でプラス)+整数, rest[4]=湿度(下位7bit)
    b3, b4, b5 = rest[2], rest[3], rest[4]
    temperature = (1 if b4 & 0x80 else -1) * ((b4 & 0x7F) + (b3 & 0x0F) / 10.0)

    return {"temperature_c": round(temperature, 1), "humidity": b5 & 0x7F}


async def read_once() -> dict:
    """アドバタイズを 1 回分読み取る（最大 30 秒待つ）"""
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

        # 電池は service data 側。単発のパケットでは乗らないことがある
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
            "BLE アドバタイズが見つかりません。センサーに近づくか、ボタンを押して起こしてください。"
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
    # 任意項目（payload は 8 キーまで）
    if reading["battery"] is not None:
        payload["battery"] = reading["battery"]
    if reading["rssi"] is not None:
        payload["rssi"] = reading["rssi"]

    body = {"timestamp": timestamp_ms, "label_key": LABEL_KEY, "payload": payload}

    r = requests.post(url, headers=headers, json=body, timeout=20)
    if r.status_code == 429:
        retry_after = int(r.headers.get("Retry-After", "60"))
        raise RuntimeError(f"MiniViz のレート制限 (429)。Retry-After={retry_after}")
    r.raise_for_status()
    print(r.json())


def main() -> None:
    print("BLE -> MiniViz 送信を開始します (Ctrl+C で停止)")
    while True:
        try:
            reading = asyncio.run(read_once())
            print(json.dumps(reading, ensure_ascii=False))
            post_to_miniviz(reading)
            time.sleep(SEND_INTERVAL_SECONDS)
        except KeyboardInterrupt:
            print("停止しました。")
            return
        except Exception as e:
            print(f"[ERROR] {e}")
            time.sleep(10)


if __name__ == "__main__":
    main()
```

:::info
`battery` は送れたり送れなかったりします。アプリ側で必須にせず、届いたときだけ記録する前提にしてください。
:::

## 3. Raspberry Pi で常時稼働させる

Raspberry Pi の再起動後も自動で動くように、systemd のサービスとして登録します。

### 1. スクリプトを配置する

```bash
sudo mkdir -p /opt/miniviz
sudo nano /opt/miniviz/miniviz_raspi_switchbot_meter.py
sudo chmod +x /opt/miniviz/miniviz_raspi_switchbot_meter.py
```

### 2. Python ライブラリをインストールする

```bash
sudo pip3 install bleak requests --break-system-packages
```

### 3. systemd のユニットを作成する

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

### 4. 起動する

```bash
sudo systemctl daemon-reload
sudo systemctl enable miniviz-meter
sudo systemctl start miniviz-meter
```

ログは以下で確認できます。

```bash
journalctl -u miniviz-meter -f
```

## 4. データとグラフを確認する

### データベースを確認する

`Database` メニューから、データが保存されていることを確認できます。CSV でのエクスポートも可能です。

主に保存される項目は次のとおりです。

- 温度
- 湿度
- 電池残量
- RSSI

### グラフ化する

MiniViz ではレイアウトを自由に組み立ててグラフを作成できます。

## よくあるエラー

### 値が送られない / ずっと `[ERROR] BLE アドバタイズが見つかりません`

- `TARGET_DEVICE_ID` が手順 1 の値と一致しているか（大文字・ハイフン無しの 12 桁）
- センサーが届く距離にあるか（RSSI が -80 より悪いと取りこぼしやすい）
- Raspberry Pi 側で `bluetoothctl power on` が実行されているか

### 温度が -18.3℃ のように符号が反転する

温度の符号ビットが一般的な符号付き整数と逆です。`rest[3]` の `0x80` が立っているときにプラスとして扱ってください。

### CO2 センサーの値と混ざる

同じ `0x0969` の機器が複数あると、デバイス ID で絞っていない側の値が混ざります。`TARGET_DEVICE_ID` を必ず設定してください。

### 429 が返る

送信間隔を空けてください。Free プランは 60 秒に 1 回程度が目安です。
