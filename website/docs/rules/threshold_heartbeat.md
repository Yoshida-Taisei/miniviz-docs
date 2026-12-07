---
description: Use MiniViz Rules to send Slack, Webhook, or email notifications when a sensor value crosses a threshold or when a device stops sending data (heartbeat monitoring).
---

# Monitor thresholds and device heartbeats

The Rules menu supports two rule types.

| Rule type | When it notifies |
| --- | --- |
| Threshold (value condition) | When a received value meets the condition (e.g. `temperature > 30`) |
| Device Heartbeat | When a selected device sends no data for a set time |

You can notify via Slack, Webhook, or email.

## What you need

- A project that has already received data (see the [Quick Start](../quickstart) if not)
- A notification target (Slack Incoming Webhook URL, Webhook URL, or email address)

## Create a threshold rule

1. Open the Rules menu and click **New Rule**.
2. In **Rule Type**, select "Threshold (value condition)".
3. Enter the **Event Column** (field to monitor), **Operator**, and **Threshold**.
4. Choose a **Notification Type** and enter the Webhook URL or email address.
5. Click **Test Notification** to confirm delivery, then click **Create Rule**.

<img src="/images/alert_1.png" alt="Create a rule" width="640" />

<img src="/images/alert_2.png" alt="Slack notification settings" width="640" />

A notification is sent when data that meets the condition is received.

<img src="/images/alert_3.png" alt="Notification received in Slack" width="640" />

:::info
Each rule notifies at most once every 5 minutes.
:::

## Create a heartbeat rule

1. Open the Rules menu and click **New Rule**.
2. In **Rule Type**, select "Device Heartbeat".
3. In **Device to monitor (Label Key)**, select the `label_key` of the device to monitor.
4. In **Treat as down after**, choose 10, 30, or 60 minutes.
5. Set the notification target and click **Create Rule**.

<img src="/images/heartbeat_1.png" alt="Create a heartbeat rule" width="640" />

Each rule card shows the device status as "Receiving" or "No data".

When data stops, you receive a notification like this (Slack example). It includes the target `label_key` and the last time data was received.

<img src="/images/heartbeat_2.png" alt="Heartbeat notification received in Slack" width="640" />

### Notification timing

- Once the set time has passed since the last received data, MiniViz notifies you once. It does not repeat while the device stays down.
- Checks run every 5 minutes, so notifications are not instant. They can arrive up to about 5 minutes after the set time.
- When data resumes, the status returns to "Receiving" (no recovery notification is sent). If data stops again, you are notified again.

Example: with a 10-minute setting and the last data received at 9:09, the deadline is 9:19. The notification arrives with the 9:20 check.

:::tip
Choose a time well above the device's send interval. For a device that sends every 15 minutes, choose 30 minutes or more.
:::

:::caution
- A `label_key` that has never sent data is not notified.
- Data that was not stored (for example, rejected by the send interval limit with 429) is treated as not received.
:::

## Rule limits

The rule limit counts threshold and heartbeat rules together: up to 1 on the Free plan and up to 5 on the Pro plan.
