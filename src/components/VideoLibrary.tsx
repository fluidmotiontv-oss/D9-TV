import React, { useMemo, useState } from 'react';
import { Play, SlidersHorizontal, Tag, X, ArrowUpDown, Film, Bookmark } from 'lucide-react';
import { CATEGORIES } from '../types/dragon9.ts';
import type { CategoryId, TagStat, VideoAsset } from '../types/dragon9.ts';

interface VideoLibraryProps {
  videos: VideoAsset[];
  tagStats: TagStat[];
  selectedCategory: CategoryId | 'All';
  onSelectCategory: (cat: CategoryId | 'All') => void;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  tagMatchMode: 'any' | 'all';
  onChangeTagMatchMode: (mode: 'any' | 'all') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortBy: 'newest' | 'views' | 'bitrate' | 'retention';
  onSortChange: (sort: 'newest' | 'views' | 'bitrate' | 'retention') => void;
  onOpenVideo: (video: VideoAsset) => void;
  onOpenUpload: () => void;
  loading: boolean;
  bookmarkedIds?: Set<string>;
  onlySaved?: boolean;
  onToggleOnlySaved?: () => void;
  onToggleBookmark?: (video: VideoAsset) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatCompactViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const VideoLibrary: React.FC<VideoLibraryProps> = ({
  videos,
  tagStats,
  selectedCategory,
  onSelectCategory,
  selectedTags,
  onToggleTag,
  onClearTags,
  tagMatchMode,
  onChangeTagMatchMode,
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  onOpenVideo,
  onOpenUpload,
  loading,
  bookmarkedIds,
  onlySaved = false,
  onToggleOnlySaved,
  onToggleBookmark,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [showAllTags, setShowAllTags] = useState(false);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: videos.length };
    for (const cat of CATEGORIES) counts[cat] = 0;
    for (const v of videos) {
      counts[v.category] = (counts[v.category] || 0) + 1;
    }
    return counts;
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = videos.filter((v) => {
      if (onlySaved && bookmarkedIds && !bookmarkedIds.has(v.id)) return false;
      if (selectedCategory !== 'All' && v.category !== selectedCategory) return false;
      if (selectedTags.length > 0) {
        const matches =
          tagMatchMode === 'all'
            ? selectedTags.every((t) => v.tags.includes(t))
            : selectedTags.some((t) => v.tags.includes(t));
        if (!matches) return false;
      }
      if (q) {
        const hit =
          v.title.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          v.creatorName.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q) ||
          v.tags.some((t) => t.includes(q));
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'views') return b.views - a.views;
      if (sortBy === 'retention') return b.avgRetentionPct - a.avgRetentionPct;
      if (sortBy === 'bitrate') {
        const maxA = Math.max(0, ...a.renditions.map((r) => r.bitrateKbps));
        const maxB = Math.max(0, ...b.renditions.map((r) => r.bitrateKbps));
        return maxB - maxA;
      }
      return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
    });
  }, [videos, selectedCategory, selectedTags, tagMatchMode, searchQuery, sortBy, onlySaved, bookmarkedIds]);

  const visibleTags = showAllTags ? tagStats : tagStats.slice(0, 12);

  return (
    <div className="space-y-6">
      {/* Category Organization & Sort Toolbar */}
      <div className="flex flex-col gap-4 border-b border-[#1F2430] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['All', ...CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[#E54826] text-white border-[#E54826]'
                      : 'bg-[#12151C] text-[#A0A8B8] border-[#1F2430] hover:text-white hover:border-[#323A4D]'
                  }`}
                >
                  {cat}{' '}
                  <span className={`ml-1 font-mono tabular-nums ${active ? 'text-white/85' : 'text-[#6B7385]'}`}>
                    {categoryCounts[cat] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleOnlySaved && (
              <button
                type="button"
                onClick={onToggleOnlySaved}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlySaved
                    ? 'bg-[#E54826]/15 text-[#FF785A] border-[#E54826]'
                    : 'bg-[#12151C] text-[#A0A8B8] border-[#1F2430] hover:text-white hover:border-[#323A4D]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${onlySaved ? 'fill-current' : ''}`} aria-hidden="true" />
                <span>Saved</span>
                {bookmarkedIds && (
                  <span className="font-mono tabular-nums text-[11px] text-[#8E95A5]">
                    {bookmarkedIds.size}
                  </span>
                )}
              </button>
            )}
            <ArrowUpDown className="w-3.5 h-3.5 text-[#6B7385]" aria-hidden="true" />
            <label htmlFor="library-sort" className="sr-only">
              Sort videos
            </label>
            <select
              id="library-sort"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as 'newest' | 'views' | 'bitrate' | 'retention')}
              className="bg-[#12151C] border border-[#1F2430] text-xs text-[#D1D5DB] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#E54826]"
            >
              <option value="newest">Newest Uploads</option>
              <option value="views">Most Viewed</option>
              <option value="bitrate">Highest Bitrate</option>
              <option value="retention">Top Retention</option>
            </select>
          </div>
        </div>

        {/* Tag Discoverability Bar */}
        <div className="bg-[#11141B] border border-[#1F2430] rounded-lg p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#D1D5DB]">
              <Tag className="w-3.5 h-3.5 text-[#E54826]" aria-hidden="true" />
              <span>Discover by Tag</span>
              <span className="text-[#6B7385] font-mono tabular-nums">({tagStats.length} indexed)</span>
            </div>

            <div className="flex items-center gap-3">
              {selectedTags.length > 1 && (
                <div className="flex items-center gap-1 bg-[#0B0D11] border border-[#1F2430] rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeTagMatchMode('any')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      tagMatchMode === 'any' ? 'bg-[#1F2430] text-white' : 'text-[#8E95A5] hover:text-white'
                    }`}
                  >
                    Match Any
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTagMatchMode('all')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      tagMatchMode === 'all' ? 'bg-[#1F2430] text-white' : 'text-[#8E95A5] hover:text-white'
                    }`}
                  >
                    Match All
                  </button>
                </div>
              )}

              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={onClearTags}
                  className="inline-flex items-center gap-1 text-xs text-[#E54826] hover:text-[#FF6B4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear tags ({selectedTags.length})
                </button>
              )}

              {tagStats.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowAllTags((v) => !v)}
                  className="text-xs text-[#8E95A5] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showAllTags ? 'Show fewer' : `View all ${tagStats.length}`}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {visibleTags.map((t) => {
              const isSelected = selectedTags.includes(t.tag);
              return (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => onToggleTag(t.tag)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'bg-[#E54826]/15 text-[#FF785A] border-[#E54826]'
                      : 'bg-[#161A23] text-[#9CA3AF] border-[#1F2430] hover:border-[#374151] hover:text-white'
                  }`}
                >
                  <span>#{t.tag}</span>
                  <span className="text-[11px] text-[#6B7385] tabular-nums">{t.videoCount}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Populated / Loading / Empty Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-[#12151C] border border-[#1F2430] rounded-lg overflow-hidden">
              <div className="aspect-video bg-[#181C26]" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 bg-[#1B202B] rounded w-3/4" />
                <div className="h-3 bg-[#171B24] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="bg-[#12151C] border border-[#1F2430] rounded-lg py-16 px-6 text-center space-y-4">
          <div className="w-11 h-11 mx-auto rounded-lg bg-[#171B24] border border-[#242A38] flex items-center justify-center text-[#8E95A5]">
            <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-white">No matching streams found</h3>
            <p className="text-sm text-[#8E95A5]">
              Adjust your active category, tag filters, or search query to discover hosted videos, or upload a new master asset.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                onClearTags();
                onSearchChange('');
              }}
              className="px-4 py-2 text-xs font-medium rounded-md border border-[#2B3242] text-[#D1D5DB] hover:text-white hover:border-[#3E475C] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenUpload}
              className="px-4 py-2 text-xs font-medium rounded-md bg-[#E54826] text-white hover:bg-[#D43D1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Upload Video
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredVideos.map((video) => {
            const topBitrateMbps = (
              Math.max(0, ...video.renditions.map((r) => r.bitrateKbps)) / 1000
            ).toFixed(1);
            const imgFailed = failedImages[video.id];

            return (
              <article
                key={video.id}
                className="group bg-[#12151C] border border-[#1F2430] rounded-lg overflow-hidden flex flex-col transition-colors hover:border-[#323A4D]"
              >
                <button
                  type="button"
                  onClick={() => onOpenVideo(video)}
                  className="relative aspect-video w-full overflow-hidden bg-[#0D1016] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E54826]"
                >
                  {!imgFailed ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [video.id]: true }))}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#181D29] via-[#121620] to-[#0B0D12] flex flex-col items-center justify-center gap-2 p-4">
                      <Film className="w-8 h-8 text-[#6B7385]" aria-hidden="true" />
                      <span className="text-xs font-medium text-[#9CA3AF] text-center line-clamp-1">{video.title}</span>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-85" />

                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-white/95">
                    <span>
                      {video.maxQuality} · {topBitrateMbps} Mbps
                    </span>
                    <span>{formatDuration(video.durationSec)}</span>
                  </div>

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <span className="w-12 h-12 rounded-full bg-[#E54826]/95 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[#8E95A5]">
                      <span>{video.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">{formatCompactViews(video.views)} views</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">{video.avgRetentionPct.toFixed(0)}% ret.</span>
                      {video.status === 'transcoding' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#D97706]">Transcoding</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenVideo(video)}
                      className="block text-left w-full cursor-pointer"
                    >
                      <h3 className="text-[15px] font-semibold text-white leading-snug group-hover:text-[#FF785A] transition-colors line-clamp-2">
                        {video.title}
                      </h3>
                    </button>

                    <p className="text-xs text-[#8E95A5] line-clamp-2 leading-relaxed">{video.description}</p>
                  </div>

                  <div className="pt-2 border-t border-[#1A1F2A] flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                      {video.tags.slice(0, 4).map((tag) => {
                        const isActive = selectedTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => onToggleTag(tag)}
                            className={`text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                              isActive ? 'text-[#FF785A] font-medium' : 'text-[#7B8396] hover:text-white'
                            }`}
                          >
                            #{tag}
                          </button>
                        );
                      })}
                      {video.tags.length > 4 && (
                        <span className="text-[11px] font-mono text-[#6B7385] tabular-nums">
                          +{video.tags.length - 4}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-[#6B7385] whitespace-nowrap">
                        {video.creatorName}
                      </span>
                      {onToggleBookmark && (
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(video)}
                          aria-label={bookmarkedIds?.has(video.id) ? `Remove bookmark for ${video.title}` : `Bookmark ${video.title}`}
                          className={`p-1 rounded transition-colors cursor-pointer ${
                            bookmarkedIds?.has(video.id)
                              ? 'text-[#E54826]'
                              : 'text-[#6B7385] hover:text-white'
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${bookmarkedIds?.has(video.id) ? 'fill-current' : ''}`} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
