'use client';

import { useEffect, useState } from 'react';
import { IconBell } from './Icons';

type AndroidAppBridge = {
  openReminderSettings?: () => void;
};

type AndroidWindow = Window & {
  AndroidApp?: AndroidAppBridge;
};

export default function AndroidAppCard() {
  const [inAndroidApp, setInAndroidApp] = useState(false);

  useEffect(() => {
    setInAndroidApp(Boolean((window as AndroidWindow).AndroidApp));
  }, []);

  return (
    <section className="card setup-card apk-card">
      <span className="tone-tile tone-emerald" aria-hidden="true">
        <IconBell />
      </span>
      <div className="setup-card-body">
        {inAndroidApp ? (
          <>
            <h2>Reminder settings aur permissions</h2>
            <p>
              Phone lock ho ya app background mein ho, reminder time par notification aur awaaz ke
              saath aaye — is ke liye <strong>Reminders ON</strong> karein aur permissions allow
              karein.
            </p>
            <p>
              Notifications, Alarm aur Battery optimization permissions allow karein.
              Xiaomi/Redmi/Realme/Oppo/Vivo par Autostart bhi allow karein.
            </p>
            <p>
              Background wake word ke liye <strong>Aashi</strong> page par{' '}
              <strong>Background wake word</strong> ON karein — screen band hone par bhi “Aashi”
              bol kar baat kar sakte hain.
            </p>
            <button
              type="button"
              className="btn btn-primary apk-download"
              onClick={() => (window as AndroidWindow).AndroidApp?.openReminderSettings?.()}
            >
              Reminder settings kholein
            </button>
          </>
        ) : (
          <>
            <h2>Android app: poora Kaam OS + background Aashi</h2>
            <p>
              <strong>Kaam OS</strong> Android APK mein poora app (Aashi, tasks, memory aur
              reminders) hai. Phone lock ya background hone par bhi reminder notification aur
              awaaz ke saath aata hai, aur naya <strong>background wake word</strong> screen band
              hone par “Aashi” bolte hi baat shuru kar deta hai (Android 8.0 ya naya).
            </p>
            <p>
              APK install karke wahi <strong>App password</strong> se login karein. Phir{' '}
              <strong>Reminders ON</strong> karein aur Notifications, Alarm aur Battery optimization
              permissions allow karein. Xiaomi/Redmi/Realme/Oppo/Vivo par Autostart bhi allow
              karein.
            </p>
            <a href="/aashi-reminders.apk" download className="btn btn-primary apk-download">
              Kaam OS APK download karein
            </a>
          </>
        )}
      </div>
    </section>
  );
}
