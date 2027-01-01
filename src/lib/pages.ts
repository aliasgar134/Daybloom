// Page names, kept apart from the React context so the command palette can use them in tests.
export const pageNames = {
  today: 'Today',
  screen: 'Screen time',
  tasks: 'Tasks',
  plan: 'Plan',
  health: 'Health',
  sleep: 'Sleep',
  bloom: 'Bloom AI',
  focus: 'Focus',
  tally: 'Tally',
  food: 'Food diary',
  habits: 'Habits',
  recovery: 'Recovery',
  skin: 'Skin',
  knowledge: 'Knowledge',
  study: 'Study',
  wearables: 'Devices',
  calendar: 'Calendar',
  year: 'New Year plan',
  life: '2027 plan',
}
export type Page = keyof typeof pageNames
