import { Devvit } from '@devvit/public-api';
import { getStats } from '../lib/store.js';

Devvit.addMenuItem({
  location: 'subreddit',
  forUserType: 'moderator',
  label: 'Phantom: show stats',
  onPress: async (_event, context) => {
    const { redis, ui } = context;
    const s = await getStats(redis);
    const rate = s.scans > 0 ? ((s.matches / s.scans) * 100).toFixed(1) : '0.0';
    const top = s.topAuthors.slice(0, 3).map(a => `u/${a.name} (${a.dupes})`).join(', ');
    const msg = `Phantom: ${s.scans} scans · ${s.matches} matches (${rate}%) · ${s.removals} removed · ${s.reports} reported` +
                (top ? ` · top farmers: ${top}` : '');
    ui.showToast(msg.slice(0, 290));
  },
});
