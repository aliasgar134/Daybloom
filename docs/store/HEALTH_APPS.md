# Health apps declaration (draft)

Play's Health apps declaration asks which health features the app has and what data it reads. The draft below is based on the app as it is now. The owner must confirm the category and wording in Play Console.

**Health features (draft):**

* Daily health summary: steps, sleep, hydration, heart rate, resting heart rate, heart-rate variability, blood oxygen, active and total calories, distance and exercise sessions, read from Health Connect for the types the user allows.
* Habit and meal tracking entered by the user.

**Purpose (draft):** Show the user's own health totals next to their planning. The app is for planning and recording, not for diagnosis, treatment or medical decisions.

**Data handling (draft):** Health Connect data is read on the device, shown to the user, and kept only in the app's local storage. Nothing is uploaded. The user can revoke access in Health Connect and delete imported days in the app.

**Not claimed:** medical use, diagnosis, treatment, clinical accuracy, or any guarantee of health outcome.

**Source of truth for the permission list:** `android/AndroidManifest.xml`, checked against `src/lib/privacyFacts.ts` in tests.
