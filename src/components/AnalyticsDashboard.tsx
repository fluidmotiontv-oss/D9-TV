import React, { useMemo, useState } from 'react';
import { Activity, Globe, Tag, PlayCircle, Radio } from 'lucide-react';
import type { AnalyticsSnapshot, VideoAsset } from '../types/dragon9.ts';

interface AnalyticsDashboardProps {
  snapshot: AnalyticsSnapshot | null;
  videos: VideoAsset[];
  wsConnected: boolean;
  onToggleSimulation: (active: boolean) => Promise<void>;
  onSelectTagFilter: (tag: string) => void;
  onOpenVideo: (video: VideoAsset) => void;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  snapshot,
  videos,
  wsConnected,
  onToggleSimulation,
  onSelectTagFilter,
  onOpenVideo,
}) => {
  const [selectedRetentionVideoId, setSelectedRetentionVideoId] = useState<string>('all');
  const [togglingSim, setTogglingSim] = useState(false);

  const retentionSeries = useMemo(() => {
    if (selectedRetentionVideoId !== 'all') {
      const target = videos.find((v) => v.id === selectedRetentionVideoId);
      if (target) return target.retentionCurve;
    }
    if (videos.length === 0) return [100, 96, 92, 89, 86, 84, 81, 78, 75, 72];
    return Array.from({ length: 10 }, (_, idx) => {
      const sum = videos.reduce((acc, v) => acc + (v.retentionCurve[idx] ?? 80), 0);
      return Math.round(sum / videos.length);
    });
  }, [videos, selectedRetentionVideoId]);

  if (!snapshot) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-[#12151C] border border-[#1F2430] rounded-lg" />
        ))}
      </div>
    );
  }

  // SVG Viewers Chart geometry
  const series = snapshot.series;
  const maxViewers = Math.max(...series.map((p) => p.concurrentViewers), 100);
  const minViewers = Math.min(...series.map((p) => p.concurrentViewers), 0);
  const range = Math.max(40, maxViewers - minViewers);

  const chartW = 640;
  const chartH = 180;
  const linePoints = series
    .map((pt, i) => {
      const x = series.length > 1 ? (i / (series.length - 1)) * chartW : chartW;
      const y = chartH - 18 - ((pt.concurrentViewers - minViewers) / range) * (chartH - 36);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPoints = `0,${chartH} ${linePoints} ${chartW},${chartH}`;

  // SVG Retention Chart geometry
  const retW = 460;
  const retH = 160;
  const retPoints = retentionSeries
    .map((val, idx) => {
      const x = (idx / 9) * retW;
      const y = retH - 16 - (val / 100) * (retH - 30);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const retArea = `0,${retH} ${retPoints} ${retW},${retH}`;

  return (
    <div className="space-y-6">
      {/* Live Stream Telemetry Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F2430] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold text-white">Real-Time Global Creator Telemetry</h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono ${
                wsConnected ? 'text-[#16A34A]' : 'text-[#D97706]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              {wsConnected ? 'WebSocket Connected' : 'Reconnecting'}
            </span>
          </div>
          <p className="text-xs text-[#8E95A5]">
            Live concurrency, adaptive bitrate throughput, edge POP latency, and tag-level discoverability metrics.
          </p>
        </div>

        <button
          type="button"
          disabled={togglingSim}
          onClick={async () => {
            setTogglingSim(true);
            await onToggleSimulation(!snapshot.simulationActive);
            setTogglingSim(false);
          }}
          className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            snapshot.simulationActive
              ? 'bg-[#E54826] text-white border-[#E54826] hover:bg-[#D43D1D]'
              : 'bg-[#12151C] text-[#D1D5DB] border-[#2B3242] hover:text-white hover:border-[#E54826]'
          }`}
        >
          {snapshot.simulationActive ? 'Stop Global Load Test' : 'Simulate Global Load'}
        </button>
      </div>

      {/* 4 Single-Elevation KPI Blocks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#12151C] border border-[#1F2430] rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-[#8E95A5]">Concurrent Viewers</div>
          <div className="text-2xl font-semibold font-mono text-white tabular-nums">
            {snapshot.concurrentViewers.toLocaleString()}
          </div>
          <div className="text-xs font-mono text-[#16A34A] tabular-nums">
            Across {snapshot.regions.length} global edge POPs
          </div>
        </div>

        <div className="bg-[#12151C] border border-[#1F2430] rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-[#8E95A5]">Total Watch Hours</div>
          <div className="text-2xl font-semibold font-mono text-white tabular-nums">
            {snapshot.totalWatchHours.toLocaleString()} hrs
          </div>
          <div className="text-xs font-mono text-[#8E95A5] tabular-nums">
            {snapshot.totalViews.toLocaleString()} cumulative plays
          </div>
        </div>

        <div className="bg-[#12151C] border border-[#1F2430] rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-[#8E95A5]">Avg Stream Bitrate</div>
          <div className="text-2xl font-semibold font-mono text-white tabular-nums">
            {snapshot.avgBitrateMbps.toFixed(1)} Mbps
          </div>
          <div className="text-xs font-mono text-[#8E95A5] tabular-nums">
            44% delivering in 2160p 4K
          </div>
        </div>

        <div className="bg-[#12151C] border border-[#1F2430] rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-[#8E95A5]">Avg Completion Rate</div>
          <div className="text-2xl font-semibold font-mono text-white tabular-nums">
            {snapshot.avgRetentionPct.toFixed(1)}%
          </div>
          <div className="text-xs font-mono text-[#8E95A5] tabular-nums">
            {series[series.length - 1]?.bufferRatioPct ?? 0.2}% rebuffer ratio
          </div>
        </div>
      </div>

      {/* Live Concurrency Chart + Global Edge POP Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#E54826]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">Live Concurrent Viewers & Throughput</h3>
            </div>
            <span className="text-xs font-mono text-[#8E95A5] tabular-nums">
              {series[series.length - 1]?.throughputMbps ?? 0} Gbps aggregate
            </span>
          </div>

          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-48 overflow-visible" role="img" aria-label="Concurrent viewers time series">
              <defs>
                <linearGradient id="d9ViewersGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E54826" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#E54826" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((pct) => (
                <line
                  key={pct}
                  x1={0}
                  y1={chartH * pct}
                  x2={chartW}
                  y2={chartH * pct}
                  stroke="#1F2430"
                  strokeDasharray="3 3"
                />
              ))}
              <polygon points={areaPoints} fill="url(#d9ViewersGrad)" />
              <polyline
                points={linePoints}
                fill="none"
                stroke="#E54826"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7385] tabular-nums">
            <span>{series[0]?.timestamp}</span>
            <span>Real-time 3s server window</span>
            <span>{series[series.length - 1]?.timestamp}</span>
          </div>
        </div>

        {/* Regional Edge Breakdown Table */}
        <div className="xl:col-span-5 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#E54826]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">Global Edge POPs</h3>
            </div>
            <span className="text-xs font-mono text-[#8E95A5]">Latency / Share</span>
          </div>

          <div className="divide-y divide-[#1A1F2A]">
            {snapshot.regions.map((r) => (
              <div key={r.regionCode} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#E5E7EB] font-medium truncate">{r.regionName}</span>
                    <span className="font-mono text-white tabular-nums">{r.activeViewers.toLocaleString()}</span>
                  </div>
                  <div className="h-1.5 bg-[#0B0D11] rounded-full overflow-hidden">
                    <div className="h-full bg-[#E54826]" style={{ width: `${r.sharePct}%` }} />
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-[#8E95A5] w-20 shrink-0">
                  <div>{r.avgLatencyMs} ms</div>
                  <div className="text-[11px] text-[#6B7385]">{r.sharePct}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Retention Curve + Live Playback Event Stream */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Audience Retention Curve</h3>
            <select
              value={selectedRetentionVideoId}
              onChange={(e) => setSelectedRetentionVideoId(e.target.value)}
              aria-label="Filter retention by video"
              className="bg-[#0B0D11] border border-[#1F2430] text-xs text-[#D1D5DB] rounded px-2 py-1 max-w-[200px] truncate focus:outline-none focus:border-[#E54826]"
            >
              <option value="all">All Catalog Videos</option>
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          </div>

          <svg viewBox={`0 0 ${retW} ${retH}`} className="w-full h-40" role="img" aria-label="Audience retention curve">
            <defs>
              <linearGradient id="d9RetGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16A34A" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#16A34A" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <polygon points={retArea} fill="url(#d9RetGrad)" />
            <polyline points={retPoints} fill="none" stroke="#16A34A" strokeWidth="2" strokeLinejoin="round" />
          </svg>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7385] tabular-nums">
            <span>0% Start</span>
            <span>50% Midpoint ({retentionSeries[4]}%)</span>
            <span>100% End ({retentionSeries[9]}%)</span>
          </div>
        </div>

        {/* Live Telemetry Event Feed */}
        <div className="xl:col-span-7 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Live Playback & Ingest Stream</h3>
            <span className="text-xs font-mono text-[#6B7385] tabular-nums">
              Latest {Math.min(6, snapshot.recentEvents.length)} events
            </span>
          </div>

          <div className="divide-y divide-[#1A1F2A]">
            {snapshot.recentEvents.slice(0, 6).map((evt) => {
              const targetVideo = videos.find((v) => v.id === evt.videoId);
              return (
                <div key={evt.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[#E54826] shrink-0">{evt.regionCode}</span>
                      <span className="font-mono text-[#8E95A5] shrink-0">{evt.quality}</span>
                      {targetVideo ? (
                        <button
                          type="button"
                          onClick={() => onOpenVideo(targetVideo)}
                          className="text-white font-medium hover:text-[#FF785A] truncate cursor-pointer text-left"
                        >
                          {evt.videoTitle}
                        </button>
                      ) : (
                        <span className="text-white font-medium truncate">{evt.videoTitle}</span>
                      )}
                    </div>
                    <div className="text-[#8E95A5] truncate">{evt.detail}</div>
                  </div>
                  <span className="font-mono text-[11px] text-[#6B7385] tabular-nums shrink-0">
                    {evt.timestamp.slice(11, 19)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tag Discoverability & Category Performance Table */}
      <div className="bg-[#12151C] border border-[#1F2430] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1F2430] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#E54826]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">Tag Discoverability & Engagement Breakdown</h3>
          </div>
          <span className="text-xs text-[#8E95A5]">Click any tag to inspect matching videos</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1F2430] text-[11px] font-medium text-[#8E95A5] bg-[#0E1117]">
                <th className="py-2.5 px-5">Tag</th>
                <th className="py-2.5 px-4">Categories</th>
                <th className="py-2.5 px-4 text-right">Videos</th>
                <th className="py-2.5 px-4 text-right">Total Views</th>
                <th className="py-2.5 px-4 text-right">Avg Retention</th>
                <th className="py-2.5 px-5 text-right">Top Bitrate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2A] text-xs">
              {snapshot.topTags.map((row) => (
                <tr key={row.tag} className="hover:bg-[#161A23] transition-colors">
                  <td className="py-2.5 px-5">
                    <button
                      type="button"
                      onClick={() => onSelectTagFilter(row.tag)}
                      className="font-mono text-[#FF785A] hover:underline cursor-pointer"
                    >
                      #{row.tag}
                    </button>
                  </td>
                  <td className="py-2.5 px-4 text-[#9CA3AF]">{row.categories.join(', ')}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#E5E7EB]">{row.videoCount}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#E5E7EB]">
                    {row.totalViews.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#16A34A]">
                    {row.avgRetentionPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[#9CA3AF]">
                    {row.avgBitrateMbps.toFixed(1)} Mbps
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
