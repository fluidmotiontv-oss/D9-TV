/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  BarChart3,
  Upload as UploadIcon,
  PlaySquare,
  Search,
  Tag,
  X,
  Plus,
  CheckCircle2,
  AlertCircle,
  Menu,
  FileVideo,
  LogIn,
  LogOut,
  Settings,
} from 'lucide-react';
import { CATEGORIES } from './types/dragon9.ts';
import type {
  AnalyticsSnapshot,
  CategoryId,
  QualityLabel,
  TagStat,
  VideoAsset,
  WorkspaceView,
} from './types/dragon9.ts';
import { VideoLibrary } from './components/VideoLibrary.tsx';
import { StreamPlayer } from './components/StreamPlayer.tsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.tsx';
import { useAuth } from './components/AuthContext.tsx';
import type { EdgeRegionCode } from './components/AuthContext.tsx';

const CATEGORY_SUGGESTED_TAGS: Record<CategoryId, string[]> = {
  Cinematography: ['anamorphic', '4k-master', 'color-grade', 'night-shoot', 'handheld'],
  Architecture: ['spatial', 'concrete', 'daylight', 'minimalism', 'monograph'],
  'Sound Design': ['analog-audio', 'modular-synth', '96khz', 'foley', 'studio-session'],
  Documentary: ['expedition', 'natural-light', 'field-recording', 'portrait', 'longform'],
  'Craft & Process': ['artisan', 'workshop', 'tactile', 'documentary-short', 'macro'],
  Technology: ['adaptive-bitrate', 'av1-codec', 'hardware', 'telemetry', 'benchmark'],
};

function normalizeTagInput(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9-\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface UploadProps {
  existingTags: string[];
  onUploadComplete: (video: VideoAsset) => void;
  onOpenPlayer: (video: VideoAsset) => void;
  onBackToLibrary: () => void;
}

export function Upload({
  existingTags,
  onUploadComplete,
  onOpenPlayer,
  onBackToLibrary,
}: UploadProps) {
  const { user, profile, signingIn, signInWithGoogle } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [detectedMeta, setDetectedMeta] = useState<{
    width?: number;
    height?: number;
    durationSec?: number;
  }>({});
  const [isDragging, setIsDragging] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategoryId>('Cinematography');
  const [creatorName, setCreatorName] = useState(
    profile?.studioName || user?.displayName || 'Elena Vance'
  );
  const [maxQuality, setMaxQuality] = useState<QualityLabel>('2160p');

  useEffect(() => {
    if (profile?.studioName) {
      setCreatorName(profile.studioName);
    } else if (user?.displayName) {
      setCreatorName(user.displayName);
    }
  }, [profile?.studioName, user?.displayName]);

  const [tags, setTags] = useState<string[]>(['4k-master']);
  const [tagInput, setTagInput] = useState('');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadedVideo, setUploadedVideo] = useState<VideoAsset | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChosen = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setUploadedVideo(null);

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    setDetectedMeta({});

    if (!title.trim()) {
      const base = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (base) setTitle(base.charAt(0).toUpperCase() + base.slice(1));
    }
  };

  const addTag = (raw: string) => {
    const parts = raw
      .split(',')
      .map(normalizeTagInput)
      .filter((t) => t.length >= 2 && t.length <= 32);
    if (parts.length === 0) {
      setTagInput('');
      return;
    }
    setTags((prev) => {
      const merged = Array.from(new Set([...prev, ...parts]));
      return merged.slice(0, 12);
    });
    setTagInput('');
  };

  const removeTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (tagInput.trim()) addTag(tagInput);
    } else if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const recommendedTags = useMemo(() => {
    const base = CATEGORY_SUGGESTED_TAGS[category] || [];
    const combined = Array.from(new Set([...base, ...existingTags]));
    return combined
      .filter((t) => !tags.includes(t))
      .filter((t) => !tagInput.trim() || t.includes(normalizeTagInput(tagInput)))
      .slice(0, 8);
  }, [category, existingTags, tags, tagInput]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedFile) {
      setErrorMsg('Please select a video file to upload.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Please enter a video title.');
      return;
    }

    const pendingTag = normalizeTagInput(tagInput);
    const finalTags = pendingTag.length >= 2 ? Array.from(new Set([...tags, pendingTag])).slice(0, 12) : tags;

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('category', category);
    formData.append('creatorName', creatorName.trim() || 'Elena Vance');
    formData.append('maxQuality', maxQuality);
    formData.append('tags', JSON.stringify(finalTags));

    setUploading(true);
    setUploadProgress(0);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/videos/upload');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { video: VideoAsset };
          setUploadProgress(100);
          setUploadedVideo(parsed.video);
          onUploadComplete(parsed.video);
        } catch {
          setErrorMsg('Upload completed, but response could not be parsed.');
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText) as { error?: string };
          setErrorMsg(err.error || 'Upload failed. Please verify the file and try again.');
        } catch {
          setErrorMsg('Upload failed on server.');
        }
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setErrorMsg('Network error while uploading video file.');
    };

    xhr.send(formData);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F2430] pb-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-white">Upload & Tag Master Video</h2>
          <p className="text-xs text-[#8E95A5]">
            Ingest high-resolution video files into the dragon9 adaptive streaming pipeline with structured category and tag indexing.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToLibrary}
          className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#242A38] text-[#A0A8B8] hover:text-white hover:border-[#374151] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
      </div>

      {!user && (
        <div className="bg-[#12151C] border border-[#2B3242] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-white">Creator account not signed in</div>
            <p className="text-xs text-[#8E95A5]">
              Sign in with Google to attribute uploads to your verified studio profile and sync bookmarks across devices.
            </p>
          </div>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md bg-[#1B202B] text-white border border-[#2C3344] hover:border-[#E54826] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5 text-[#E54826]" aria-hidden="true" />
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      )}

      {uploadedVideo && (
        <div className="bg-[#12151C] border border-[#16A34A]/50 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white">
                Video ingested: {uploadedVideo.title}
              </div>
              <div className="text-xs text-[#9CA3AF]">
                Category: {uploadedVideo.category} · Tags: {uploadedVideo.tags.map((t) => `#${t}`).join(' ')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPlayer(uploadedVideo)}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-[#E54826] text-white hover:bg-[#D43D1D] transition-colors cursor-pointer whitespace-nowrap"
            >
              Open in Stream Player
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadedVideo(null);
                setSelectedFile(null);
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
                setTitle('');
                setDescription('');
                setTags(['4k-master']);
              }}
              className="px-3 py-2 text-xs font-medium rounded-md border border-[#2B3242] text-[#D1D5DB] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Upload Another
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bg-[#1A1113] border border-[#DC2626]/50 rounded-lg p-3.5 flex items-center gap-2.5 text-xs text-[#FCA5A5]">
          <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Responsive Video File Dropzone & Local Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFileChosen(e.dataTransfer.files?.[0]);
            }}
            className={`bg-[#12151C] border border-dashed rounded-lg p-5 transition-colors ${
              isDragging ? 'border-[#E54826] bg-[#E54826]/5' : 'border-[#2B3242] hover:border-[#424B61]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={(e) => handleFileChosen(e.target.files?.[0])}
              className="hidden"
              id="dragon9-video-file-input"
            />

            {!selectedFile ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-lg bg-[#171B24] border border-[#242A38] flex items-center justify-center text-[#E54826]">
                  <UploadIcon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-white">Drop master video file here</p>
                  <p className="text-xs text-[#8E95A5]">Supports MP4, MOV, WebM up to 500 MB</p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-[#1B202B] text-white border border-[#2C3344] hover:border-[#E54826] transition-colors cursor-pointer"
                >
                  Select Video File
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {previewUrl && (
                  <video
                    src={previewUrl}
                    controls
                    muted
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      setDetectedMeta({
                        width: el.videoWidth || undefined,
                        height: el.videoHeight || undefined,
                        durationSec: Number.isFinite(el.duration) ? Math.round(el.duration) : undefined,
                      });
                    }}
                    className="w-full aspect-video rounded bg-black object-contain border border-[#1F2430]"
                  />
                )}

                <div className="flex items-start justify-between gap-3 pt-1">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileVideo className="w-4 h-4 text-[#E54826] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-medium text-white truncate">{selectedFile.name}</div>
                      <div className="text-[11px] font-mono text-[#8E95A5] tabular-nums">
                        {formatBytes(selectedFile.size)}
                        {detectedMeta.width && detectedMeta.height
                          ? ` · ${detectedMeta.width}×${detectedMeta.height}`
                          : ''}
                        {detectedMeta.durationSec ? ` · ${detectedMeta.durationSec}s` : ''}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-[#FF785A] hover:underline shrink-0 cursor-pointer"
                  >
                    Replace
                  </button>
                </div>
              </div>
            )}
          </div>

          {uploading && (
            <div className="bg-[#12151C] border border-[#1F2430] rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#D1D5DB]">Uploading & queuing adaptive transcode</span>
                <span className="font-mono text-white tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="h-1.5 bg-[#0B0D11] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E54826] transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Right: Metadata, Category Organization, and Tagging System */}
        <div className="lg:col-span-7 bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="upload-title" className="block text-xs font-medium text-[#D1D5DB]">
              Video Title <span className="text-[#E54826]">*</span>
            </label>
            <input
              id="upload-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Shinjuku Rain: Anamorphic 4K Night Study"
              className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-sm text-white placeholder-[#6B7385] focus:outline-none focus:border-[#E54826]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="upload-description" className="block text-xs font-medium text-[#D1D5DB]">
              Description
            </label>
            <textarea
              id="upload-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Production notes, camera body, lens glass, mastering profile, and context for viewers..."
              className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-sm text-white placeholder-[#6B7385] focus:outline-none focus:border-[#E54826] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="upload-category" className="block text-xs font-medium text-[#D1D5DB]">
                Category
              </label>
              <select
                id="upload-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E54826]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="upload-quality" className="block text-xs font-medium text-[#D1D5DB]">
                Target Max Stream
              </label>
              <select
                id="upload-quality"
                value={maxQuality}
                onChange={(e) => setMaxQuality(e.target.value as QualityLabel)}
                className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E54826]"
              >
                <option value="2160p">2160p (4K UHD)</option>
                <option value="1080p">1080p (Full HD)</option>
                <option value="720p">720p (HD)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="upload-creator" className="block text-xs font-medium text-[#D1D5DB]">
                Creator / Studio
              </label>
              <input
                id="upload-creator"
                type="text"
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E54826]"
              />
            </div>
          </div>

          {/* Tagging System Section */}
          <div className="space-y-3 pt-2 border-t border-[#1F2430]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="upload-tag-input" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                <Tag className="w-3.5 h-3.5 text-[#E54826]" aria-hidden="true" />
                Discoverability Tags ({tags.length}/12)
              </label>
              <span className="text-[11px] text-[#6B7385]">Press Enter or comma to add</span>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#0B0D11] border border-[#2B3242] text-[#E5E7EB] rounded-md"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                      className="text-[#6B7385] hover:text-[#DC2626] transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                id="upload-tag-input"
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagKeyDown}
                placeholder="Type a tag (e.g., anamorphic, tokyo, 4k-master)..."
                className="flex-1 bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs font-mono text-white placeholder-[#6B7385] focus:outline-none focus:border-[#E54826]"
              />
              <button
                type="button"
                disabled={!tagInput.trim() || tags.length >= 12}
                onClick={() => addTag(tagInput)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md bg-[#1B202B] text-white border border-[#2C3344] hover:border-[#E54826] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Tag
              </button>
            </div>

            {recommendedTags.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-[#6B7385]">
                  Recommended for {category} & existing catalog
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recommendedTags.map((rec) => (
                    <button
                      key={rec}
                      type="button"
                      disabled={tags.length >= 12}
                      onClick={() => addTag(rec)}
                      className="px-2 py-1 text-[11px] font-mono text-[#9CA3AF] bg-[#161A23] border border-[#1F2430] rounded hover:text-white hover:border-[#374151] transition-colors cursor-pointer"
                    >
                      + #{rec}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#1F2430] flex flex-wrap items-center justify-end gap-3">
            <button
              type="submit"
              disabled={uploading || !selectedFile || !title.trim()}
              className="px-5 py-2.5 text-xs font-medium rounded-md bg-[#E54826] text-white hover:bg-[#D43D1D] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {uploading ? `Uploading (${uploadProgress}%)` : 'Publish to dragon9'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const {
    user,
    authReady,
    profile,
    bookmarks,
    signingIn,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOutUser,
    updateCreatorProfile,
    toggleBookmark,
  } = useAuth();

  const [activeView, setActiveView] = useState<WorkspaceView>('library');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [studioDraft, setStudioDraft] = useState('');
  const [regionDraft, setRegionDraft] = useState<EdgeRegionCode>('IAD');
  const [savingProfile, setSavingProfile] = useState(false);

  const [videos, setVideos] = useState<VideoAsset[]>([]);
  const [tagStats, setTagStats] = useState<TagStat[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'All'>('All');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'any' | 'all'>('any');
  const [onlySaved, setOnlySaved] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'bitrate' | 'retention'>('newest');

  const bookmarkedIds = useMemo(() => new Set(bookmarks.map((b) => b.videoId)), [bookmarks]);

  useEffect(() => {
    if (!user && onlySaved) {
      setOnlySaved(false);
    }
  }, [user, onlySaved]);

  useEffect(() => {
    if (profile) {
      setStudioDraft(profile.studioName);
      setRegionDraft(profile.preferredRegion);
    }
  }, [profile]);

  const fetchCatalogAndTags = useCallback(async () => {
    try {
      const [vidRes, tagRes] = await Promise.all([fetch('/api/videos'), fetch('/api/tags')]);
      if (vidRes.ok) {
        const vidData = (await vidRes.json()) as { videos: VideoAsset[] };
        setVideos(vidData.videos);
        setActiveVideoId((prev) => prev || vidData.videos[0]?.id || null);
      }
      if (tagRes.ok) {
        const tagData = (await tagRes.json()) as { tags: TagStat[] };
        setTagStats(tagData.tags);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCatalogAndTags();
    void fetch('/api/analytics')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AnalyticsSnapshot | null) => {
        if (data) setAnalytics(data);
      });
  }, [fetchCatalogAndTags]);

  // Real-time WebSocket stream for analytics & catalog updates
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/analytics`);

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (msg) => {
        try {
          const payload = JSON.parse(msg.data) as {
            type: string;
            snapshot?: AnalyticsSnapshot;
            video?: VideoAsset;
            videoId?: string;
          };

          if (payload.snapshot) {
            setAnalytics(payload.snapshot);
            if (payload.snapshot.topTags) {
              setTagStats(payload.snapshot.topTags);
            }
          }

          if (payload.type === 'catalog:video_added' && payload.video) {
            const added = payload.video;
            setVideos((prev) => (prev.some((v) => v.id === added.id) ? prev : [added, ...prev]));
            void fetch('/api/tags')
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { tags: TagStat[] } | null) => {
                if (d?.tags) setTagStats(d.tags);
              });
          } else if (payload.type === 'catalog:video_updated' && payload.video) {
            const updated = payload.video;
            setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
            void fetch('/api/tags')
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { tags: TagStat[] } | null) => {
                if (d?.tags) setTagStats(d.tags);
              });
          } else if (payload.type === 'catalog:video_deleted' && payload.videoId) {
            setVideos((prev) => prev.filter((v) => v.id !== payload.videoId));
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeVideoId) || videos[0] || null,
    [videos, activeVideoId]
  );

  const allTagNames = useMemo(() => tagStats.map((t) => t.tag), [tagStats]);

  const handleOpenVideo = (video: VideoAsset) => {
    setActiveVideoId(video.id);
    setActiveView('player');
    setMobileNavOpen(false);
  };

  const handleToggleTagFilter = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleJumpToTagInLibrary = (tag: string) => {
    setSelectedTags([tag]);
    setSelectedCategory('All');
    setActiveView('library');
  };

  const handleUpdateVideoMetadata = async (
    videoId: string,
    patch: { tags?: string[]; category?: CategoryId }
  ) => {
    const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/tags`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { video: VideoAsset };
      setVideos((prev) => prev.map((v) => (v.id === data.video.id ? data.video : v)));
      void fetch('/api/tags')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { tags: TagStat[] } | null) => {
          if (d?.tags) setTagStats(d.tags);
        });
    }
  };

  const handleTelemetryEvent = useCallback(
    (payload: {
      type: 'view_start' | 'heartbeat' | 'quality_switch' | 'seek' | 'complete';
      videoId: string;
      quality: QualityLabel;
      regionCode: string;
      progressPct?: number;
      watchSeconds?: number;
    }) => {
      void fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then(async (res) => {
        if (res.ok && payload.type === 'view_start') {
          setVideos((prev) =>
            prev.map((v) => (v.id === payload.videoId ? { ...v, views: v.views + 1 } : v))
          );
        }
      });
    },
    []
  );

  const handleToggleSimulation = async (active: boolean) => {
    await fetch('/api/analytics/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active }),
    });
  };

  const navItems: Array<{ id: WorkspaceView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'library', label: 'Video Library', icon: Film },
    { id: 'player', label: 'Stream Player', icon: PlaySquare },
    { id: 'analytics', label: 'Real-Time Analytics', icon: BarChart3 },
    { id: 'upload', label: 'Upload', icon: UploadIcon },
  ];

  const viewTitleMap: Record<WorkspaceView, string> = {
    library: selectedCategory === 'All' ? 'Video Library' : `Video Library / ${selectedCategory}`,
    player: activeVideo ? `Stream Player / ${activeVideo.title}` : 'Stream Player',
    analytics: 'Real-Time Analytics',
    upload: 'Upload Video',
  };

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#F3F4F6] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
        />
      )}

      {/* Left Sidebar Navigation (248px) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[248px] shrink-0 bg-[#0E1117] border-r border-[#1F2430] flex flex-col justify-between transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-8">
          {/* Brand Zone: Single text element wordmark */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setActiveView('library');
                setMobileNavOpen(false);
              }}
              className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              dragon<span className="text-[#E54826]">9</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden text-[#8E95A5] hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1" aria-label="Primary Workspace Navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#171B24] text-white border border-[#252B3B]'
                      : 'text-[#8E95A5] hover:text-white hover:bg-[#131720] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#E54826]' : ''}`} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Indexed Tag Summary */}
          <div className="pt-4 border-t border-[#1A1F2A] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#8E95A5]">
              <span>Top Indexed Tags</span>
              <span className="font-mono tabular-nums text-[#6B7385]">{tagStats.length}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tagStats.slice(0, 6).map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => {
                    handleJumpToTagInLibrary(t.tag);
                    setMobileNavOpen(false);
                  }}
                  className="text-[11px] font-mono text-[#9CA3AF] hover:text-[#FF785A] transition-colors cursor-pointer"
                >
                  #{t.tag}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Creator Profile / Auth Footer */}
        <div className="p-4 border-t border-[#1F2430]">
          {!authReady ? (
            <div className="h-10 bg-[#141821] rounded-md" />
          ) : user ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={user.photoURL || '/src/assets/images/avatar_creator_lead_1795754430528.jpg'}
                  alt={profile?.displayName || user.displayName || 'Creator'}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-md object-cover border border-[#242A38] shrink-0 bg-[#181C26]"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">
                    {profile?.studioName || user.displayName || 'Creator Studio'}
                  </div>
                  <div className="text-[11px] text-[#8E95A5] truncate">
                    {user.email || 'Verified account'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(true)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded border border-[#242A38] text-[#D1D5DB] hover:text-white hover:border-[#374151] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Settings className="w-3 h-3" aria-hidden="true" />
                  <span>Account</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded border border-[#242A38] text-[#A0A8B8] hover:text-white hover:border-[#DC2626]/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3 h-3" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-[11px] text-[#8E95A5] leading-relaxed">
                Sign in with Google to sync your studio profile and saved videos.
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md bg-[#171B24] text-white border border-[#2B3242] hover:border-[#E54826] transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-[#E54826]" aria-hidden="true" />
                <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, search + action controls on right */}
        <header className="sticky top-0 z-20 h-16 bg-[#0B0D11]/95 backdrop-blur border-b border-[#1F2430] px-4 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-md border border-[#1F2430] text-[#A0A8B8] hover:text-white cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs sm:text-sm font-medium text-[#8E95A5] truncate">
              <span className="text-[#6B7385]">dragon9</span>
              <span className="mx-2 text-[#4B5563]">/</span>
              <span className="text-white">{viewTitleMap[activeView]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden md:block w-64">
              <Search className="w-3.5 h-3.5 text-[#6B7385] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeView !== 'library') setActiveView('library');
                }}
                placeholder="Search videos or #tags..."
                aria-label="Search videos or tags"
                className="w-full bg-[#12151C] border border-[#1F2430] rounded-md pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#6B7385] focus:outline-none focus:border-[#E54826]"
              />
            </div>

            {!user && authReady && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#2B3242] bg-[#12151C] text-[#E5E7EB] hover:text-white hover:border-[#3E475C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {signingIn ? 'Signing in...' : 'Sign In'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveView('upload')}
              className="px-4 py-2 text-xs font-medium rounded-md bg-[#E54826] text-white hover:bg-[#D43D1D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Video
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {authError && (
            <div className="mb-6 bg-[#1A1113] border border-[#DC2626]/50 rounded-lg p-3.5 flex items-center justify-between gap-3 text-xs text-[#FCA5A5]">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" aria-hidden="true" />
                <span className="truncate">{authError}</span>
              </div>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Dismiss auth error"
                className="text-[#FCA5A5] hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeView === 'library' && (
            <VideoLibrary
              videos={videos}
              tagStats={tagStats}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              selectedTags={selectedTags}
              onToggleTag={handleToggleTagFilter}
              onClearTags={() => setSelectedTags([])}
              tagMatchMode={tagMatchMode}
              onChangeTagMatchMode={setTagMatchMode}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              sortBy={sortBy}
              onSortChange={setSortBy}
              onOpenVideo={handleOpenVideo}
              onOpenUpload={() => setActiveView('upload')}
              loading={loading}
              bookmarkedIds={bookmarkedIds}
              onlySaved={onlySaved}
              onToggleOnlySaved={user ? () => setOnlySaved((s) => !s) : undefined}
              onToggleBookmark={(v) => void toggleBookmark(v)}
            />
          )}

          {activeView === 'player' && activeVideo && (
            <StreamPlayer
              video={activeVideo}
              allTags={allTagNames}
              onBackToLibrary={() => setActiveView('library')}
              onSelectTagFilter={handleJumpToTagInLibrary}
              onUpdateVideoMetadata={handleUpdateVideoMetadata}
              onTelemetryEvent={handleTelemetryEvent}
              defaultRegionCode={profile?.preferredRegion || 'IAD'}
              isBookmarked={bookmarkedIds.has(activeVideo.id)}
              onToggleBookmark={(v) => void toggleBookmark(v)}
            />
          )}

          {activeView === 'analytics' && (
            <AnalyticsDashboard
              snapshot={analytics}
              videos={videos}
              wsConnected={wsConnected}
              onToggleSimulation={handleToggleSimulation}
              onSelectTagFilter={handleJumpToTagInLibrary}
              onOpenVideo={handleOpenVideo}
            />
          )}

          {activeView === 'upload' && (
            <Upload
              existingTags={allTagNames}
              onUploadComplete={(newVid) => {
                setVideos((prev) => (prev.some((v) => v.id === newVid.id) ? prev : [newVid, ...prev]));
                void fetchCatalogAndTags();
              }}
              onOpenPlayer={(vid) => handleOpenVideo(vid)}
              onBackToLibrary={() => setActiveView('library')}
            />
          )}
        </main>
      </div>

      {/* Creator Account Settings Modal */}
      {accountModalOpen && user && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#12151C] border border-[#1F2430] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1F2430] pb-3">
              <h2 className="text-base font-semibold text-white">Creator Account Settings</h2>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                aria-label="Close account settings"
                className="text-[#8E95A5] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingProfile(true);
                await updateCreatorProfile({
                  studioName: studioDraft || profile?.studioName || 'dragon9 Studio',
                  preferredRegion: regionDraft,
                });
                setSavingProfile(false);
                setAccountModalOpen(false);
              }}
              className="space-y-4"
            >
              <div className="space-y-1">
                <div className="text-xs text-[#8E95A5]">Signed-in Email</div>
                <div className="text-xs font-mono text-[#D1D5DB]">{user.email}</div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="account-studio-name" className="block text-xs font-medium text-[#D1D5DB]">
                  Studio / Channel Name
                </label>
                <input
                  id="account-studio-name"
                  type="text"
                  required
                  maxLength={100}
                  value={studioDraft}
                  onChange={(e) => setStudioDraft(e.target.value)}
                  className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#E54826]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="account-edge-region" className="block text-xs font-medium text-[#D1D5DB]">
                  Preferred Streaming Edge POP
                </label>
                <select
                  id="account-edge-region"
                  value={regionDraft}
                  onChange={(e) => setRegionDraft(e.target.value as EdgeRegionCode)}
                  className="w-full bg-[#0B0D11] border border-[#1F2430] rounded-md px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E54826]"
                >
                  <option value="TYO">Tokyo · ap-northeast (TYO)</option>
                  <option value="FRA">Frankfurt · eu-central (FRA)</option>
                  <option value="IAD">Virginia · us-east (IAD)</option>
                  <option value="SIN">Singapore · ap-south (SIN)</option>
                  <option value="LHR">London · eu-west (LHR)</option>
                  <option value="GRU">São Paulo · sa-east (GRU)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1F2430]">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#242A38] text-[#A0A8B8] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-[#E54826] text-white hover:bg-[#D43D1D] disabled:opacity-40 cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
