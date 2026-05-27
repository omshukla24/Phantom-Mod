import type { RedisClient } from '@devvit/public-api';
import { bandKeys } from './banding.js';

const TEXT_BAND = (k: string) => `phantom:band:t:${k}`;
const POST = (id: string) => `phantom:post:${id}`;
const SEEN = (id: string) => `phantom:seen:${id}`;

// Stats keys
const STAT_SCANS = 'phantom:stats:scans';
const STAT_MATCHES = 'phantom:stats:matches';
const STAT_REMOVALS = 'phantom:stats:removals';
const STAT_REPORTS = 'phantom:stats:reports';
const STAT_MODMAILS = 'phantom:stats:modmails';
const STAT_HISTOGRAM = (bucket: string) => `phantom:stats:histogram:${bucket}`;
const TOP_AUTHORS = 'phantom:stats:topAuthors';
const RECENT_MATCHES = 'phantom:stats:recentMatches';

export interface PostRecord {
  simhash: string;
  authorId: string;
  authorName?: string;
  createdAt: number;
  permalink: string;
  title: string;
}

export interface MatchRecord {
  newPostId: string;
  newPostTitle: string;
  originalPostId: string;
  originalTitle: string;
  similarity: number;
  distance: number;
  authorId: string;
  authorName: string;
  action: 'removed' | 'reported' | 'flagged';
  ts: number;
}

export async function alreadySeen(redis: RedisClient, postId: string): Promise<boolean> {
  const res = await redis.set(SEEN(postId), '1', { nx: true, expiration: new Date(Date.now() + 3600 * 1000) });
  return !res;
}

export async function indexPost(
  redis: RedisClient, postId: string, hash: bigint, rec: PostRecord,
): Promise<void> {
  await redis.hSet(POST(postId), {
    simhash: hash.toString(),
    authorId: String(rec.authorId ?? 'unknown'),
    authorName: String(rec.authorName ?? ''),
    createdAt: String(rec.createdAt),
    permalink: String(rec.permalink ?? ''),
    title: String(rec.title ?? ''),
  });
  await redis.zAdd('phantom:timeline', { member: postId, score: rec.createdAt });
  for (const bk of bandKeys(hash)) {
    await redis.zAdd(TEXT_BAND(bk), { member: postId, score: rec.createdAt });
  }
}

export async function candidates(
  redis: RedisClient, hash: bigint, sinceMs: number,
): Promise<string[]> {
  const ids = new Set<string>();
  for (const bk of bandKeys(hash)) {
    const members = await redis.zRange(TEXT_BAND(bk), sinceMs, Date.now(), { by: 'score' });
    for (const m of members) {
      const id = typeof m === 'string' ? m : (m as any).member;
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

export async function getRecord(redis: RedisClient, postId: string): Promise<PostRecord | null> {
  const h = await redis.hGetAll(POST(postId));
  if (!h || !h.simhash) return null;
  return {
    simhash: h.simhash,
    authorId: h.authorId ?? 'unknown',
    authorName: h.authorName ?? '',
    createdAt: Number(h.createdAt),
    permalink: h.permalink ?? '',
    title: h.title ?? ''
  };
}

// ---- Stats layer ----

export async function recordScan(redis: RedisClient): Promise<void> {
  await redis.incrBy(STAT_SCANS, 1);
}

export async function recordMatch(redis: RedisClient, m: MatchRecord): Promise<void> {
  await redis.incrBy(STAT_MATCHES, 1);
  if (m.action === 'removed') await redis.incrBy(STAT_REMOVALS, 1);
  else if (m.action === 'reported') await redis.incrBy(STAT_REPORTS, 1);

  // Histogram bucket by Hamming distance
  const bucket =
    m.distance <= 2 ? '00-02' :
    m.distance <= 5 ? '03-05' :
    m.distance <= 8 ? '06-08' :
    m.distance <= 11 ? '09-11' :
    m.distance <= 15 ? '12-15' : '16+';
  await redis.incrBy(STAT_HISTOGRAM(bucket), 1);

  // Top farmer leaderboard — increment author's score
  await redis.zIncrBy(TOP_AUTHORS, m.authorName || m.authorId, 1);

  // Recent matches (sorted set, kept trimmed to last 25)
  const payload = JSON.stringify(m);
  await redis.zAdd(RECENT_MATCHES, { member: payload, score: m.ts });
  // Trim — keep only top 25 by score
  const allMembers = await redis.zRange(RECENT_MATCHES, 0, -1, { by: 'rank' });
  if (allMembers.length > 25) {
    // Remove oldest (lowest score) excess
    await redis.zRemRangeByRank(RECENT_MATCHES, 0, allMembers.length - 26);
  }
}

export async function recordModmail(redis: RedisClient): Promise<void> {
  await redis.incrBy(STAT_MODMAILS, 1);
}

export async function getStats(redis: RedisClient): Promise<{
  scans: number; matches: number; removals: number; reports: number; modmails: number;
  histogram: Record<string, number>;
  topAuthors: { name: string; dupes: number }[];
  recentMatches: MatchRecord[];
}> {
  const scans = Number(await redis.get(STAT_SCANS)) || 0;
  const matches = Number(await redis.get(STAT_MATCHES)) || 0;
  const removals = Number(await redis.get(STAT_REMOVALS)) || 0;
  const reports = Number(await redis.get(STAT_REPORTS)) || 0;
  const modmails = Number(await redis.get(STAT_MODMAILS)) || 0;

  const buckets = ['00-02', '03-05', '06-08', '09-11', '12-15', '16+'];
  const histogram: Record<string, number> = {};
  for (const b of buckets) histogram[b] = Number(await redis.get(STAT_HISTOGRAM(b))) || 0;

  // Top 5 farmers
  const topRaw = await redis.zRange(TOP_AUTHORS, 0, 4, { by: 'rank', reverse: true });
  const topAuthors: { name: string; dupes: number }[] = [];
  for (const m of topRaw) {
    const name = typeof m === 'string' ? m : (m as any).member;
    const score = typeof m === 'string' ? 0 : Number((m as any).score ?? 0);
    if (name) topAuthors.push({ name, dupes: score });
  }

  // Recent 10
  const recentRaw = await redis.zRange(RECENT_MATCHES, 0, -1, { by: 'rank', reverse: true });
  const recentMatches: MatchRecord[] = [];
  for (const m of recentRaw.slice(0, 10)) {
    const payload = typeof m === 'string' ? m : (m as any).member;
    try { recentMatches.push(JSON.parse(payload)); } catch {}
  }

  return { scans, matches, removals, reports, modmails, histogram, topAuthors, recentMatches };
}

export async function incrAuthorDupes(redis: RedisClient, authorId: string): Promise<number> {
  const key = `phantom:author:${authorId}:dupes`;
  const newCount = await redis.incrBy(key, 1);
  return Number(newCount);
}

export async function getAuthorDupes(redis: RedisClient, authorId: string): Promise<number> {
  const key = `phantom:author:${authorId}:dupes`;
  return Number(await redis.get(key)) || 0;
}
