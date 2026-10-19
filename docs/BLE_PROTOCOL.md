# FleetSync provisioning protocol v1

This is a new FleetSync firmware contract, not compatibility with stock ESP32 firmware or Espressif's provisioning protocol. The Flutter transport and encrypted codec are implemented. Firmware implementing this contract and physical BLE interoperability are still pending.

## GATT

| Item | UUID | Properties |
| --- | --- | --- |
| Service | 8b5d0001-7d6e-4b8d-9c18-2f9a8d0e4b10 | Advertised in setup mode |
| Input | 8b5d0002-7d6e-4b8d-9c18-2f9a8d0e4b10 | Write with response |
| Output | 8b5d0003-7d6e-4b8d-9c18-2f9a8d0e4b10 | Notify and read |

The phone scans for this service for 12 seconds, connects with a timeout, subscribes to output, then writes input in sequential chunks of at most 20 bytes. Bytes are concatenated until LF (`0x0a`). The complete frame is a UTF-8 JSON encryption envelope followed by LF; it must not exceed 8,192 bytes. Firmware must discard incomplete frames on disconnect and bound its input buffer. Notify responses may be fragmented; output reads must return the complete last response as a recovery path if notifications were missed.

## Encryption envelope

Each physical device has a unique random 32-byte setup key provisioned into firmware and printed as 64 hexadecimal characters on a secure label. The user enters that key on the phone. It is never sent over BLE. Do not use a shared production key.

AES-256-GCM, random 12-byte nonce for every request/response, 16-byte authentication tag. Additional authenticated data is the exact UTF-8 string `fleetsync-provisioning-v1`.

```json
{ "v": 1, "nonce": "<base64>", "ciphertext": "<base64>", "mac": "<base64>" }
```

Request plaintext:

```json
{
  "request_id": "<UUID>",
  "device_id": "<registered UUID>",
  "token": "<one-time backend device token>",
  "api_url": "https://api.example.com",
  "ssid": "My Wi-Fi",
  "password": "<Wi-Fi password>"
}
```

Authenticated response plaintext: `{ "request_id": "<matching UUID>", "status": "accepted" }`, or status `error`. Use a fresh response nonce. The phone rejects tampering, wrong keys, and unmatched request IDs. Firmware must reject replays by retaining recently handled request IDs/nonces and only accept setup during a physical, time-limited setup mode. Never log keys, device tokens, Wi-Fi passwords, or plaintext payloads. Persist Wi-Fi/device credentials using the platform's protected storage.

An accepted response means credentials were validated and saved, not that Wi-Fi or backend connectivity succeeded. The app subsequently waits up to 60 seconds for the backend device to report online. Firmware must join Wi-Fi, validate the API TLS certificate, and publish telemetry using the device token. The phone and ESP32 both need access to the supplied API origin.

## Recovery and limits

The app retains a successful backend registration in memory on BLE failure so retry reuses the same device/token. It displays recovery credentials and warns before leaving. If the initial create HTTP response is lost, registration is ambiguous: check the dashboard for an orphan before retrying. No token rotation/recovery API exists yet. App termination or session expiry clears in-memory credentials.

BLE response timeout is 25 seconds with a read fallback. Connection and write operations have their own timeouts. Setup currently supports password-protected Wi-Fi, with SSIDs up to 32 UTF-8 bytes and passwords 8–63 characters. Open networks, enterprise Wi-Fi, QR capture, firmware OTA, secure-element storage, and an ESP32 firmware implementation are outside this increment.

Unit tests verify encryption/decryption, fresh nonces, tamper/wrong-key rejection, and chunk reassembly. These tests do not establish hardware or firmware security certification.
