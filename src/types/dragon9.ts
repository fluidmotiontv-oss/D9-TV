export type CategoryId =
  | 'Cinematography'
  | 'Architecture'
  | 'Sound Design'
  | 'Documentary'
  | 'Craft & Process'
  | 'Technology';

export const CATEGORIES: CategoryId[] = [
  'Cinematography',
  'Architecture',
  'Sound Design',
  'Documentary',
  'Craft & Process',
  'Technology',
];

export type QualityLabel = '2160p' | '1080p' | '720p' | '480p';

export interface VideoRendition {
  quality: QualityLabel;
  width: number;
  height: number;
  bitrateKbps: number;
  codec: string;
  fileSizeBytes: number;
  ready: boolean;
}

export interface VideoAsset {
  id: string;
  title: string;
  description: string;
  creatorName: string;
  creatorRegion: string;
  category: CategoryId;
  tags: string[];
  thumbnailUrl: string;
  durationSec: number;
  maxQuality: QualityLabel;
  renditions: VideoRendition[];
  views: number;
  watchTimeSec: number;
  avgRetentionPct: number;
  retentionCurve: number[]; // 10 buckets (0%..100%)
  uploadedAt: string;
  status: 'ready' | 'transcoding';
}

export interface TagStat {
  tag: string;
  videoCount: number;
  totalViews: number;
  avgRetentionPct: number;
  avgBitrateMbps: number;
  categories: CategoryId[];
}

export interface RegionalEdgeMetric {
  regionCode: string;
  regionName: string;
  activeViewers: number;
  avgLatencyMs: number;
  bandwidthMbps: number;
  sharePct: number;
}

export interface TimeSeriesPoint {
  timestamp: string;
  concurrentViewers: number;
  throughputMbps: number;
  bufferRatioPct: number;
}

export interface LiveTelemetryEvent {
  id: string;
  timestamp: string;
  type: 'view_start' | 'quality_switch' | 'seek' | 'complete' | 'upload';
  videoId: string;
  videoTitle: string;
  regionCode: string;
  quality: QualityLabel;
  detail: string;
}

export interface AnalyticsSnapshot {
  concurrentViewers: number;
  totalViews: number;
  totalWatchHours: number;
  avgBitrateMbps: number;
  avgRetentionPct: number;
  simulationActive: boolean;
  regions: RegionalEdgeMetric[];
  series: TimeSeriesPoint[];
  qualityDistribution: Array<{
    quality: QualityLabel;
    sharePct: number;
    viewers: number;
  }>;
  recentEvents: LiveTelemetryEvent[];
  topTags: TagStat[];
}

export type WorkspaceView = 'library' | 'player' | 'analytics' | 'upload';
