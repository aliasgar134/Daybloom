// The privacy page, the Health Connect card and the store data-safety draft all read
// from here. tests/privacyFacts.test.ts checks this list against the Android manifest,
// so a permission cannot be added or dropped without the wording changing too.

export type PermissionFact = { id: string; what: string; why: string; optional: true }

// Health Connect read permissions, in manifest order. Each is read only when the user
// allows it in Health Connect, and each is used by the Wearables and Health screens.
export const healthPermissionFacts: PermissionFact[] = [
  { id: 'READ_STEPS', what: 'Steps', why: 'Daily step total shown in Health and Wearables.', optional: true },
  { id: 'READ_SLEEP', what: 'Sleep sessions', why: 'Sleep total and stages for the night before a check-in.', optional: true },
  { id: 'READ_HYDRATION', what: 'Hydration', why: 'Water total against your daily goal.', optional: true },
  { id: 'READ_HEART_RATE', what: 'Heart rate', why: 'Daily heart-rate summary in Wearables.', optional: true },
  { id: 'READ_RESTING_HEART_RATE', what: 'Resting heart rate', why: 'Resting average in Wearables.', optional: true },
  { id: 'READ_HEART_RATE_VARIABILITY', what: 'Heart-rate variability', why: 'Average HRV in Wearables.', optional: true },
  { id: 'READ_OXYGEN_SATURATION', what: 'Blood oxygen', why: 'Average SpO₂ in Wearables.', optional: true },
  { id: 'READ_ACTIVE_CALORIES_BURNED', what: 'Active calories', why: 'Daily active-calorie total in Wearables.', optional: true },
  { id: 'READ_TOTAL_CALORIES_BURNED', what: 'Total calories', why: 'Daily total-calorie figure in Wearables.', optional: true },
  { id: 'READ_DISTANCE', what: 'Distance', why: 'Daily distance in Wearables.', optional: true },
  { id: 'READ_EXERCISE', what: 'Exercise sessions', why: 'Workout list in Wearables.', optional: true },
]

// Android permissions that are not Health Connect.
export const phonePermissionFacts: PermissionFact[] = [
  {
    id: 'PACKAGE_USAGE_STATS',
    what: 'Usage access (phone time)',
    why: 'Optional. Lets Daybloom total app time for the day and enforce limits you set. Turn it off in Android settings at any time.',
    optional: true,
  },
  {
    id: 'POST_NOTIFICATIONS',
    what: 'Notifications',
    why: 'Optional. Reminders and limit alerts. Daybloom does not send notifications from a server.',
    optional: true,
  },
]

// Statements that the store and the in-app page both make. Each one is checked in tests.
export const offlineFacts = {
  noInternetPermission: true,
  allowBackupOff: true,
  cleartextOff: true,
  noRecordAudio: true,
  noAds: true,
  noAccounts: true,
}
