# Push notifications: implementation plan

Status: planned, not implemented or verified. Web threshold alerts were confirmed working by the user on 2026-11-01. The request to install the official backend Firebase Admin SDK was declined; Flutter dependency installation was not reached. Existing alert behavior remains unchanged.

## Firebase setup

1. Create or select a Firebase project in the Firebase console.
2. Register an Android application with package `com.fleetsync.fleetsync_mobile` (must match the existing Android application ID).
3. Configure Flutter using the official FlutterFire setup workflow. Keep generated project configuration separate from server credentials. Do not paste private keys into chat or commit them.
4. Configure server authentication using Application Default Credentials. For local Docker, use a read-only credential-file mount outside the image and set `GOOGLE_APPLICATION_CREDENTIALS` to its container path. Never put server keys in the APK, frontend, Docker build context or Git history.
5. Confirm the Firebase Cloud Messaging API is enabled and the sending identity has messaging permission in the same project.

The app still uses FleetSync's existing authentication and PostgreSQL database. Firebase is intended only for notification transport. Android devices need Google Play services. iOS additionally needs APNs credentials and Xcode capabilities; it is a separate verification step.

## Proposed architecture

- Add a numbered PostgreSQL migration for user-owned mobile registrations and a durable delivery queue.
- Enqueue notifications in the same transaction that creates a new alert episode. Sustained breaches do not enqueue additional notifications.
- A separate backend worker claims bounded batches, sends through a Firebase adapter, retries transient failures and retires invalid registrations. Provider outages must not block ingestion. Delivery is at least once; a crash after provider acceptance can cause a duplicate, so include a stable event identifier.
- Resolve recipients from authoritative device ownership. Never accept a client-supplied owner identifier. Define token rotation, account switching, expiry and sign-out revocation before enabling delivery.
- Flutter transport/native operations belong in a messaging service; registration synchronization belongs in a repository; permission and enable/disable workflows belong in a Provider-scoped view model. Views render typed state and invoke actions.
- Request permission explicitly. Handle denied permission without blocking login or live readings. Define foreground display and notification-tap behavior; recheck authenticated access when opening an alert.
- Keep delivery disabled when Firebase configuration is absent. Ordinary local builds and tests must remain usable without cloud credentials.

## Verification required

Write tests before behavior changes: one queue entry per episode, rollback atomicity, owner isolation, retries, invalid-token retirement, account switching, registration refresh, sign-out, permission denial and disposal of asynchronous work. Exercise the queue against real local PostgreSQL with a fake sending adapter, then separately verify actual Firebase delivery on the physical Android phone.

Manual acceptance: enable notifications, background the app, trigger an alert with the existing deterministic simulator, confirm delivery/tap behavior, recover and trigger a new episode, disable notifications, and verify that switching accounts does not expose the previous account's alert details. Firebase acceptance alone does not prove handset display. Record each verified layer in `PROGRESS.md`.

## Official references

- [Flutter Firebase setup](https://firebase.google.com/docs/flutter/setup)
- [Flutter Cloud Messaging setup](https://firebase.google.com/docs/cloud-messaging/flutter/get-started)
- [Sending with the Admin SDK](https://firebase.google.com/docs/cloud-messaging/send/admin-sdk)

Check the installed SDK APIs before implementation; registration APIs can differ between releases.
