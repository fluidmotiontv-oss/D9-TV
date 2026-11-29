import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  PictureInPicture2,
  Tag,
  Plus,
  X,
  ArrowLeft,
  Check,
  Globe,
  Bookmark,
} from 'lucide-react';
import { CATEGORIES } from '../types/dragon9.ts';
import type { CategoryId, QualityLabel, VideoAsset } from '../types/dragon9.ts';

interface StreamPlayerProps {
  video: VideoAsset;
  allTags: string[];
  onBackToLibrary: () => void;
  onSelectTagFilter: (tag: string) => void;
  onUpdateVideoMetadata: (videoId: string, patch: { tags?: string[]; category?: CategoryId }) => Promise<void>;
  onTelemetryEvent: (payload: {
    type: 'view_start' | 'heartbeat' | 'quality_switch' | 'seek' | 'complete';
    videoId: string;
    quality: QualityLabel;
    regionCode: string;
    progressPct?: number;
    watchSeconds?: number;
  }) => void;
  defaultRegionCode?: string;
  isBookmarked?: boolean;
  onToggleBookmark?: (video: VideoAsset) => void;
}

const EDGE_NODES = [
  { code: 'TYO', label: 'Tokyo Edge (TYO)' },
  { code: 'FRA', label: 'Frankfurt Edge (FRA)' },
  { code: 'IAD', label: 'Virginia Edge (IAD)' },
  { code: 'SIN', label: 'Singapore Edge (SIN)' },
  { code: 'LHR', label: 'London Edge (LHR)' },
  { code: 'GRU', label: 'São Paulo Edge (GRU)' },
];

function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const StreamPlayer: React.FC<StreamPlayerProps> = ({
  video,
  allTags,
  onBackToLibrary,
  onSelectTagFilter,
  onUpdateVideoMetadata,
  onTelemetryEvent,
  defaultRegionCode = 'IAD',
  isBookmarked = false,
  onToggleBookmark,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const availableQualities = useMemo<QualityLabel[]>(() => {
    const qs = video.renditions.map((r) => r.quality);
    return qs.length > 0 ? qs : ['1080p', '720p', '480p'];
  }, [video]);

  const [quality, setQuality] = useState<QualityLabel>(availableQualities[0] || '1080p');
  const [regionCode, setRegionCode] = useState<string>(defaultRegionCode);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSec || 12);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [hasRecordedView, setHasRecordedView] = useState(false);
  const [pendingSeekTime, setPendingSeekTime] = useState<number | null>(null);

  // Tag management state
  const [tagInput, setTagInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setRegionCode(defaultRegionCode);
  }, [defaultRegionCode]);

  useEffect(() => {
    setQuality(availableQualities[0] || '1080p');
    setCurrentTime(0);
    setIsPlaying(false);
    setHasRecordedView(false);
  }, [video.id, availableQualities]);

  const activeRendition = useMemo(
    () => video.renditions.find((r) => r.quality === quality) || video.renditions[0],
    [video.renditions, quality]
  );

  const streamUrl = `/api/stream/${encodeURIComponent(video.id)}?quality=${encodeURIComponent(quality)}`;

  // 3-second real-time playback heartbeat when actively playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const el = videoRef.current;
      if (!el || el.paused) return;
      const pct = el.duration > 0 ? (el.currentTime / el.duration) * 100 : 0;
      onTelemetryEvent({
        type: 'heartbeat',
        videoId: video.id,
        quality,
        regionCode,
        progressPct: pct,
        watchSeconds: 3,
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isPlaying, video.id, quality, regionCode, onTelemetryEvent]);

  const togglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        // Autoplay restriction fallback
      }
    } else {
      el.pause();
    }
  };

  const handleQualityChange = (nextQuality: QualityLabel) => {
    if (nextQuality === quality) return;
    const el = videoRef.current;
    if (el) {
      setPendingSeekTime(el.currentTime);
    }
    setQuality(nextQuality);
    onTelemetryEvent({
      type: 'quality_switch',
      videoId: video.id,
      quality: nextQuality,
      regionCode,
    });
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setCurrentTime(nextTime);
    if (videoRef.current) {
      videoRef.current.currentTime = nextTime;
      const pct = duration > 0 ? (nextTime / duration) * 100 : 0;
      onTelemetryEvent({
        type: 'seek',
        videoId: video.id,
        quality,
        regionCode,
        progressPct: pct,
      });
    }
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen();
    }
  };

  const handlePip = async () => {
    const el = videoRef.current;
    if (!el || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else {
      await el.requestPictureInPicture();
    }
  };

  const handleAddTag = async (rawTag: string) => {
    const normalized = rawTag
      .toLowerCase()
      .trim()
      .replace(/^#+/, '')
      .replace(/[^a-z0-9-\s]/g, '')
      .replace(/\s+/g, '-');
    if (normalized.length < 2 || video.tags.includes(normalized)) {
      setTagInput('');
      return;
    }
    setSavingMeta(true);
    await onUpdateVideoMetadata(video.id, { tags: [...video.tags, normalized] });
    setTagInput('');
    setSavingMeta(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    setSavingMeta(true);
    await onUpdateVideoMetadata(video.id, {
      tags: video.tags.filter((t) => t !== tagToRemove),
    });
    setSavingMeta(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleCategoryChange = async (nextCategory: CategoryId) => {
    setSavingMeta(true);
    await onUpdateVideoMetadata(video.id, { category: nextCategory });
    setSavingMeta(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const suggestedTags = useMemo(
    () => allTags.filter((t) => !video.tags.includes(t) && (!tagInput.trim() || t.includes(tagInput.toLowerCase()))).slice(0, 6),
    [allTags, video.tags, tagInput]
  );

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top Return & Edge Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToLibrary}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#A0A8B8] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Video Library
        </button>

        <div className="flex items-center gap-3">
          {onToggleBookmark && (
            <button
              type="button"
              onClick={() => onToggleBookmark(video)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isBookmarked
                  ? 'bg-[#E54826]/15 text-[#FF785A] border-[#E54826]'
                  : 'bg-[#12151C] text-[#D1D5DB] border-[#1F2430] hover:text-white hover:border-[#323A4D]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>{isBookmarked ? 'Saved' : 'Save'}</span>
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <Globe className="w-3.5 h-3.5 text-[#8E95A5]" aria-hidden="true" />
            <label htmlFor="edge-node-select" className="text-xs text-[#8E95A5]">
              Edge Node
            </label>
            <select
              id="edge-node-select"
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              className="bg-[#12151C] border border-[#1F2430] text-xs font-mono text-[#E5E7EB] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#E54826]"
            >
              {EDGE_NODES.map((n) => (
                <option key={n.code} value={n.code}>
                  {n.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Player + Metadata Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-4">
          {/* Adaptive High-Res Video Viewport */}
          <div
            ref={containerRef}
            className="relative bg-black border border-[#1F2430] rounded-lg overflow-hidden group"
          >
            <video
              ref={videoRef}
              key={streamUrl}
              src={streamUrl}
              poster={video.thumbnailUrl}
              playsInline
              muted={isMuted}
              onClick={() => void togglePlay()}
              onLoadedMetadata={() => {
                const el = videoRef.current;
                if (!el) return;
                setDuration(el.duration || video.durationSec || 12);
                el.playbackRate = playbackRate;
                if (pendingSeekTime !== null) {
                  el.currentTime = pendingSeekTime;
                  setPendingSeekTime(null);
                  void el.play().catch(() => {});
                }
              }}
              onPlay={() => {
                setIsPlaying(true);
                if (!hasRecordedView) {
                  setHasRecordedView(true);
                  onTelemetryEvent({
                    type: 'view_start',
                    videoId: video.id,
                    quality,
                    regionCode,
                  });
                }
              }}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                onTelemetryEvent({
                  type: 'complete',
                  videoId: video.id,
                  quality,
                  regionCode,
                  progressPct: 100,
                });
              }}
              onTimeUpdate={() => {
                const el = videoRef.current;
                if (!el) return;
                setCurrentTime(el.currentTime);
                if (el.buffered.length > 0 && el.duration > 0) {
                  const bufEnd = el.buffered.end(el.buffered.length - 1);
                  setBufferedPct(Math.min(100, (bufEnd / el.duration) * 100));
                }
              }}
              className="w-full aspect-video object-contain bg-black cursor-pointer"
            />

            {/* Broadcast Controls Overlay */}
            <div className="bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pt-6 pb-3 space-y-2.5">
              {/* Scrubber Bar */}
              <div className="relative flex items-center h-4">
                <div className="absolute inset-x-0 h-1 bg-white/20 rounded-full overflow-hidden pointer-events-none">
                  <div className="h-full bg-white/35" style={{ width: `${bufferedPct}%` }} />
                </div>
                <div className="absolute left-0 h-1 bg-[#E54826] rounded-full pointer-events-none" style={{ width: `${progressPct}%` }} />
                <input
                  type="range"
                  min={0}
                  max={duration || 12}
                  step={0.05}
                  value={currentTime}
                  onChange={handleScrub}
                  aria-label="Seek video timeline"
                  className="relative w-full h-4 appearance-none bg-transparent cursor-pointer accent-[#E54826]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void togglePlay()}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-9 h-9 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className="w-9 h-9 rounded-md bg-white/5 hover:bg-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <span className="text-xs font-mono tabular-nums text-white/90">
                    {formatTimecode(currentTime)} / {formatTimecode(duration)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Speed Control */}
                  <select
                    value={playbackRate}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setPlaybackRate(next);
                      if (videoRef.current) videoRef.current.playbackRate = next;
                    }}
                    aria-label="Playback speed"
                    className="bg-black/60 border border-white/15 text-xs font-mono text-white rounded px-2 py-1.5 cursor-pointer focus:outline-none focus:border-[#E54826]"
                  >
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2.0x</option>
                  </select>

                  {/* Resolution / Adaptive Quality Switcher */}
                  <div className="flex items-center gap-1 bg-black/60 border border-white/15 rounded p-0.5">
                    {availableQualities.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleQualityChange(q)}
                        className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          quality === q ? 'bg-[#E54826] text-white' : 'text-white/75 hover:text-white'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handlePip()}
                    aria-label="Picture in Picture"
                    className="w-8 h-8 rounded bg-white/5 hover:bg-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleFullscreen}
                    aria-label="Fullscreen"
                    className="w-8 h-8 rounded bg-white/5 hover:bg-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Maximize className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Stream Telemetry Readout Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#12151C] border border-[#1F2430] rounded-lg p-4">
            <div>
              <div className="text-[11px] text-[#8E95A5]">Active Stream</div>
              <div className="text-sm font-mono font-medium text-white tabular-nums mt-0.5">
                {activeRendition ? `${activeRendition.width}×${activeRendition.height}` : quality}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8E95A5]">Target Bitrate</div>
              <div className="text-sm font-mono font-medium text-white tabular-nums mt-0.5">
                {activeRendition ? `${(activeRendition.bitrateKbps / 1000).toFixed(1)} Mbps` : '8.4 Mbps'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8E95A5]">Codec Profile</div>
              <div className="text-sm font-mono font-medium text-white mt-0.5 truncate">
                {activeRendition?.codec || 'H.264 High'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8E95A5]">Buffered Window</div>
              <div className="text-sm font-mono font-medium text-[#16A34A] tabular-nums mt-0.5">
                {bufferedPct.toFixed(0)}% ready
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel: Metadata & Interactive Tagging Taxonomy */}
        <aside className="xl:col-span-4 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-5">
          <div className="space-y-2 border-b border-[#1F2430] pb-4">
            <div className="flex items-center justify-between gap-2 text-xs text-[#8E95A5]">
              <span>{video.creatorName}</span>
              <span className="font-mono tabular-nums">{video.views.toLocaleString()} views</span>
            </div>
            <h2 className="text-xl font-semibold text-white leading-snug text-balance">{video.title}</h2>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">{video.description}</p>
          </div>

          {/* Category Organization Control */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="player-category" className="text-xs font-medium text-[#D1D5DB]">
                Category Organization
              </label>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs text-[#16A34A]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved
                </span>
              )}
            </div>
            <select
              id="player-category"
              value={video.category}
              disabled={savingMeta}
              onChange={(e) => void handleCategoryChange(e.target.value as CategoryId)}
              className="w-full bg-[#0B0D11] border border-[#1F2430] text-sm text-white rounded-md px-3 py-2 focus:outline-none focus:border-[#E54826]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Interactive Tagging System */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                <Tag className="w-3.5 h-3.5 text-[#E54826]" aria-hidden="true" />
                Video Tags ({video.tags.length})
              </span>
              <span className="text-[11px] text-[#6B7385]">Click tag to discover related</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {video.tags.map((tag) => (
                <div
                  key={tag}
                  className="inline-flex items-center bg-[#0B0D11] border border-[#242A38] rounded-md overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onSelectTagFilter(tag)}
                    className="px-2.5 py-1 text-xs font-mono text-[#D1D5DB] hover:text-[#FF785A] transition-colors cursor-pointer"
                  >
                    #{tag}
                  </button>
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => void handleRemoveTag(tag)}
                    aria-label={`Remove tag ${tag}`}
                    className="px-1.5 py-1 text-[#6B7385] hover:text-[#DC2626] border-l border-[#1F2430] transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAddTag(tagInput);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="Add discoverability tag..."
                className="flex-1 bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs font-mono text-white placeholder-[#6B7385] focus:outline-none focus:border-[#E54826]"
              />
              <button
                type="submit"
                disabled={savingMeta || !tagInput.trim()}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md bg-[#1B202B] text-white border border-[#2C3344] hover:border-[#E54826] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add
              </button>
            </form>

            {suggestedTags.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] text-[#6B7385]">Suggested existing tags</div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTags.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={savingMeta}
                      onClick={() => void handleAddTag(s)}
                      className="px-2 py-0.5 text-[11px] font-mono text-[#8E95A5] bg-[#161A23] border border-[#1F2430] rounded hover:text-white hover:border-[#374151] transition-colors cursor-pointer"
                    >
                      + #{s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Retention Snapshot */}
          <div className="pt-3 border-t border-[#1F2430] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8E95A5]">Audience Retention</span>
              <span className="font-mono text-white tabular-nums">{video.avgRetentionPct.toFixed(1)}%</span>
            </div>
            <div className="grid grid-cols-10 gap-1 items-end h-12 pt-2">
              {video.retentionCurve.map((val, idx) => (
                <div
                  key={idx}
                  title={`${idx * 10}%–${(idx + 1) * 10}%: ${val}% retained`}
                  className="bg-[#E54826]/80 rounded-xs transition-all"
                  style={{ height: `${Math.max(12, val)}%` }}
                />
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
