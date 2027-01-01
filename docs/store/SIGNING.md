# Signing and identity

Two different certificates matter for Play. Do not mix them up.

**Upload key.** You sign the App Bundle (AAB) with it. Play checks it on upload. If it is lost, Google can reset it through Play Console, so it is recoverable.

**App signing key.** Play App Signing holds this key. Play signs the APKs it delivers to users with it. You do not hold it. Its SHA-256 is shown in Play Console under App integrity.

## What is already established

* The APK users have today is signed by the key whose SHA-256 is published in README.md at commit `9cb28f2`:
  `2edd49c1cddd98c1143896adfefa0b476222c21beb98636e12d4dc6a5028235b`.
* The app id is `app.daybloom`. The published versionCode is 5 (versionName 1.2.0).
* The candidate bumps to versionCode 6 (versionName 1.2.1).

## The open decision (owner)

A Play-distributed build is signed by Google's app signing key. Users who installed the published APK were signed by the personal key above. Android only updates an installed app when the new build has the same signing certificate. So, unless the app signing certificate equals the published signer, Play updates will not install over the sideloaded app, and those users must reinstall. No uninstall is recommended here. The owner must decide how to handle this before any Play rollout, for example by opting in to Play App Signing with the existing key as the app signing key where Play allows it, or by accepting a reinstall. This has not been decided.

## Gates in this repository

| Gate | Where | Fails closed when |
| --- | --- | --- |
| APK identity | `scripts/apk-identity.sh candidate.apk [baseline.apk]` | signer is not 2edd49…, package differs, or versionCode is not above 5 |
| Upgrade APK build | `DAYBLOOM_BUILD_MODE=upgrade` (default) in `scripts/android.sh` | no key, or key fingerprint differs from `build/keys/identity.txt` |
| Play bundle | `scripts/android-bundle.sh` | no existing upload key, no recorded upload identity, versionCode not above 5, or tools missing |

Rules that the scripts enforce, and that the owner must follow:

* Never generate a new key for an upgrade. `establish` refuses to replace an existing key.
* Never retrieve, copy or share a key or its password. The repository keeps only public fingerprints.
* Never upload an AAB or APK, and never publish, from a script in this repository.
* The upload key and the APK identity key are separate. Keep them separate.

## Checking the Play signer

After the owner uploads a bundle in Play Console (not done here), compare the App integrity certificate shown there with the published signer. Record the result here with the date. Until that check is done, the Play build is not proven to update the installed app.
