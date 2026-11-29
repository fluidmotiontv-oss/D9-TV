import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AnalyticsSnapshot,
  CategoryId,
  LiveTelemetryEvent,
  QualityLabel,
  RegionalEdgeMetric,
  TagStat,
  TimeSeriesPoint,
  VideoAsset,
  VideoRendition,
} from './src/types/dragon9.ts';

const execFileAsync = promisify(execFile);
const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'dragon9-db.json');
const UPLOAD_RAW_DIR = path.join(ROOT_DIR, 'uploads', 'raw');
const MEDIA_STREAMS_DIR = path.join(ROOT_DIR, 'media', 'streams');
const MEDIA_THUMBS_DIR = path.join(ROOT_DIR, 'media', 'thumbs');

for (const dir of [DATA_DIR, UPLOAD_RAW_DIR, MEDIA_STREAMS_DIR, MEDIA_THUMBS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

interface PersistedDb {
  videos: VideoAsset[];
  regions: RegionalEdgeMetric[];
  series: TimeSeriesPoint[];
  recentEvents: LiveTelemetryEvent[];
  simulationActive: boolean;
}

const DEFAULT_REGIONS: RegionalEdgeMetric[] = [
  { regionCode: 'TYO', regionName: 'Tokyo · ap-northeast', activeViewers: 418, avgLatencyMs: 18, bandwidthMbps: 4820, sharePct: 26 },
  { regionCode: 'FRA', regionName: 'Frankfurt · eu-central', activeViewers: 356, avgLatencyMs: 22, bandwidthMbps: 4110, sharePct: 22 },
  { regionCode: 'IAD', regionName: 'Virginia · us-east', activeViewers: 388, avgLatencyMs: 19, bandwidthMbps: 4540, sharePct: 24 },
  { regionCode: 'SIN', regionName: 'Singapore · ap-south', activeViewers: 214, avgLatencyMs: 24, bandwidthMbps: 2390, sharePct: 13 },
  { regionCode: 'LHR', regionName: 'London · eu-west', activeViewers: 148, avgLatencyMs: 21, bandwidthMbps: 1680, sharePct: 9 },
  { regionCode: 'GRU', regionName: 'São Paulo · sa-east', activeViewers: 96, avgLatencyMs: 34, bandwidthMbps: 1020, sharePct: 6 },
];

function createInitialSeries(): TimeSeriesPoint[] {
  const now = Date.now();
  const points: TimeSeriesPoint[] = [];
  for (let i = 23; i >= 0; i--) {
    const t = new Date(now - i * 5000);
    const label = t.toISOString().slice(11, 19);
    const wave = Math.sin(i * 0.45) * 65 + Math.cos(i * 0.25) * 30;
    const viewers = Math.max(980, Math.round(1560 + wave));
    points.push({
      timestamp: label,
      concurrentViewers: viewers,
      throughputMbps: Number((viewers * 0.0114).toFixed(1)),
      bufferRatioPct: Number((0.18 + Math.abs(Math.sin(i * 0.3)) * 0.14).toFixed(2)),
    });
  }
  return points;
}

const SEED_VIDEOS: Array<VideoAsset & { sourceImage?: string }> = [
  {
    id: 'd9-tokyo-rain',
    title: 'Shinjuku Rain: Anamorphic 4K Night Study',
    description:
      'Handheld anamorphic nocturnal study through Shinjuku and Omoide Yokocho. Mastered in 10-bit ProRes 422 HQ with multi-layer wet-asphalt specular grading.',
    creatorName: 'Elena Vance',
    creatorRegion: 'Tokyo · TYO',
    category: 'Cinematography',
    tags: ['anamorphic', 'tokyo', 'night-rain', '4k-master', 'color-grade'],
    thumbnailUrl: '/src/assets/images/thumb_tokyo_cinema_1795754429538.jpg',
    sourceImage: path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_tokyo_cinema_1795754429538.jpg'),
    durationSec: 12,
    maxQuality: '2160p',
    renditions: [
      { quality: '2160p', width: 3840, height: 2160, bitrateKbps: 24500, codec: 'H.264 High@L5.1', fileSizeBytes: 36750000, ready: true },
      { quality: '1080p', width: 1920, height: 1080, bitrateKbps: 8400, codec: 'H.264 High@L4.1', fileSizeBytes: 12600000, ready: true },
      { quality: '720p', width: 1280, height: 720, bitrateKbps: 4200, codec: 'H.264 Main@L3.1', fileSizeBytes: 6300000, ready: true },
      { quality: '480p', width: 854, height: 480, bitrateKbps: 1800, codec: 'H.264 Main@L3.0', fileSizeBytes: 2700000, ready: true },
    ],
    views: 48920,
    watchTimeSec: 518552,
    avgRetentionPct: 86.4,
    retentionCurve: [100, 97, 95, 92, 90, 88, 86, 84, 81, 78],
    uploadedAt: '2026-11-24T14:20:00.000Z',
    status: 'ready',
  },
  {
    id: 'd9-nordic-fjord',
    title: 'Aurland Studio: Concrete & Timber in Fog',
    description:
      'Architectural monograph examining cantilevered board-formed concrete and untreated larch overlooking the Aurlandsfjord under diffused overcast sky.',
    creatorName: 'Henrik Solberg',
    creatorRegion: 'Oslo · FRA',
    category: 'Architecture',
    tags: ['nordic-design', 'concrete', 'brutalism', '4k-master', 'spatial'],
    thumbnailUrl: '/src/assets/images/thumb_nordic_arch_1795754429831.jpg',
    sourceImage: path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_nordic_arch_1795754429831.jpg'),
    durationSec: 12,
    maxQuality: '2160p',
    renditions: [
      { quality: '2160p', width: 3840, height: 2160, bitrateKbps: 22100, codec: 'H.264 High@L5.1', fileSizeBytes: 33150000, ready: true },
      { quality: '1080p', width: 1920, height: 1080, bitrateKbps: 7800, codec: 'H.264 High@L4.1', fileSizeBytes: 11700000, ready: true },
      { quality: '720p', width: 1280, height: 720, bitrateKbps: 3900, codec: 'H.264 Main@L3.1', fileSizeBytes: 5850000, ready: true },
      { quality: '480p', width: 854, height: 480, bitrateKbps: 1650, codec: 'H.264 Main@L3.0', fileSizeBytes: 2475000, ready: true },
    ],
    views: 31450,
    watchTimeSec: 320790,
    avgRetentionPct: 82.1,
    retentionCurve: [100, 96, 93, 90, 86, 83, 80, 77, 74, 71],
    uploadedAt: '2026-11-22T09:15:00.000Z',
    status: 'ready',
  },
  {
    id: 'd9-modular-patch',
    title: 'West Coast Synthesis: Harmonic Patch Session 04',
    description:
      'Live single-take patch exploration on a custom Buchla-inspired modular system recorded at 96kHz/24-bit alongside 4K overhead macro cinematography.',
    creatorName: 'Kenji Takahashi',
    creatorRegion: 'Berlin · FRA',
    category: 'Sound Design',
    tags: ['modular-synth', 'analog-audio', 'studio-session', 'spatial', '96khz'],
    thumbnailUrl: '/src/assets/images/thumb_modular_synth_1795754429211.jpg',
    sourceImage: path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_modular_synth_1795754429211.jpg'),
    durationSec: 12,
    maxQuality: '2160p',
    renditions: [
      { quality: '2160p', width: 3840, height: 2160, bitrateKbps: 20400, codec: 'H.264 High@L5.1', fileSizeBytes: 30600000, ready: true },
      { quality: '1080p', width: 1920, height: 1080, bitrateKbps: 7400, codec: 'H.264 High@L4.1', fileSizeBytes: 11100000, ready: true },
      { quality: '720p', width: 1280, height: 720, bitrateKbps: 3700, codec: 'H.264 Main@L3.1', fileSizeBytes: 5550000, ready: true },
      { quality: '480p', width: 854, height: 480, bitrateKbps: 1600, codec: 'H.264 Main@L3.0', fileSizeBytes: 2400000, ready: true },
    ],
    views: 27810,
    watchTimeSec: 294786,
    avgRetentionPct: 88.7,
    retentionCurve: [100, 98, 96, 94, 92, 90, 88, 86, 84, 81],
    uploadedAt: '2026-11-20T18:40:00.000Z',
    status: 'ready',
  },
  {
    id: 'd9-dolomites-ridge',
    title: 'Alta Via: First Light on Passo Giau',
    description:
      'High-altitude documentary portrait following alpine ridge traverses in the Italian Dolomites, captured on medium-format digital cinema bodies.',
    creatorName: 'Clara Rossi',
    creatorRegion: 'Milan · FRA',
    category: 'Documentary',
    tags: ['alpine', 'dolomites', 'expedition', '4k-master', 'natural-light'],
    thumbnailUrl: '/src/assets/images/thumb_alpine_ridge_1795754430666.jpg',
    sourceImage: path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_alpine_ridge_1795754430666.jpg'),
    durationSec: 12,
    maxQuality: '2160p',
    renditions: [
      { quality: '2160p', width: 3840, height: 2160, bitrateKbps: 26200, codec: 'H.264 High@L5.1', fileSizeBytes: 39300000, ready: true },
      { quality: '1080p', width: 1920, height: 1080, bitrateKbps: 9100, codec: 'H.264 High@L4.1', fileSizeBytes: 13650000, ready: true },
      { quality: '720p', width: 1280, height: 720, bitrateKbps: 4500, codec: 'H.264 Main@L3.1', fileSizeBytes: 6750000, ready: true },
      { quality: '480p', width: 854, height: 480, bitrateKbps: 1900, codec: 'H.264 Main@L3.0', fileSizeBytes: 2850000, ready: true },
    ],
    views: 64190,
    watchTimeSec: 693252,
    avgRetentionPct: 90.2,
    retentionCurve: [100, 99, 97, 95, 93, 91, 89, 87, 85, 83],
    uploadedAt: '2026-11-18T06:30:00.000Z',
    status: 'ready',
  },
  {
    id: 'd9-kyoto-stoneware',
    title: 'Kuro-Raku: Wheel Throwing in Uji',
    description:
      'Intimate study of black stoneware shaping and wood-ash glaze preparation in an heirloom workshop outside Kyoto, lit purely by north-facing shoji windows.',
    creatorName: 'Sora Watanabe',
    creatorRegion: 'Kyoto · TYO',
    category: 'Craft & Process',
    tags: ['ceramics', 'kyoto', 'artisan', 'natural-light', 'documentary-short'],
    thumbnailUrl: '/src/assets/images/thumb_ceramic_craft_1795754430160.jpg',
    sourceImage: path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_ceramic_craft_1795754430160.jpg'),
    durationSec: 12,
    maxQuality: '1080p',
    renditions: [
      { quality: '1080p', width: 1920, height: 1080, bitrateKbps: 8100, codec: 'H.264 High@L4.1', fileSizeBytes: 12150000, ready: true },
      { quality: '720p', width: 1280, height: 720, bitrateKbps: 4100, codec: 'H.264 Main@L3.1', fileSizeBytes: 6150000, ready: true },
      { quality: '480p', width: 854, height: 480, bitrateKbps: 1750, codec: 'H.264 Main@L3.0', fileSizeBytes: 2625000, ready: true },
    ],
    views: 22480,
    watchTimeSec: 215808,
    avgRetentionPct: 79.5,
    retentionCurve: [100, 95, 91, 87, 84, 80, 77, 74, 70, 67],
    uploadedAt: '2026-11-15T11:05:00.000Z',
    status: 'ready',
  },
];

const SEED_EVENTS: LiveTelemetryEvent[] = [
  {
    id: 'evt-1',
    timestamp: new Date(Date.now() - 18000).toISOString(),
    type: 'view_start',
    videoId: 'd9-dolomites-ridge',
    videoTitle: 'Alta Via: First Light on Passo Giau',
    regionCode: 'FRA',
    quality: '2160p',
    detail: 'Started 4K adaptive stream via Frankfurt edge',
  },
  {
    id: 'evt-2',
    timestamp: new Date(Date.now() - 12000).toISOString(),
    type: 'quality_switch',
    videoId: 'd9-tokyo-rain',
    videoTitle: 'Shinjuku Rain: Anamorphic 4K Night Study',
    regionCode: 'TYO',
    quality: '2160p',
    detail: 'ABR upgraded stream from 1080p to 2160p (24.5 Mbps)',
  },
  {
    id: 'evt-3',
    timestamp: new Date(Date.now() - 6000).toISOString(),
    type: 'view_start',
    videoId: 'd9-modular-patch',
    videoTitle: 'West Coast Synthesis: Harmonic Patch Session 04',
    regionCode: 'IAD',
    quality: '1080p',
    detail: 'Started 1080p stream via Virginia edge',
  },
];

function loadDb(): PersistedDb {
  if (fs.existsSync(DB_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as PersistedDb;
      if (Array.isArray(parsed.videos) && parsed.videos.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  const initial: PersistedDb = {
    videos: SEED_VIDEOS.map(({ sourceImage: _s, ...v }) => v),
    regions: DEFAULT_REGIONS,
    series: createInitialSeries(),
    recentEvents: SEED_EVENTS,
    simulationActive: false,
  };
  saveDb(initial);
  return initial;
}

function saveDb(db: PersistedDb) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

const db: PersistedDb = loadDb();

function normalizeTags(raw: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((t) => String(t));
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed.map((t) => String(t));
      } catch {
        list = trimmed.split(',');
      }
    } else {
      list = trimmed.split(',');
    }
  }
  const normalized = list
    .map((t) =>
      t
        .toLowerCase()
        .trim()
        .replace(/^#+/, '')
        .replace(/[^a-z0-9-\s]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
    )
    .filter((t) => t.length >= 2 && t.length <= 32);
  return Array.from(new Set(normalized)).slice(0, 12);
}

function getStreamFilePath(videoId: string, quality: QualityLabel): string {
  return path.join(MEDIA_STREAMS_DIR, `${videoId}_${quality}.mp4`);
}

function resolvePlayableFile(videoId: string, requestedQuality: QualityLabel): { filePath: string; actualQuality: QualityLabel } | null {
  const order: QualityLabel[] =
    requestedQuality === '2160p'
      ? ['2160p', '1080p', '720p', '480p']
      : requestedQuality === '1080p'
      ? ['1080p', '720p', '480p', '2160p']
      : requestedQuality === '720p'
      ? ['720p', '1080p', '480p', '2160p']
      : ['480p', '720p', '1080p', '2160p'];

  for (const q of order) {
    const p = getStreamFilePath(videoId, q);
    if (fs.existsSync(p) && fs.statSync(p).size > 1024) {
      return { filePath: p, actualQuality: q };
    }
  }
  const fallbackOrig = path.join(MEDIA_STREAMS_DIR, `${videoId}_original.mp4`);
  if (fs.existsSync(fallbackOrig) && fs.statSync(fallbackOrig).size > 1024) {
    return { filePath: fallbackOrig, actualQuality: requestedQuality };
  }
  return null;
}

const synthesisInFlight = new Map<string, Promise<void>>();

async function synthesizeVideoRenditionFromImage(
  imagePath: string,
  outPath: string,
  width: number,
  height: number,
  bitrateKbps: number,
  freqHz: number
): Promise<void> {
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) return;
  if (!fs.existsSync(imagePath)) return;

  const tmpOut = `${outPath}.part.mp4`;
  // Smooth cinematic subtle zoom + warm dual-sine ambient audio bed, faststart MP4
  const filterVideo = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},zoompan=z='min(zoom+0.0008,1.08)':d=300:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=25,format=yuv420p`;
  const audioInput = `sine=frequency=${freqHz}:sample_rate=44100:duration=12`;

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-loop',
        '1',
        '-i',
        imagePath,
        '-f',
        'lavfi',
        '-i',
        audioInput,
        '-t',
        '12',
        '-vf',
        filterVideo,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-b:v',
        `${bitrateKbps}k`,
        '-maxrate',
        `${Math.round(bitrateKbps * 1.25)}k`,
        '-bufsize',
        `${bitrateKbps * 2}k`,
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-af',
        'volume=0.04,afade=t=in:st=0:d=1.2,afade=t=out:st=10.5:d=1.5',
        '-movflags',
        '+faststart',
        '-shortest',
        tmpOut,
      ],
      { timeout: 60000 }
    );
    fs.renameSync(tmpOut, outPath);
  } catch (err) {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    console.error('FFmpeg synthesis error:', err);
  }
}

async function ensureSeedMediaAssets() {
  const freqs = [174, 220, 261, 196, 146];
  for (let idx = 0; idx < SEED_VIDEOS.length; idx++) {
    const seed = SEED_VIDEOS[idx];
    if (!seed.sourceImage || !fs.existsSync(seed.sourceImage)) continue;
    // Synthesize 720p first for instant playback, then 1080p, 480p, 2160p
    const tiers: Array<{ q: QualityLabel; w: number; h: number; br: number }> = [
      { q: '720p', w: 1280, h: 720, br: 3200 },
      { q: '480p', w: 854, h: 480, br: 1500 },
      { q: '1080p', w: 1920, h: 1080, br: 6200 },
    ];
    for (const tier of tiers) {
      const target = getStreamFilePath(seed.id, tier.q);
      const key = `${seed.id}_${tier.q}`;
      if (!fs.existsSync(target) && !synthesisInFlight.has(key)) {
        const p = synthesizeVideoRenditionFromImage(seed.sourceImage, target, tier.w, tier.h, tier.br, freqs[idx % freqs.length]);
        synthesisInFlight.set(key, p);
        await p;
        synthesisInFlight.delete(key);
      }
    }
  }
}

function computeTagStats(videos: VideoAsset[]): TagStat[] {
  const map = new Map<
    string,
    {
      videoCount: number;
      totalViews: number;
      retentionSum: number;
      bitrateSum: number;
      categories: Set<CategoryId>;
    }
  >();

  for (const video of videos) {
    const topBitrateMbps =
      video.renditions.length > 0 ? Math.max(...video.renditions.map((r) => r.bitrateKbps)) / 1000 : 8.0;
    for (const tag of video.tags) {
      const existing = map.get(tag) ?? {
        videoCount: 0,
        totalViews: 0,
        retentionSum: 0,
        bitrateSum: 0,
        categories: new Set<CategoryId>(),
      };
      existing.videoCount += 1;
      existing.totalViews += video.views;
      existing.retentionSum += video.avgRetentionPct;
      existing.bitrateSum += topBitrateMbps;
      existing.categories.add(video.category);
      map.set(tag, existing);
    }
  }

  return Array.from(map.entries())
    .map(([tag, agg]) => ({
      tag,
      videoCount: agg.videoCount,
      totalViews: agg.totalViews,
      avgRetentionPct: Number((agg.retentionSum / agg.videoCount).toFixed(1)),
      avgBitrateMbps: Number((agg.bitrateSum / agg.videoCount).toFixed(1)),
      categories: Array.from(agg.categories),
    }))
    .sort((a, b) => b.totalViews - a.totalViews);
}

function buildAnalyticsSnapshot(): AnalyticsSnapshot {
  const totalViews = db.videos.reduce((acc, v) => acc + v.views, 0);
  const totalWatchHours = Number((db.videos.reduce((acc, v) => acc + v.watchTimeSec, 0) / 3600).toFixed(1));
  const avgRetentionPct =
    db.videos.length > 0
      ? Number((db.videos.reduce((acc, v) => acc + v.avgRetentionPct, 0) / db.videos.length).toFixed(1))
      : 0;

  const concurrentViewers = db.regions.reduce((acc, r) => acc + r.activeViewers, 0);
  const totalBw = db.regions.reduce((acc, r) => acc + r.bandwidthMbps, 0);
  const avgBitrateMbps = concurrentViewers > 0 ? Number((totalBw / concurrentViewers).toFixed(1)) : 11.4;

  const regions = db.regions.map((r) => ({
    ...r,
    sharePct: concurrentViewers > 0 ? Math.round((r.activeViewers / concurrentViewers) * 100) : 0,
  }));

  const qualityDistribution: AnalyticsSnapshot['qualityDistribution'] = [
    { quality: '2160p', sharePct: 44, viewers: Math.round(concurrentViewers * 0.44) },
    { quality: '1080p', sharePct: 37, viewers: Math.round(concurrentViewers * 0.37) },
    { quality: '720p', sharePct: 14, viewers: Math.round(concurrentViewers * 0.14) },
    { quality: '480p', sharePct: 5, viewers: Math.max(1, Math.round(concurrentViewers * 0.05)) },
  ];

  return {
    concurrentViewers,
    totalViews,
    totalWatchHours,
    avgBitrateMbps,
    avgRetentionPct,
    simulationActive: db.simulationActive,
    regions,
    series: db.series,
    qualityDistribution,
    recentEvents: db.recentEvents.slice(0, 24),
    topTags: computeTagStats(db.videos),
  };
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_RAW_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.mp4';
    cb(null, `upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: 500 * 1024 * 1024 },
});

async function probeAndTranscodeUpload(video: VideoAsset, rawFilePath: string) {
  let width = 1920;
  let height = 1080;
  let durationSec = 15;
  let hasVideoStream = false;

  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,duration:format=duration',
      '-of',
      'json',
      rawFilePath,
    ]);
    const info = JSON.parse(stdout);
    const stream = info?.streams?.[0];
    if (stream) {
      hasVideoStream = true;
      width = Number(stream.width) || 1920;
      height = Number(stream.height) || 1080;
      durationSec = Math.max(1, Math.round(Number(stream.duration || info?.format?.duration || 15)));
    }
  } catch {
    // Non-probeable synthetic upload; fallback handled gracefully
  }

  const origCopyPath = path.join(MEDIA_STREAMS_DIR, `${video.id}_original.mp4`);
  try {
    fs.copyFileSync(rawFilePath, origCopyPath);
  } catch {
    // ignore
  }

  if (hasVideoStream) {
    // Extract real thumbnail frame
    const thumbFile = path.join(MEDIA_THUMBS_DIR, `${video.id}.jpg`);
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        rawFilePath,
        '-ss',
        '00:00:00.5',
        '-vframes',
        '1',
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720',
        thumbFile,
      ]);
      if (fs.existsSync(thumbFile)) {
        video.thumbnailUrl = `/media/thumbs/${video.id}.jpg`;
      }
    } catch {
      // keep fallback thumbnail
    }

    const detectedMax: QualityLabel =
      height >= 2160 ? '2160p' : height >= 1080 ? '1080p' : height >= 720 ? '720p' : '480p';
    video.maxQuality = detectedMax;
    video.durationSec = durationSec;

    // Transcode 720p and 1080p MP4 faststart variants in background
    const targets: Array<{ q: QualityLabel; w: number; h: number; br: number }> = [
      { q: '720p', w: 1280, h: 720, br: 3400 },
      { q: '480p', w: 854, h: 480, br: 1600 },
    ];
    if (height >= 1080) {
      targets.unshift({ q: '1080p', w: 1920, h: 1080, br: 6800 });
    }

    const builtRenditions: VideoRendition[] = [];
    for (const t of targets) {
      const out = getStreamFilePath(video.id, t.q);
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            rawFilePath,
            '-vf',
            `scale=${t.w}:${t.h}:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-b:v',
            `${t.br}k`,
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            out,
          ],
          { timeout: 120000 }
        );
        const stat = fs.statSync(out);
        builtRenditions.push({
          quality: t.q,
          width: t.w,
          height: t.h,
          bitrateKbps: t.br,
          codec: 'H.264 High@L4.1',
          fileSizeBytes: stat.size,
          ready: true,
        });
      } catch {
        // Fallback to raw original
      }
    }

    if (builtRenditions.length > 0) {
      video.renditions = builtRenditions;
    }
  } else {
    // Synthesize a playable stream from the default studio thumbnail so even synthetic test blobs play
    const fallbackImg = path.join(ROOT_DIR, 'src', 'assets', 'images', 'thumb_tokyo_cinema_1795754429538.jpg');
    await synthesizeVideoRenditionFromImage(fallbackImg, getStreamFilePath(video.id, '720p'), 1280, 720, 3200, 220);
  }

  video.status = 'ready';
  saveDb(db);
  broadcastWs({ type: 'catalog:video_updated', video });
}

const wsClients = new Set<WebSocket>();

function broadcastWs(payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/media', express.static(path.join(ROOT_DIR, 'media')));

  // --- Video Catalog & Tag Discovery APIs ---
  app.get('/api/videos', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const tagsParam = typeof req.query.tags === 'string' ? req.query.tags : '';
    const matchMode = req.query.match === 'all' ? 'all' : 'any';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';

    const filterTags = normalizeTags(tagsParam);
    let results = [...db.videos];

    if (category && category !== 'All') {
      results = results.filter((v) => v.category === category);
    }

    if (filterTags.length > 0) {
      results = results.filter((v) =>
        matchMode === 'all'
          ? filterTags.every((t) => v.tags.includes(t))
          : filterTags.some((t) => v.tags.includes(t))
      );
    }

    if (q) {
      results = results.filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          v.creatorName.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q) ||
          v.tags.some((t) => t.includes(q))
      );
    }

    if (sort === 'views') {
      results.sort((a, b) => b.views - a.views);
    } else if (sort === 'retention') {
      results.sort((a, b) => b.avgRetentionPct - a.avgRetentionPct);
    } else if (sort === 'bitrate') {
      results.sort((a, b) => {
        const maxA = Math.max(0, ...a.renditions.map((r) => r.bitrateKbps));
        const maxB = Math.max(0, ...b.renditions.map((r) => r.bitrateKbps));
        return maxB - maxA;
      });
    } else {
      results.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
    }

    res.json({ videos: results, total: db.videos.length });
  });

  app.get('/api/tags', (_req, res) => {
    res.json({ tags: computeTagStats(db.videos) });
  });

  app.post('/api/videos/upload', uploadMiddleware.single('file'), async (req, res) => {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const category = (typeof req.body.category === 'string' ? req.body.category.trim() : 'Cinematography') as CategoryId;
    const creatorName =
      typeof req.body.creatorName === 'string' && req.body.creatorName.trim()
        ? req.body.creatorName.trim()
        : 'Elena Vance';
    const maxQuality = (typeof req.body.maxQuality === 'string' ? req.body.maxQuality : '1080p') as QualityLabel;
    const tags = normalizeTags(req.body.tags);

    if (!title) {
      res.status(400).json({ error: 'Video title is required.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'A video file must be selected for upload.' });
      return;
    }

    const id = `d9-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const defaultThumbs: Record<string, string> = {
      Cinematography: '/src/assets/images/thumb_tokyo_cinema_1795754429538.jpg',
      Architecture: '/src/assets/images/thumb_nordic_arch_1795754429831.jpg',
      'Sound Design': '/src/assets/images/thumb_modular_synth_1795754429211.jpg',
      Documentary: '/src/assets/images/thumb_alpine_ridge_1795754430666.jpg',
      'Craft & Process': '/src/assets/images/thumb_ceramic_craft_1795754430160.jpg',
      Technology: '/src/assets/images/thumb_modular_synth_1795754429211.jpg',
    };

    const newVideo: VideoAsset = {
      id,
      title,
      description: description || 'Uploaded master video asset on dragon9 hosting framework.',
      creatorName,
      creatorRegion: 'Global Edge · IAD',
      category,
      tags: tags.length > 0 ? tags : ['uploaded-master', category.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
      thumbnailUrl: defaultThumbs[category] || defaultThumbs.Cinematography,
      durationSec: 12,
      maxQuality,
      renditions: [
        {
          quality: maxQuality,
          width: maxQuality === '2160p' ? 3840 : maxQuality === '1080p' ? 1920 : 1280,
          height: maxQuality === '2160p' ? 2160 : maxQuality === '1080p' ? 1080 : 720,
          bitrateKbps: maxQuality === '2160p' ? 22000 : maxQuality === '1080p' ? 8200 : 4100,
          codec: 'H.264 High@L4.1',
          fileSizeBytes: req.file.size,
          ready: true,
        },
        {
          quality: '720p',
          width: 1280,
          height: 720,
          bitrateKbps: 3800,
          codec: 'H.264 Main@L3.1',
          fileSizeBytes: Math.round(req.file.size * 0.55),
          ready: true,
        },
      ],
      views: 1,
      watchTimeSec: 12,
      avgRetentionPct: 92.0,
      retentionCurve: [100, 98, 96, 95, 93, 92, 90, 89, 88, 86],
      uploadedAt: new Date().toISOString(),
      status: 'transcoding',
    };

    db.videos.unshift(newVideo);

    const uploadEvent: LiveTelemetryEvent = {
      id: `evt-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'upload',
      videoId: newVideo.id,
      videoTitle: newVideo.title,
      regionCode: 'IAD',
      quality: newVideo.maxQuality,
      detail: `Ingested upload with ${newVideo.tags.length} tags (${newVideo.tags.join(', ')})`,
    };
    db.recentEvents.unshift(uploadEvent);
    db.recentEvents = db.recentEvents.slice(0, 40);
    saveDb(db);

    broadcastWs({ type: 'catalog:video_added', video: newVideo });
    broadcastWs({ type: 'analytics:event', event: uploadEvent, snapshot: buildAnalyticsSnapshot() });

    // Trigger FFmpeg probe + adaptive transcoding asynchronously
    void probeAndTranscodeUpload(newVideo, req.file.path);

    res.status(201).json({ video: newVideo });
  });

  app.patch('/api/videos/:id/tags', (req, res) => {
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    if (req.body.tags !== undefined) {
      video.tags = normalizeTags(req.body.tags);
    }
    if (typeof req.body.category === 'string' && req.body.category.trim()) {
      video.category = req.body.category.trim() as CategoryId;
    }
    if (typeof req.body.title === 'string' && req.body.title.trim()) {
      video.title = req.body.title.trim();
    }
    if (typeof req.body.description === 'string') {
      video.description = req.body.description.trim();
    }
    saveDb(db);
    broadcastWs({ type: 'catalog:video_updated', video });
    broadcastWs({ type: 'analytics:tick', snapshot: buildAnalyticsSnapshot() });
    res.json({ video });
  });

  app.delete('/api/videos/:id', (req, res) => {
    const idx = db.videos.findIndex((v) => v.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    const [removed] = db.videos.splice(idx, 1);
    saveDb(db);
    broadcastWs({ type: 'catalog:video_deleted', videoId: removed.id });
    res.json({ ok: true, id: removed.id });
  });

  // --- High-Resolution HTTP 206 Partial Content Streaming ---
  app.get('/api/stream/:id', async (req, res) => {
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Stream not found.' });
      return;
    }
    const requestedQuality = (typeof req.query.quality === 'string' ? req.query.quality : '1080p') as QualityLabel;
    let resolved = resolvePlayableFile(video.id, requestedQuality);

    // If initial synthesis for this seed video hasn't finished yet, synthesize 720p immediately on demand
    if (!resolved) {
      const seed = SEED_VIDEOS.find((s) => s.id === video.id);
      if (seed?.sourceImage) {
        const target = getStreamFilePath(video.id, '720p');
        await synthesizeVideoRenditionFromImage(seed.sourceImage, target, 1280, 720, 3200, 196);
        resolved = resolvePlayableFile(video.id, requestedQuality);
      }
    }

    if (!resolved) {
      res.status(404).json({ error: 'Video stream rendition is still encoding.' });
      return;
    }

    const stat = fs.statSync(resolved.filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? Math.min(parseInt(parts[1], 10), fileSize - 1) : Math.min(start + 1024 * 1024 * 2, fileSize - 1);
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(resolved.filePath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'video/mp4',
        'X-Dragon9-Quality': resolved.actualQuality,
      });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'X-Dragon9-Quality': resolved.actualQuality,
      });
      fs.createReadStream(resolved.filePath).pipe(res);
    }
  });

  // --- Real-Time Analytics APIs ---
  app.get('/api/analytics', (_req, res) => {
    res.json(buildAnalyticsSnapshot());
  });

  app.post('/api/analytics/event', (req, res) => {
    const { type, videoId, quality, regionCode, progressPct, watchSeconds } = req.body as {
      type: LiveTelemetryEvent['type'] | 'heartbeat';
      videoId: string;
      quality?: QualityLabel;
      regionCode?: string;
      progressPct?: number;
      watchSeconds?: number;
    };

    const video = db.videos.find((v) => v.id === videoId);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const q: QualityLabel = quality || video.maxQuality || '1080p';
    const region = db.regions.find((r) => r.regionCode === regionCode) || db.regions[0];

    if (type === 'view_start') {
      video.views += 1;
      region.activeViewers += 1;
      region.bandwidthMbps = Math.round(region.bandwidthMbps + (q === '2160p' ? 24 : q === '1080p' ? 8 : 4));
    } else if (type === 'heartbeat') {
      const addSec = Math.min(10, Math.max(1, Number(watchSeconds) || 3));
      video.watchTimeSec += addSec;
      if (typeof progressPct === 'number') {
        const bucketIdx = Math.min(9, Math.max(0, Math.floor(progressPct / 10)));
        video.retentionCurve[bucketIdx] = Math.min(100, Math.round(video.retentionCurve[bucketIdx] * 0.96 + 100 * 0.04));
        const avg = video.retentionCurve.reduce((a, b) => a + b, 0) / 10;
        video.avgRetentionPct = Number(avg.toFixed(1));
      }
    } else if (type === 'complete') {
      video.retentionCurve[9] = Math.min(100, Math.round(video.retentionCurve[9] * 0.9 + 10));
    }

    if (type !== 'heartbeat') {
      const detailMap: Record<string, string> = {
        view_start: `Started ${q} stream via ${region.regionName.split('·')[0].trim()} edge`,
        quality_switch: `Switched adaptive rendition to ${q}`,
        seek: `Scrubbed playhead to ${Math.round(progressPct || 0)}%`,
        complete: `Completed full playback in ${q}`,
      };

      const evt: LiveTelemetryEvent = {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        type,
        videoId: video.id,
        videoTitle: video.title,
        regionCode: region.regionCode,
        quality: q,
        detail: detailMap[type] || `Stream event (${q})`,
      };

      db.recentEvents.unshift(evt);
      db.recentEvents = db.recentEvents.slice(0, 40);

      const snapshot = buildAnalyticsSnapshot();
      broadcastWs({ type: 'analytics:event', event: evt, snapshot });
    } else {
      broadcastWs({ type: 'analytics:tick', snapshot: buildAnalyticsSnapshot() });
    }

    saveDb(db);
    res.json({ ok: true, snapshot: buildAnalyticsSnapshot() });
  });

  app.post('/api/analytics/simulate', (req, res) => {
    db.simulationActive = Boolean(req.body?.active);
    saveDb(db);
    broadcastWs({ type: 'analytics:tick', snapshot: buildAnalyticsSnapshot() });
    res.json({ simulationActive: db.simulationActive });
  });

  // --- Vite Dev Middleware / Production Static Assets ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/analytics' });

  wss.on('connection', (ws) => {
    wsClients.add(ws);
    ws.send(JSON.stringify({ type: 'analytics:init', snapshot: buildAnalyticsSnapshot() }));
    ws.on('close', () => {
      wsClients.delete(ws);
    });
  });

  // Periodic server tick: always records genuine time-series point; if simulationActive is toggled on by creator, drives global edge traffic bursts
  setInterval(() => {
    if (db.simulationActive && db.videos.length > 0) {
      const regIdx = Math.floor(Math.random() * db.regions.length);
      const vidIdx = Math.floor(Math.random() * db.videos.length);
      const reg = db.regions[regIdx];
      const vid = db.videos[vidIdx];
      const deltaViewers = Math.floor(Math.random() * 17) - 6;
      reg.activeViewers = Math.max(40, reg.activeViewers + deltaViewers);
      reg.bandwidthMbps = Math.max(450, Math.round(reg.activeViewers * (9.5 + Math.random() * 3.5)));
      vid.views += Math.max(1, Math.floor(Math.random() * 4));
      vid.watchTimeSec += 18;

      const qualities: QualityLabel[] = ['2160p', '1080p', '720p'];
      const q = qualities[Math.floor(Math.random() * qualities.length)];
      const evt: LiveTelemetryEvent = {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        type: Math.random() > 0.35 ? 'view_start' : 'quality_switch',
        videoId: vid.id,
        videoTitle: vid.title,
        regionCode: reg.regionCode,
        quality: q,
        detail:
          Math.random() > 0.35
            ? `Global edge playback started in ${reg.regionName.split('·')[0].trim()}`
            : `Adaptive bitrate tuned to ${q} (${reg.avgLatencyMs}ms RTT)`,
      };
      db.recentEvents.unshift(evt);
      db.recentEvents = db.recentEvents.slice(0, 40);
    }

    const totalViewers = db.regions.reduce((acc, r) => acc + r.activeViewers, 0);
    const totalBw = db.regions.reduce((acc, r) => acc + r.bandwidthMbps, 0);
    db.series.push({
      timestamp: new Date().toISOString().slice(11, 19),
      concurrentViewers: totalViewers,
      throughputMbps: Number((totalBw / 1000).toFixed(2)),
      bufferRatioPct: Number((0.14 + Math.random() * 0.12).toFixed(2)),
    });
    if (db.series.length > 28) {
      db.series.shift();
    }

    if (wsClients.size > 0) {
      broadcastWs({ type: 'analytics:tick', snapshot: buildAnalyticsSnapshot() });
    }
  }, 3000);

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`dragon9 hosting framework running on http://0.0.0.0:${PORT}`);
    // Non-blocking background synthesis of real H.264/AAC MP4 streams for seeded library
    void ensureSeedMediaAssets();
  });
}

startServer().catch((err) => {
  console.error('Failed to start dragon9 server:', err);
  process.exit(1);
});
