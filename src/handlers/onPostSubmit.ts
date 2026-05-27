import { Devvit } from '@devvit/public-api';
import { simhash } from '../lib/simhash.js';
import { hamming, similarityPct } from '../lib/hamming.js';
import {
  alreadySeen, indexPost, candidates, getRecord,
  recordScan, recordMatch, recordModmail,
  incrAuthorDupes, getAuthorDupes,
  type MatchRecord,
} from '../lib/store.js';

Devvit.addTrigger({
  event: 'PostSubmit',
  onEvent: async (event, context) => {
    const post = event.post;
    if (!post?.id) return;
    const { redis, reddit } = context;

    if (await alreadySeen(redis, post.id)) {
      console.log(`[phantom] skip ${post.id} — already seen`);
      return;
    }

    const title = post.title ?? '';
    const body = (post as any).selftext ?? '';
    const fullText = `${title} ${body}`.trim();
    if (fullText.length < 12) {
      console.log(`[phantom] skip ${post.id} — text too short (${fullText.length} chars)`);
      return;
    }

    const hash = simhash(fullText);
    await recordScan(redis);

    const lookbackDays = Number(await context.settings.get('lookbackDays')) || 30;
    const threshold = Number(await context.settings.get('textThreshold')) || 15;
    const autoRemoveThreshold = Number(await context.settings.get('autoRemoveThreshold')) || 5;
    const escalationCount = Number(await context.settings.get('modmailEscalationCount')) || 3;
    const sinceMs = Date.now() - lookbackDays * 86_400_000;

    const cands = await candidates(redis, hash, sinceMs);
    console.log(`[phantom] post ${post.id} title="${title}" hash=${hash.toString()} candidates=${cands.length} threshold=${threshold}`);

    let best: { id: string; dist: number } | null = null;
    let closest: { id: string; dist: number } | null = null;
    for (const id of cands) {
      if (id === post.id) continue;
      const rec = await getRecord(redis, id);
      if (!rec) continue;
      const dist = hamming(hash, BigInt(rec.simhash));
      if (!closest || dist < closest.dist) closest = { id, dist };
      if (dist <= threshold && (!best || dist < best.dist)) {
        best = { id, dist };
      }
    }
    if (closest) {
      console.log(`[phantom] closest candidate for ${post.id} → ${closest.id} dist=${closest.dist} bits`);
    }

    const authorId = post.authorId ?? 'unknown';
    const authorName = (post as any).author ?? 'unknown';

    if (best) {
      const rec = await getRecord(redis, best.id);
      const pct = similarityPct(best.dist);
      const priorDupes = await getAuthorDupes(redis, authorId);
      const newDupeCount = await incrAuthorDupes(redis, authorId);

      // Decide action tier
      const shouldRemove = best.dist <= autoRemoveThreshold;
      const action: 'removed' | 'reported' | 'flagged' = shouldRemove ? 'removed' : 'reported';

      console.log(`[phantom] MATCH ${post.id} → ${best.id} dist=${best.dist} (${pct}%) priorDupes=${priorDupes} action=${action}`);

      const target = await reddit.getPostById(post.id);
      const originalUrl = rec?.permalink ? `https://reddit.com${rec.permalink}` : null;

      // Action: remove or report
      if (shouldRemove) {
        try {
          await target.remove(false);
          console.log(`[phantom] AUTO-REMOVED ${post.id} (${pct}% match, dist=${best.dist})`);
        } catch (e) {
          console.error(`[phantom] auto-remove failed for ${post.id}:`, e);
        }
      } else {
        try {
          const reason = `Phantom: ${pct}% repost match · author prior dupes: ${priorDupes}`.slice(0, 99);
          await reddit.report(target, { reason });
          console.log(`[phantom] reported ${post.id} reason="${reason}"`);
        } catch (e) {
          console.error(`[phantom] report failed for ${post.id}:`, e);
        }
      }

      // Sticky bot comment — visible to all users
      try {
        const actionText = shouldRemove ? 'has been **removed** as a duplicate' : 'has been **flagged for moderator review**';
        const originalLine = originalUrl
          ? `**Original post:** [${rec?.title || 'view here'}](${originalUrl})`
          : `**Original post:** (link unavailable)`;
        const commentBody = [
          `### 🔎 Phantom — Repost Detection`,
          ``,
          `This post ${actionText}.`,
          ``,
          `- **Similarity:** ${pct}% (Hamming distance: ${best.dist} bits)`,
          `- **Author's prior duplicates in this sub:** ${priorDupes}`,
          `- ${originalLine}`,
          ``,
          `_Phantom uses 64-bit SimHashes and locality-sensitive hashing to detect reposts even when wording changes. If this was a false positive, mods can approve it from the queue._`,
        ].join('\n');
        const comment = await reddit.submitComment({ id: post.id, text: commentBody });
        try {
          await comment.distinguish(true);
          console.log(`[phantom] sticky comment posted on ${post.id}`);
        } catch (e) {
          console.log(`[phantom] comment posted but distinguish failed (non-fatal):`, (e as any)?.message);
        }
      } catch (e) {
        console.error(`[phantom] sticky comment failed for ${post.id}:`, e);
      }

      // Modmail escalation for repeat offenders
      if (newDupeCount >= escalationCount) {
        try {
          const sub = await reddit.getCurrentSubreddit();
          const subject = `Phantom: repeat repost offender u/${authorName}`.slice(0, 99);
          const body = [
            `**Phantom has flagged a repeat-offender alert.**`,
            ``,
            `User **u/${authorName}** has now been caught ${newDupeCount} times posting duplicates in r/${sub.name}.`,
            ``,
            `Latest match: **${pct}%** similar to ${originalUrl ?? 'a prior post'}.`,
            ``,
            `Consider a temporary or permanent ban.`,
          ].join('\n');
          // Try modmail; if API not available, fall back to a normal sub-internal post comment
          const rapi = reddit as any;
          if (rapi.modMail?.createConversation) {
            await rapi.modMail.createConversation({
              subredditName: sub.name,
              subject,
              body,
              to: null,
            });
            await recordModmail(redis);
            console.log(`[phantom] modmail escalation sent for u/${authorName} (${newDupeCount} dupes)`);
          } else {
            console.log(`[phantom] modmail API unavailable — escalation logged only (u/${authorName}, ${newDupeCount} dupes)`);
          }
        } catch (e) {
          console.error(`[phantom] modmail escalation failed:`, e);
        }
      }

      // Record the match for the stats dashboard
      const match: MatchRecord = {
        newPostId: post.id,
        newPostTitle: title,
        originalPostId: best.id,
        originalTitle: rec?.title ?? '',
        similarity: pct,
        distance: best.dist,
        authorId,
        authorName,
        action,
        ts: Date.now(),
      };
      try {
        await recordMatch(redis, match);
      } catch (e) {
        console.error(`[phantom] recordMatch failed:`, e);
      }
    } else {
      console.log(`[phantom] no match for ${post.id} (threshold=${threshold})`);
    }

    try {
      await indexPost(redis, post.id, hash, {
        simhash: hash.toString(),
        authorId,
        authorName,
        createdAt: Date.now(),
        permalink: post.permalink ?? '',
        title,
      });
      console.log(`[phantom] indexed ${post.id}`);
    } catch (e) {
      console.error(`[phantom] indexPost failed for ${post.id}:`, e);
    }
  },
});
