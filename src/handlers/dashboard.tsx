import { Devvit, useState, useAsync } from '@devvit/public-api';
import { getStats } from '../lib/store.js';

type StatsShape = Awaited<ReturnType<typeof getStats>>;

Devvit.addCustomPostType({
  name: 'Phantom Dashboard',
  description: 'Live stats from the Phantom repost detector',
  render: (context) => {
    const [refreshKey, setRefreshKey] = useState(0);

    const { data: rawData, loading, error } = useAsync(async () => {
      const stats = await getStats(context.redis);
      // Devvit's useAsync constrains to JSONValue; cast through unknown.
      return stats as unknown as any;
    }, { depends: [refreshKey] });

    const data = rawData as StatsShape | null;

    if (loading || !data) {
      return (
        <vstack height="100%" width="100%" alignment="center middle" gap="medium" backgroundColor="#0b0b10">
          <text size="xxlarge" weight="bold" color="white">🔎 Phantom</text>
          <text color="#bbb">Loading detection stats…</text>
        </vstack>
      );
    }

    if (error) {
      return (
        <vstack height="100%" width="100%" alignment="center middle" gap="small" backgroundColor="#0b0b10">
          <text size="large" weight="bold" color="white">Phantom Dashboard</text>
          <text color="#f88">Failed to load stats: {String(error)}</text>
        </vstack>
      );
    }

    const { scans, matches, removals, reports, histogram, topAuthors, recentMatches } = data;
    const detectionRate = scans > 0 ? ((matches / scans) * 100).toFixed(1) : '0.0';

    const bucketKeys = ['00-02', '03-05', '06-08', '09-11', '12-15', '16+'];
    const maxBucket = Math.max(1, ...bucketKeys.map((k) => histogram[k] ?? 0));
    const barWidthPct = (n: number): `${number}%` =>
      `${Math.max(2, Math.round((n / maxBucket) * 100))}%` as `${number}%`;
    const bucketLabel: Record<string, string> = {
      '00-02': 'Identical',
      '03-05': 'Near-identical',
      '06-08': 'Strong reword',
      '09-11': 'Moderate reword',
      '12-15': 'Loose match',
      '16+': 'Distant (skipped)',
    };

    return (
      <vstack height="100%" width="100%" backgroundColor="#0b0b10" padding="medium" gap="medium">
        <hstack alignment="middle" gap="small">
          <text size="xxlarge" weight="bold" color="white">🔎 Phantom</text>
          <text size="medium" color="#888">— LSH-banded repost detection · live stats</text>
          <spacer grow />
          <button size="small" appearance="secondary" onPress={() => setRefreshKey((k) => k + 1)}>
            ↻ Refresh
          </button>
        </hstack>

        <hstack gap="small" width="100%">
          <Kpi label="Posts scanned" value={String(scans)} color="#7cf" />
          <Kpi label="Duplicates caught" value={String(matches)} color="#fc7" />
          <Kpi label="Auto-removed" value={String(removals)} color="#f88" />
          <Kpi label="Reported" value={String(reports)} color="#fd5" />
          <Kpi label="Detection rate" value={`${detectionRate}%`} color="#9f9" />
        </hstack>

        <hstack gap="medium" width="100%" grow>
          <vstack width="55%" backgroundColor="#15151c" padding="medium" cornerRadius="medium" gap="small">
            <text weight="bold" color="white" size="medium">Similarity distribution</text>
            <text size="xsmall" color="#888">Hamming distance buckets across all matches</text>
            <spacer size="xsmall" />
            {bucketKeys.map((b) => {
              const n = histogram[b] ?? 0;
              return (
                <hstack key={b} gap="small" alignment="middle" width="100%">
                  <text width="28%" size="small" color="#ddd">{b} bits</text>
                  <hstack width="44%" height="14px" backgroundColor="#222" cornerRadius="small">
                    <hstack width={barWidthPct(n)} height="100%" backgroundColor="#7cf" cornerRadius="small" />
                  </hstack>
                  <text size="small" color="#aaa">{n}</text>
                  <spacer grow />
                  <text size="xsmall" color="#666">{bucketLabel[b]}</text>
                </hstack>
              );
            })}
          </vstack>

          <vstack width="45%" backgroundColor="#15151c" padding="medium" cornerRadius="medium" gap="small">
            <text weight="bold" color="white" size="medium">Top repeat offenders</text>
            <text size="xsmall" color="#888">Authors with the most caught duplicates</text>
            <spacer size="xsmall" />
            {topAuthors.length === 0 && <text size="small" color="#666">No offenders yet.</text>}
            {topAuthors.map((a: { name: string; dupes: number }, i: number) => (
              <hstack key={a.name} gap="small" alignment="middle">
                <text size="small" color="#fc7" weight="bold">#{i + 1}</text>
                <text size="small" color="#ddd">u/{a.name}</text>
                <spacer grow />
                <text size="small" color="#aaa">{a.dupes} dupes</text>
              </hstack>
            ))}
          </vstack>
        </hstack>

        <vstack backgroundColor="#15151c" padding="medium" cornerRadius="medium" gap="small">
          <text weight="bold" color="white" size="medium">Recent detections</text>
          {recentMatches.length === 0 && <text size="small" color="#666">No matches yet — try posting two similar titles.</text>}
          {recentMatches.slice(0, 5).map((m: StatsShape['recentMatches'][number]) => (
            <hstack key={m.newPostId} gap="small" alignment="middle">
              <text size="small" color={m.action === 'removed' ? '#f88' : '#fd5'} weight="bold">
                {m.action === 'removed' ? 'REMOVED' : 'REPORTED'}
              </text>
              <text size="small" color="#7cf">{m.similarity}%</text>
              <text size="small" color="#ddd">"{m.newPostTitle.slice(0, 50)}{m.newPostTitle.length > 50 ? '…' : ''}"</text>
              <spacer grow />
              <text size="xsmall" color="#888">u/{m.authorName}</text>
            </hstack>
          ))}
        </vstack>
      </vstack>
    );
  },
});

function Kpi(props: { label: string; value: string; color: string }) {
  return (
    <vstack backgroundColor="#15151c" padding="medium" cornerRadius="medium" grow alignment="middle center">
      <text size="xlarge" weight="bold" color={props.color}>{props.value}</text>
      <text size="xsmall" color="#aaa">{props.label}</text>
    </vstack>
  );
}

Devvit.addMenuItem({
  location: 'subreddit',
  forUserType: 'moderator',
  label: 'Phantom: install dashboard',
  onPress: async (_event, context) => {
    const { reddit, ui } = context;
    const sub = await reddit.getCurrentSubreddit();
    try {
      const post = await reddit.submitPost({
        subredditName: sub.name,
        title: '🔎 Phantom — Live Repost Detection Dashboard',
        preview: (
          <vstack alignment="center middle" height="100%" width="100%" backgroundColor="#0b0b10">
            <text color="white">Loading Phantom Dashboard…</text>
          </vstack>
        ),
      });
      try { await post.sticky(); } catch (_e) { /* sticky may require extra perms */ }
      ui.showToast('Phantom dashboard installed!');
    } catch (e) {
      console.error('[phantom] dashboard install failed:', e);
      ui.showToast(`Install failed: ${(e as any)?.message ?? 'unknown'}`);
    }
  },
});
