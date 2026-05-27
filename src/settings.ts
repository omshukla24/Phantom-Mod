import { Devvit } from '@devvit/public-api';

Devvit.addSettings([
  {
    type: 'number',
    name: 'textThreshold',
    label: 'Report threshold (Hamming bit distance; lower=stricter). Matches below this are reported. 10–15 typical.',
    defaultValue: 15,
  },
  {
    type: 'number',
    name: 'autoRemoveThreshold',
    label: 'Auto-remove threshold (very high confidence). Matches at or below this distance are auto-removed. Set to 0 to disable.',
    defaultValue: 5,
  },
  {
    type: 'number',
    name: 'modmailEscalationCount',
    label: 'Modmail escalation: after this many caught duplicates by the same author, send a mod alert.',
    defaultValue: 3,
  },
  {
    type: 'number',
    name: 'lookbackDays',
    label: 'How far back to compare new posts (days).',
    defaultValue: 30,
  },
  {
    type: 'boolean',
    name: 'ignoreCrossposts',
    label: 'Ignore crossposts',
    defaultValue: true,
  },
]);
