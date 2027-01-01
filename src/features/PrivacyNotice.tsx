import { ShieldCheck } from 'lucide-react'
import { healthPermissionFacts, phonePermissionFacts } from '../lib/privacyFacts.ts'

// Privacy and data management, shown on the Data tab of Settings. Every statement
// here is checked against the manifest and the source in tests/privacyFacts.test.ts.
export function PrivacyNotice({ sample = false }: { sample?: boolean }) {
  return (
    <section className="card privacy-notice" aria-labelledby="privacy-title">
      <h3 id="privacy-title">
        <ShieldCheck size={18} /> Privacy and your data
      </h3>
      <h4>Where your {sample ? 'sample space' : 'journal'} lives</h4>
      <p>
        Everything you record is stored on this device. Daybloom has no account, no server, no cloud sync and no ads.
        Clearing app or browser data removes it.
      </p>
      <h4>What the app can reach</h4>
      <p className="hint small">Each permission is optional. Nothing is read until you turn it on in Android.</p>
      <ul className="permission-list">
        {healthPermissionFacts.map((f) => (
          <li key={f.id}>
            <strong>Health Connect: {f.what}.</strong> {f.why}
          </li>
        ))}
        {phonePermissionFacts.map((f) => (
          <li key={f.id}>
            <strong>{f.what}.</strong> {f.why}
          </li>
        ))}
      </ul>
      <h4>What never leaves the device</h4>
      <p>
        The Android app has no internet permission, so it cannot send your records anywhere. Android cloud backup is
        also off for Daybloom. The only copy outside the device is a file you save yourself with Save a backup in
        Data & privacy. That file holds readable records, so store it somewhere private.
      </p>
      <h4>Voice</h4>
      <p>
        Daybloom does not include its own speech recognition and does not ask for the microphone in the Android app, so
        dictation is unavailable there. In a browser that offers speech recognition, the browser may send audio to its
        speech service. Daybloom asks for your consent before it starts that network recognition.
      </p>
      <h4>Private check-ins</h4>
      <p>
        Private check-ins are encrypted on this device with a passphrase you set. They are kept out of the assistant,
        notifications and backups. Closing the panel locks them. Clearing app data erases them. A forgotten passphrase
        cannot be recovered, because there is no recovery service.
      </p>
      <h4>App limits and focus</h4>
      <p>
        Daybloom cannot reliably block other apps on every phone, and it does not claim to. Daybloom has no overlay,
        no accessibility service, and does not read other apps’ notifications. A limit is a reminder inside Daybloom
        unless this phone reports that it can pause or block that app, and then Daybloom says so on the limit. An
        essential app, such as a dialer or maps, is never paused or blocked by Daybloom. Changes that loosen a limit
        wait before they take effect, and you can undo them while they wait. Breaks and emergency access are always
        available without food, exercise, a friend, or payment. Daybloom does not stop itself from being uninstalled
        and does not change other apps’ settings.
      </p>
      <h4>Erase and export</h4>
      <p>
        Export my records, in the browser build, writes CSV or JSON of measured screen time, tasks, habits, food and
        Tally to a file you save yourself. It is not uploaded. It leaves out private check-ins and habit photos. Cells
        that start with a spreadsheet formula character are neutralised. The Android app cannot save export files yet.
      </p>
      <p>
        Save a backup at any time, and restore one from Restore from backup. Erase all Daybloom data deletes the journal
        and sample space on this device, including health, food and phone logs, Tally, plans, tasks, private check-ins,
        settings and feedback. It cannot be undone. Erasing does not change Android permissions, so revoke Usage Access
        and Health Connect access in Android settings if you want those reads to stop.
      </p>
    </section>
  )
}
