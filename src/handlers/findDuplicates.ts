import { Devvit } from '@devvit/public-api';
import { simhash } from '../lib/simhash.js';
import { hamming, similarityPct } from '../lib/hamming.js';
import { candidates, getRecord } from '../lib/store.js';

Devvit.addMenuItem({
  location: 'post',
  forUserType: 'moderator',
  label: 'Phantom: find duplicates',
  onPress: async (event, context) => {
    const { redis, reddit, ui } = context;
    const post = await reddit.getPostById(event.targetId);
    const title = post.title ?? '';
    // PostSubmit event uses `selftext`; Post object uses `body`. Try both for consistency.
    const body = (post as any).body ?? (post as any).selftext ?? '';
    const hash = simhash(`${title} ${body}`);
    
    const lookbackDays = Number(await context.settings.get('lookbackDays')) || 30;
    const sinceMs = Date.now() - lookbackDays * 86_400_000;

    const matches: string[] = [];
    for (const id of await candidates(redis, hash, sinceMs)) {
      if (id === post.id) continue;
      const rec = await getRecord(redis, id);
      if (!rec) continue;
      const d = hamming(hash, BigInt(rec.simhash));
      if (d <= 12) {
        matches.push(`${similarityPct(d)}% · ${rec.title}`);
      }
    }
    
    ui.showToast(
      matches.length
        ? `Found ${matches.length} likely duplicate(s): ${matches.join(', ')}`
        : 'No duplicates found'
    );
  },
});
