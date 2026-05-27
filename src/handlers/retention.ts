import { Devvit } from '@devvit/public-api';
import { simhash } from '../lib/simhash.js';
import { indexPost } from '../lib/store.js';
import { bandKeys } from '../lib/banding.js';

Devvit.addSchedulerJob({
  name: 'phantom-retention',
  onRun: async (_event, context) => {
    const { redis } = context;
    const lookbackDays = Number(await context.settings.get('lookbackDays')) || 30;
    const cutoff = Date.now() - lookbackDays * 86_400_000;

    const expiredPostIds = await redis.zRange('phantom:timeline', 0, cutoff, { by: 'score' });
    for (const id of expiredPostIds) {
      const postId = typeof id === 'string' ? id : (id as any).member;
      const h = await redis.hGetAll(`phantom:post:${postId}`);
      if (h && h.simhash) {
        for (const bk of bandKeys(BigInt(h.simhash))) {
          await redis.zRem(`phantom:band:t:${bk}`, postId);
        }
      }
      await redis.del(`phantom:post:${postId}`);
    }
    await redis.zRemRangeByScore('phantom:timeline', 0, cutoff);
  },
});

Devvit.addTrigger({
  event: 'AppInstall',
  onEvent: async (_event, context) => {
    const { redis, reddit, scheduler } = context;
    
    // Register hourly retention cron
    await scheduler.runJob({ name: 'phantom-retention', cron: '0 * * * *' });

    // Perform install-time backfill
    const sub = await reddit.getCurrentSubreddit();
    const recent = await reddit.getNewPosts({ subredditName: sub.name, limit: 100 }).all();
    
    for (const p of recent) {
      const body = (p as any).body ?? '';
      const hash = simhash(`${p.title} ${body}`);
      await indexPost(redis, p.id, hash, {
        simhash: hash.toString(),
        authorId: p.authorId ?? 'unknown',
        createdAt: p.createdAt ? p.createdAt.getTime() : Date.now(),
        permalink: p.permalink ?? '',
        title: p.title,
      });
    }
  },
});
