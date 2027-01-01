# Test plan for a release candidate (not yet run)

Nothing in this plan has been run on a device. Record each result with the device model, Android version, build hash and date.

## Devices

* **Minimum supported:** Android 10 (API 29), a real phone with the oldest Android 10 build you can find. This matches `minSdk 29`.
* **Low memory:** a real phone with 3 GB RAM or less. Run with other apps open.
* **Current:** one phone on the newest Android release.

## Test matrix

1. **Fresh install.** Install the candidate on a device with no Daybloom. Walk through the welcome flow. Create a task, a habit entry, a meal, a spend and a note. Force-stop and reopen. All records must still be there.
2. **Seeded in-place update (required before calling the build an update).** Install the published 1.2.0 build (versionCode 5). Seed it with the records above. Install the candidate over it, without uninstalling. The candidate must install, open, and show every record. This requires the signer check to pass first (`scripts/apk-identity.sh`).
3. **Backup and restore.** Save a backup. Erase all Daybloom data. Restore from backup. Compare the records.
4. **Erase.** Erase all Daybloom data. Confirm the journal, private check-ins and settings are gone, and Android permissions are unchanged.
5. **Offline.** Turn on airplane mode. Every feature must work: tasks, habits, meals, notes, flashcards, reminders. Nothing should wait for a network.
6. **Health Connect.** With Health Connect installed, grant two types, deny the rest, and import one day. Only the granted types must appear. Revoke one type and confirm it stops. Open the privacy page and check that it matches what was granted.
7. **Usage Access.** Grant and revoke Usage Access. The app must explain the grant, still work with it off, and show no phone-time totals when it is off.
8. **Notifications.** Deny notifications. Reminders must not crash the app. Grant them and check one reminder.
9. **Dictation.** Open the capture bar on the phone. The app must report dictation as unavailable in the Android app, and typing must still save records. In a browser with speech recognition, network recognition must ask for consent before the microphone opens.
10. **Low memory.** On the low-memory device, open and close every main screen three times. The app must not crash or lose unsaved text.
11. **Rotation and back.** Rotate during a form and press back during a sheet. The form keeps its input.
12. **Accessibility.** Run TalkBack through the capture bar, habit card and Graph tab. Each control must have a label. Check reduced motion (system setting) removes the entrance animations.

## Results

| Test | Device | Android | Build | Result | Date |
| --- | --- | --- | --- | --- | --- |
| 1 Fresh install | – | – | – | not run | – |
| 2 Seeded in-place update | – | – | – | not run | – |
| 3 Backup and restore | – | – | – | not run | – |
| 4 Erase | – | – | – | not run | – |
| 5 Offline | – | – | – | not run | – |
| 6 Health Connect | – | – | – | not run | – |
| 7 Usage Access | – | – | – | not run | – |
| 8 Notifications | – | – | – | not run | – |
| 9 Dictation | – | – | – | not run | – |
| 10 Low memory | – | – | – | not run | – |
| 11 Rotation and back | – | – | – | not run | – |
| 12 Accessibility | – | – | – | not run | – |
