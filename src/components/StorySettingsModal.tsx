import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Loader2,
  Lock,
  Move,
  Plus,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ACCESS_TIERS,
  COVER_OPTIONS,
  DEFAULT_COVER_CROP,
  DEFAULT_STORY_CONFIG,
  GENRES,
  getDefaultFreeChapterIds,
  getEffectiveFreeChapterIds,
  getFreemiumSequenceWarning,
  getMinFreeChapterCount,
  hasCustomFreemiumSelection,
  LANGUAGES,
  normalizeCoverCrop,
  STORY_LENGTHS,
  TARGET_AUDIENCES,
  WRITING_STYLES,
} from '../types';
import type {
  AccessTier,
  Chapter,
  CoverCrop,
  CoverOption,
  OpenRouterModelOption,
  Story,
  StoryDetail,
  StoryLength,
  StoryStatus,
  TargetAudience,
  WritingStyle,
} from '../types';
import { api } from '../api';
import type { StoryPayload } from '../api';
import { CoverImage } from './CoverImage';
import { ModelSelect } from './ModelSelect';

interface StorySettingsModalProps {
  mode: 'create' | 'edit';
  initialStory?: Story | StoryDetail | null;
  saving: boolean;
  isAdmin: boolean;
  defaultAuthorName?: string;
  openRouterModels: OpenRouterModelOption[];
  onSave: (payload: StoryPayload) => Promise<void>;
  onSetStoryStatus?: (nextStatus: StoryStatus) => Promise<void> | void;
  onClose: () => void;
}

const WIZARD_STEPS = [
  { id: 0, label: 'Concept' },
  { id: 1, label: 'World & Cast' },
  { id: 2, label: 'Voice & Model' },
  { id: 3, label: 'Access & Author' },
  { id: 4, label: 'Cover' },
] as const;

const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function StorySettingsModal({
  mode,
  initialStory,
  saving,
  isAdmin,
  defaultAuthorName,
  openRouterModels,
  onSave,
  onSetStoryStatus,
  onClose,
}: StorySettingsModalProps) {
  const [step, setStep] = useState(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState(
    mode === 'edit' ? WIZARD_STEPS.length - 1 : 0
  );

  const [title, setTitle] = useState(initialStory?.title ?? '');
  const [genre, setGenre] = useState(initialStory?.genre || DEFAULT_STORY_CONFIG.genre);
  const [synopsis, setSynopsis] = useState(initialStory?.synopsis ?? '');
  const [characterDetails, setCharacterDetails] = useState(initialStory?.characterDetails ?? '');
  const [settingAtmosphere, setSettingAtmosphere] = useState(initialStory?.settingAtmosphere ?? '');
  const [targetAudience, setTargetAudience] = useState<TargetAudience>(
    initialStory?.targetAudience ?? DEFAULT_STORY_CONFIG.targetAudience
  );
  const [writingStyle, setWritingStyle] = useState<WritingStyle>(
    initialStory?.writingStyle ?? DEFAULT_STORY_CONFIG.writingStyle
  );
  const [storyLength, setStoryLength] = useState<StoryLength>(
    initialStory?.storyLength ?? DEFAULT_STORY_CONFIG.storyLength
  );
  const [language, setLanguage] = useState(initialStory?.language ?? DEFAULT_STORY_CONFIG.language);
  const [aiModel, setAiModel] = useState(initialStory?.aiModel ?? DEFAULT_STORY_CONFIG.aiModel);
  const [accessTier, setAccessTier] = useState<AccessTier>(
    initialStory?.accessTier ?? DEFAULT_STORY_CONFIG.accessTier
  );
  const initialStatus: StoryStatus =
    mode === 'create'
      ? 'draft'
      : initialStory?.status ?? (initialStory?.isPublished === false ? 'draft' : 'published');
  const [status, setStatus] = useState<StoryStatus>(initialStatus);
  const [authorName, setAuthorName] = useState(
    mode === 'create' ? defaultAuthorName ?? '' : initialStory?.authorName ?? ''
  );
  const [authorBio, setAuthorBio] = useState(initialStory?.authorBio ?? '');
  const [coverImage, setCoverImage] = useState(initialStory?.coverImage ?? COVER_OPTIONS[0].path);
  const [coverCrop, setCoverCrop] = useState<CoverCrop>(
    normalizeCoverCrop(initialStory?.coverCrop ?? DEFAULT_COVER_CROP)
  );
  const [builtInCovers, setBuiltInCovers] = useState<CoverOption[]>(COVER_OPTIONS);
  const [addingBuiltInCover, setAddingBuiltInCover] = useState(false);
  const [isBuiltInDragOver, setIsBuiltInDragOver] = useState(false);
  const builtInFileInputRef = useRef<HTMLInputElement | null>(null);
  const builtInStripRef = useRef<HTMLDivElement | null>(null);
  const builtInPointerXRef = useRef<number | null>(null);

  const storyChapters: Chapter[] =
    initialStory && 'chapters' in initialStory && Array.isArray(initialStory.chapters)
      ? initialStory.chapters
      : [];
  const publishedStoryChapters = storyChapters.filter((ch) => ch.isPublished !== false);
  const scopedFreemiumChapters =
    publishedStoryChapters.length > 0 ? publishedStoryChapters : storyChapters;
  const solePublishedChapterId =
    publishedStoryChapters.length === 1
      ? publishedStoryChapters[0].id
      : storyChapters.length === 1
      ? storyChapters[0].id
      : null;
  const minFreeChapterCount = getMinFreeChapterCount(scopedFreemiumChapters.length);

  const [selectedFreeIds, setSelectedFreeIds] = useState<Set<string>>(() =>
    getEffectiveFreeChapterIds(storyChapters)
  );
  const [freeSelectionDirty, setFreeSelectionDirty] = useState(false);
  const [resetFreeToDefault, setResetFreeToDefault] = useState(false);

  const isStatusLockedForWriter = mode === 'edit' && !isAdmin && initialStatus === 'inactive';
  const accessTierLocked =
    mode === 'edit' && !isAdmin && (initialStatus === 'published' || initialStatus === 'inactive');
  const freemiumPickerDisabled = isStatusLockedForWriter;

  const effectiveSelectedFreeIds = new Set<string>(selectedFreeIds);
  if (solePublishedChapterId) {
    effectiveSelectedFreeIds.add(solePublishedChapterId);
  }
  const selectedScopedFreeCount = scopedFreemiumChapters.filter((ch) =>
    effectiveSelectedFreeIds.has(ch.id)
  ).length;
  const freemiumBelowMinimum =
    accessTier === 'freemium' &&
    mode === 'edit' &&
    scopedFreemiumChapters.length > 0 &&
    selectedScopedFreeCount < minFreeChapterCount;
  const freemiumSequenceWarning =
    accessTier === 'freemium' && mode === 'edit'
      ? getFreemiumSequenceWarning(scopedFreemiumChapters, effectiveSelectedFreeIds)
      : null;
  const isCustomFreemium =
    !resetFreeToDefault && (freeSelectionDirty || hasCustomFreemiumSelection(storyChapters));

  const toggleFreeChapterId = (chapterId: string) => {
    if (freemiumPickerDisabled) return;
    if (solePublishedChapterId && chapterId === solePublishedChapterId) return;
    setResetFreeToDefault(false);
    setFreeSelectionDirty(true);
    setSelectedFreeIds((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) {
        next.delete(chapterId);
      } else {
        next.add(chapterId);
      }
      if (solePublishedChapterId) {
        next.add(solePublishedChapterId);
      }
      return next;
    });
  };

  const applyFirstHalfFree = () => {
    const defaults = getDefaultFreeChapterIds(storyChapters);
    if (solePublishedChapterId) defaults.add(solePublishedChapterId);
    setSelectedFreeIds(defaults);
    setResetFreeToDefault(false);
    setFreeSelectionDirty(true);
  };

  const applyAllFree = () => {
    setSelectedFreeIds(new Set(storyChapters.map((ch) => ch.id)));
    setResetFreeToDefault(false);
    setFreeSelectionDirty(true);
  };

  const applyResetDefaultFree = () => {
    const defaults = getDefaultFreeChapterIds(storyChapters);
    if (solePublishedChapterId) defaults.add(solePublishedChapterId);
    setSelectedFreeIds(defaults);
    setResetFreeToDefault(true);
    setFreeSelectionDirty(true);
  };

  const [uploadingCover, setUploadingCover] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Interactive crop drag state
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const isCustomUploadedCover =
    Boolean(coverImage) &&
    (coverImage.startsWith('/api/uploads/') || /^https?:\/\//i.test(coverImage));

  useEffect(() => {
    let active = true;
    api.listBuiltInCovers()
      .then(({ covers }) => {
        if (active) setBuiltInCovers(covers);
      })
      .catch(() => {
        // Keep the shipped editions if the settings request fails.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const strip = builtInStripRef.current;
      const pointerX = builtInPointerXRef.current;
      if (strip && pointerX !== null) {
        const rect = strip.getBoundingClientRect();
        const edgeSize = 64;
        const localX = pointerX - rect.left;
        if (localX >= 0 && localX <= rect.width) {
          if (localX < edgeSize) {
            strip.scrollLeft -= Math.ceil((edgeSize - localX) / edgeSize * 10);
          } else if (localX > rect.width - edgeSize) {
            strip.scrollLeft += Math.ceil((localX - (rect.width - edgeSize)) / edgeSize * 10);
          }
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 0 && !title.trim()) {
      return 'Please enter a story title to continue.';
    }
    return null;
  };

  const goToStep = (next: number) => {
    if (next < 0 || next >= WIZARD_STEPS.length) return;
    if (next > step) {
      for (let i = step; i < next; i++) {
        const err = validateStep(i);
        if (err) {
          setStep(i);
          setLocalError(err);
          return;
        }
      }
    }
    setLocalError(null);
    setStep(next);
    setMaxVisitedStep((prev) => Math.max(prev, next));
  };

  const handleUploadFile = async (file: File) => {
    setLocalError(null);
    setUploadNotice(null);

    if (!ACCEPTED_TYPES.has(file.type.toLowerCase())) {
      setLocalError('Please choose a PNG, JPG, WebP, or GIF image file.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setLocalError('Cover image must be 3 MB or smaller.');
      return;
    }

    setUploadingCover(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const result = await api.uploadCoverImage(dataUrl);
      setCoverImage(result.url);
      setCoverCrop(DEFAULT_COVER_CROP);
      setUploadNotice('Custom cover uploaded. Drag the preview or adjust zoom to frame it.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not upload cover image.');
    } finally {
      setUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddBuiltInCover = async (file: File) => {
    setLocalError(null);
    if (!ACCEPTED_TYPES.has(file.type.toLowerCase())) {
      setLocalError('Please choose a PNG, JPG, WebP, or GIF image file.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setLocalError('Cover image must be 3 MB or smaller.');
      return;
    }

    setAddingBuiltInCover(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const result = await api.uploadCoverImage(dataUrl);
      const label = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Untitled edition';
      const next = [...builtInCovers, { label, path: result.url }];
      await api.updateBuiltInCovers(next);
      setBuiltInCovers(next);
      setCoverImage(result.url);
      setCoverCrop(DEFAULT_COVER_CROP);
      setUploadNotice('Built-in edition added.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not add built-in cover.');
    } finally {
      setAddingBuiltInCover(false);
      if (builtInFileInputRef.current) builtInFileInputRef.current.value = '';
    }
  };

  const saveBuiltInCovers = async (next: CoverOption[]) => {
    setBuiltInCovers(next);
    try {
      await api.updateBuiltInCovers(next);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not save built-in editions.');
    }
  };

  const removeBuiltInCover = async (opt: CoverOption) => {
    const next = builtInCovers.filter((cover) => cover.path !== opt.path);
    if (opt.path.startsWith('/api/uploads/') || opt.path.startsWith('/src/assets/images/')) {
      try {
        await api.deleteBuiltInCoverFile(opt.path);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Could not delete cover file.');
        return;
      }
    }
    if (coverImage === opt.path) setCoverImage(next[0]?.path ?? '');
    await saveBuiltInCovers(next);
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!coverImage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: coverCrop.x,
      startY: coverCrop.y,
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - origin.pointerX) / Math.max(1, rect.width)) * 100;
    const dy = ((e.clientY - origin.pointerY) / Math.max(1, rect.height)) * 100;
    // Invert delta so dragging right moves image right (focal point shifts left)
    const sensitivity = Math.max(0.85, 1.3 / coverCrop.zoom);
    setCoverCrop((prev) =>
      normalizeCoverCrop({
        zoom: prev.zoom,
        x: origin.startX - dx * sensitivity,
        y: origin.startY - dy * sensitivity,
      })
    );
  };

  const handleCropPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
    dragOriginRef.current = null;
    setIsPanning(false);
  };

  const performSave = async () => {
    const titleErr = validateStep(0);
    if (titleErr) {
      setStep(0);
      setLocalError(titleErr);
      return;
    }

    if (
      accessTier === 'freemium' &&
      mode === 'edit' &&
      storyChapters.length > 0 &&
      !freemiumPickerDisabled &&
      !resetFreeToDefault &&
      selectedScopedFreeCount < minFreeChapterCount
    ) {
      setStep(3);
      setLocalError(
        `Select at least ${minFreeChapterCount} of ${scopedFreemiumChapters.length} ${
          publishedStoryChapters.length > 0 ? 'published ' : ''
        }chapter${scopedFreemiumChapters.length === 1 ? '' : 's'} (20% minimum) to keep free in Freemium mode.`
      );
      return;
    }

    setLocalError(null);
    const shouldIncludeFreeSelection =
      accessTier === 'freemium' &&
      mode === 'edit' &&
      storyChapters.length > 0 &&
      !freemiumPickerDisabled &&
      freeSelectionDirty;

    const payload: StoryPayload = {
      title: title.trim(),
      genre: genre.trim(),
      synopsis: synopsis.trim(),
      characterDetails: characterDetails.trim(),
      settingAtmosphere: settingAtmosphere.trim(),
      targetAudience,
      writingStyle,
      storyLength,
      language,
      aiModel,
      ...(accessTierLocked ? {} : { accessTier }),
      ...(shouldIncludeFreeSelection
        ? resetFreeToDefault
          ? { resetFreeChapters: true }
          : { freeChapterIds: Array.from(effectiveSelectedFreeIds) }
        : {}),
      ...(isStatusLockedForWriter ? {} : { status, isPublished: status === 'published' }),
      authorName: authorName.trim(),
      authorBio: authorBio.trim(),
      coverImage,
      coverCrop: normalizeCoverCrop(coverCrop),
    };
    try {
      await onSave(payload);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not save story settings.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === 'create' && step < WIZARD_STEPS.length - 1) {
      goToStep(step + 1);
      return;
    }

    await performSave();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-settings-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="story-settings-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              {mode === 'create' ? 'New Story Wizard' : 'Story Context & Options'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Step {step + 1} of {WIZARD_STEPS.length} · {WIZARD_STEPS[step].label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 5-Step Stepper */}
        <nav
          aria-label="Story setup steps"
          className="grid shrink-0 grid-cols-5 border-b border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:px-6 dark:border-slate-800 dark:bg-[#0D1218]"
        >
          {WIZARD_STEPS.map((s) => {
            const isActive = step === s.id;
            const isDone = s.id < step || (mode === 'edit' && s.id !== step);
            const canJump = mode === 'edit' || s.id <= maxVisitedStep;
            return (
              <button
                key={s.id}
                type="button"
                disabled={!canJump}
                onClick={() => goToStep(s.id)}
                className={`flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:justify-start sm:px-2 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-50 dark:ring-slate-700'
                    : canJump
                    ? 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-medium ${
                    isActive
                      ? 'bg-teal-800 text-white dark:bg-teal-500 dark:text-slate-950'
                      : isDone
                      ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                      : 'border border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  {s.id < step && mode === 'create' ? <Check className="h-3 w-3" /> : s.id + 1}
                </span>
                <span className="hidden min-w-0 truncate text-[11px] font-medium sm:block">
                  {s.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="studio-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {localError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
                {localError}
              </div>
            )}

            {/* Step 1: Concept */}
            {step === 0 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="story-title"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Story Title
                    </label>
                    <input
                      id="story-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., The Saltwater Cartographer"
                      className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      autoFocus
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-genre"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Genre
                    </label>
                    <select
                      id="story-genre"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="story-synopsis"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Premise / Synopsis{' '}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="story-synopsis"
                    rows={4}
                    value={synopsis}
                    onChange={(e) => setSynopsis(e.target.value)}
                    placeholder="A brief hook describing the central conflict, mystery, or journey..."
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Step 2: World & Cast */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="story-chars"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Character Details{' '}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="story-chars"
                    rows={4}
                    value={characterDetails}
                    onChange={(e) => setCharacterDetails(e.target.value)}
                    placeholder="Names, ages, motivations, quirks, relationships (or leave blank / enter NA)..."
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    autoFocus
                  />
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Leave blank or enter <span className="font-mono">NA</span> / <span className="font-mono">none</span> if you don&apos;t want preset characters forced into the story.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="story-setting"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Setting and Atmosphere{' '}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="story-setting"
                    rows={3}
                    value={settingAtmosphere}
                    onChange={(e) => setSettingAtmosphere(e.target.value)}
                    placeholder="Location, season, sensory mood, era, lighting, weather..."
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Step 3: Voice & Model */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-audience"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Target Audience
                    </label>
                    <select
                      id="story-audience"
                      value={targetAudience}
                      onChange={(e) => setTargetAudience(e.target.value as TargetAudience)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {TARGET_AUDIENCES.map((aud) => (
                        <option key={aud} value={aud}>
                          {aud}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-style"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Writing Style
                    </label>
                    <select
                      id="story-style"
                      value={writingStyle}
                      onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {WRITING_STYLES.map((style) => (
                        <option key={style} value={style}>
                          {style}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-lang"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Language
                    </label>
                    <select
                      id="story-lang"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-length"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Chapter Length
                    </label>
                    <select
                      id="story-length"
                      value={storyLength}
                      onChange={(e) => setStoryLength(e.target.value as StoryLength)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {STORY_LENGTHS.map((len) => (
                        <option key={len} value={len}>
                          {len}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-model"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      AI Model
                    </label>
                    <ModelSelect
                      id="story-model"
                      value={aiModel}
                      onChange={setAiModel}
                      openRouterModels={openRouterModels}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                  These story-level settings are used every time you generate new chapters, twists, character arcs, or continue the narrative.
                </div>
              </div>
            )}

            {/* Step 4: Access & Author (Dedicated Step) */}
            {step === 3 && (
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Publication Status
                          {isStatusLockedForWriter && (
                            <Lock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          )}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {mode === 'create'
                            ? 'New stories start as Draft until you add and publish at least one chapter.'
                            : 'Switch between Draft and Published anytime. Only admins can mark a story Inactive.'}
                        </p>
                      </div>
                      <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                        {(mode === 'create'
                          ? (['draft'] as const)
                          : (['draft', 'published'] as const)
                        ).map((option) => {
                          const active = status === option;
                          const label = option === 'draft' ? 'Draft' : 'Published';
                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={isStatusLockedForWriter}
                              onClick={() => setStatus(option)}
                              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                active
                                  ? option === 'published'
                                    ? 'bg-teal-800 text-white dark:bg-teal-600'
                                    : 'bg-amber-600 text-white dark:bg-amber-600'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        {initialStatus === 'inactive' && (
                          <span className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-rose-600">
                            Inactive
                          </span>
                        )}
                      </div>
                    </div>
                    {isStatusLockedForWriter && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        This story is inactive and hidden from readers. Only an admin can reactivate it.
                      </p>
                    )}
                    {!isStatusLockedForWriter && accessTierLocked && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        You can unpublish this story back to Draft anytime. Access tier remains locked while published unless changed by an admin.
                      </p>
                    )}
                    {status === 'published' && mode === 'edit' && (initialStory?.chapterCount ?? 0) === 0 && (
                      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                        Add at least one chapter before publishing this story.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Reader Access Tier
                        {accessTierLocked && (
                          <Lock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        )}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Control who can read this story and whether sign-in is required for locked chapters.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {ACCESS_TIERS.map((tier) => {
                      const active = accessTier === tier.id;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          disabled={accessTierLocked}
                          aria-pressed={active}
                          onClick={() => setAccessTier(tier.id)}
                          className={`rounded-lg border p-3.5 text-left transition-colors disabled:cursor-not-allowed ${
                            active
                              ? 'border-teal-800 bg-teal-50/70 ring-1 ring-teal-800/20 dark:border-teal-400 dark:bg-teal-950/40 dark:ring-teal-400/20'
                              : 'border-slate-200 bg-white hover:border-slate-300 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                active
                                  ? 'text-teal-900 dark:text-teal-200'
                                  : 'text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {tier.label}
                            </span>
                            {accessTierLocked && active && (
                              <Lock className="h-3 w-3 shrink-0 text-teal-800/80 dark:text-teal-300/80" />
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {tier.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  {accessTierLocked && (
                    <p className="rounded-md border border-[#FA8072]/70 bg-[#FA8072]/18 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-[#7A231B] dark:border-[#FA8072]/50 dark:bg-[#FA8072]/15 dark:text-[#FFD2CB]">
                      The access mode options above are locked - connect admin, if you need to change. You can still edit all other story settings{accessTier === 'freemium' ? ' and choose which chapters stay free below' : ''}.
                    </p>
                  )}

                  {accessTier === 'freemium' && (
                    <div className="space-y-3 rounded-lg border border-teal-200/80 bg-teal-50/40 p-4 dark:border-teal-800/60 dark:bg-teal-950/20">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Freemium free chapters
                          </h4>
                          {storyChapters.length === 0 ? (
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                              Once you add chapters, you can pick which ones stay free here (minimum 20% free; a single published chapter always stays unlocked).
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                              {selectedScopedFreeCount} of {scopedFreemiumChapters.length}{' '}
                              {publishedStoryChapters.length > 0 ? 'published ' : ''}
                              chapter{scopedFreemiumChapters.length === 1 ? '' : 's'} free · minimum{' '}
                              {minFreeChapterCount} (20%)
                              {isCustomFreemium ? ' · Custom selection' : ' · Default first 50%'}
                            </p>
                          )}
                        </div>

                        {storyChapters.length > 1 && !freemiumPickerDisabled && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={applyFirstHalfFree}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              First 50%
                            </button>
                            <button
                              type="button"
                              onClick={applyAllFree}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              All free
                            </button>
                            {isCustomFreemium && (
                              <button
                                type="button"
                                onClick={applyResetDefaultFree}
                                className="rounded px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100/70 dark:text-teal-300 dark:hover:bg-teal-900/40"
                              >
                                Reset default
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {storyChapters.length > 0 && publishedStoryChapters.length === 1 && (
                        <p className="rounded-md border border-teal-200 bg-white/80 px-3 py-2 text-[11px] text-teal-900 dark:border-teal-800/70 dark:bg-slate-900/60 dark:text-teal-200">
                          Only 1 published chapter exists — Freemium mode cannot lock it, so it stays open to all readers.
                        </p>
                      )}

                      {freemiumBelowMinimum && (
                        <p className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            Select at least {minFreeChapterCount} of {scopedFreemiumChapters.length}{' '}
                            {publishedStoryChapters.length > 0 ? 'published ' : ''}
                            chapter{scopedFreemiumChapters.length === 1 ? '' : 's'} (20% minimum) to keep free before saving.
                          </span>
                        </p>
                      )}

                      {!freemiumBelowMinimum && freemiumSequenceWarning && (
                        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{freemiumSequenceWarning}</span>
                        </p>
                      )}

                      {storyChapters.length > 0 && (
                        <div className="studio-scroll max-h-56 divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                          {storyChapters.map((ch) => {
                            const isSolePublished = ch.id === solePublishedChapterId;
                            const checked = effectiveSelectedFreeIds.has(ch.id);
                            const disabled = freemiumPickerDisabled || isSolePublished;
                            return (
                              <label
                                key={ch.id}
                                className={`flex items-center justify-between gap-3 px-3 py-2 text-xs transition-colors ${
                                  disabled
                                    ? 'cursor-not-allowed bg-slate-50/70 opacity-80 dark:bg-slate-900/60'
                                    : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={disabled}
                                    onChange={() => toggleFreeChapterId(ch.id)}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-800 accent-teal-800 focus:ring-teal-700 dark:border-slate-600 dark:accent-teal-500"
                                  />
                                  <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                    Ch {String(ch.chapterOrder).padStart(2, '0')}
                                  </span>
                                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                    {ch.title}
                                  </span>
                                  {ch.isPublished === false && (
                                    <span className="shrink-0 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                      Draft
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`shrink-0 text-[11px] font-medium ${
                                    isSolePublished || checked
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {isSolePublished ? (
                                    'Required free'
                                  ) : checked ? (
                                    'Free'
                                  ) : (
                                    <span className="inline-flex items-center gap-1">
                                      <Lock className="h-3 w-3" />
                                      Sign-in
                                    </span>
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Author Information
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Displayed gracefully on story cards, the featured banner, and the reader edition header.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-author-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Author Name{' '}
                      <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="story-author-name"
                      type="text"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="e.g., Aarav Kulkarni"
                      className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="story-author-bio"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Short Author Bio{' '}
                      <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <textarea
                      id="story-author-bio"
                      rows={3}
                      value={authorBio}
                      onChange={(e) => setAuthorBio(e.target.value)}
                      placeholder="A brief note about the author or inspiration behind this story..."
                      className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 5: Cover with Interactive Adjust / Crop / Resize */}
            {step === 4 && (
              <div className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-12">
                  {/* Interactive Crop/Pan/Zoom Card Preview */}
                  <div className="sm:col-span-6">
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0E1319]">
                      <div
                        onPointerDown={handleCropPointerDown}
                        onPointerMove={handleCropPointerMove}
                        onPointerUp={handleCropPointerUp}
                        onPointerCancel={handleCropPointerUp}
                        className={`relative aspect-[16/10] w-full touch-none overflow-hidden bg-slate-200 dark:bg-slate-800 ${
                          coverImage ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
                        }`}
                        title={coverImage ? 'Drag to reposition cover image' : undefined}
                      >
                        <CoverImage
                          src={coverImage}
                          alt={`Preview cover for ${title || 'Untitled story'}`}
                          crop={coverCrop}
                          title={title.trim() || 'Untitled Story'}
                        />
                        {coverImage && (
                          <div className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-slate-950/65 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-xs">
                            <Move className="h-3 w-3" />
                            Drag to frame
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 p-3.5">
                        <div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {[genre, language, accessTier].filter(Boolean).join(' · ')}
                          </div>
                          <div className="mt-0.5 truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {title.trim() || 'Untitled Story'}
                          </div>
                          {authorName.trim() && (
                            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              by {authorName.trim()}
                            </div>
                          )}
                        </div>

                        {coverImage && (
                          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                              <span className="inline-flex items-center gap-1 font-medium">
                                <ZoomIn className="h-3 w-3" />
                                Crop & Zoom
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {Math.round(coverCrop.zoom * 100)}%
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setCoverCrop(DEFAULT_COVER_CROP)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 hover:underline dark:text-teal-400"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Reset
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              aria-label="Cover zoom level"
                              min={1}
                              max={2.2}
                              step={0.05}
                              value={coverCrop.zoom}
                              onChange={(e) =>
                                setCoverCrop((prev) =>
                                  normalizeCoverCrop({
                                    ...prev,
                                    zoom: Number(e.target.value),
                                  })
                                )
                              }
                              className="h-1.5 w-full cursor-pointer accent-teal-700"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Upload dropzone */}
                  <div className="flex flex-col justify-between gap-3 sm:col-span-6">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        const dropped = e.dataTransfer.files?.[0];
                        if (dropped) void handleUploadFile(dropped);
                      }}
                      className={`flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
                        isDraggingFile
                          ? 'border-teal-700 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/30'
                          : 'border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-[#0D1218]'
                      }`}
                    >
                      {uploadingCover ? (
                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Uploading cover image…
                        </div>
                      ) : (
                        <>
                          <ImagePlus className="h-5 w-5 text-slate-400 dark:text-slate-500" />
                          <p className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                            Upload custom cover artwork
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Drag & drop or browse · PNG, JPG, WebP, GIF · up to 3 MB
                          </p>
                          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleUploadFile(file);
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              Choose image
                            </button>
                            {isCustomUploadedCover && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCoverImage(builtInCovers[0]?.path ?? '');
                                  setCoverCrop(DEFAULT_COVER_CROP);
                                  setUploadNotice(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {uploadNotice && (
                      <p className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                        {uploadNotice}
                      </p>
                    )}
                  </div>
                </div>

                {/* Built-in editions */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Drag - n - Drop an image here to add more built-in covers</span>

                    {isAdmin && (
                      <>
                        <input
                          ref={builtInFileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleAddBuiltInCover(file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={addingBuiltInCover}
                          onClick={() => builtInFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          {addingBuiltInCover ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Add built-in cover
                        </button>
                      </>
                    )}
                  </div>
                  <div
                    ref={builtInStripRef}
                    onMouseMove={(e) => {
                      builtInPointerXRef.current = e.clientX;
                    }}
                    onMouseLeave={() => {
                      builtInPointerXRef.current = null;
                    }}
                    onDragEnter={(e) => {
                      if (isAdmin && e.dataTransfer.types.includes('Files')) setIsBuiltInDragOver(true);
                    }}
                    onDragOver={(e) => {
                      if (!isAdmin) return;
                      e.preventDefault();
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsBuiltInDragOver(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsBuiltInDragOver(false);
                      if (!isAdmin) return;
                      const files = Array.from(e.dataTransfer.files);
                      if (files[0]) void handleAddBuiltInCover(files[0]);
                    }}
                    className={`flex gap-3 overflow-x-auto pb-2 transition-colors ${
                      isBuiltInDragOver ? 'rounded-md bg-teal-50/70 ring-2 ring-teal-500/40 dark:bg-teal-950/30' : ''
                    }`}
                  >
                    {builtInCovers.map((opt, index) => {
                      const selected = coverImage === opt.path;
                      return (
                        <div
                          key={`${opt.path}-${index}`}
                          className={`group relative w-36 shrink-0 overflow-hidden rounded-md border text-left transition-colors ${
                            selected
                              ? 'border-teal-700 ring-2 ring-teal-700/20 dark:border-teal-400 dark:ring-teal-400/20'
                              : 'border-slate-200 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setCoverImage(opt.path);
                              setCoverCrop(DEFAULT_COVER_CROP);
                              setUploadNotice(null);
                            }}
                            className="block w-full text-left"
                          >
                            {opt.path ? (
                              <img
                                src={opt.path}
                                alt={opt.label}
                                referrerPolicy="no-referrer"
                                className="h-20 w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-20 w-full items-center justify-center bg-gradient-to-br from-slate-800 to-teal-950 text-[11px] font-medium text-white">
                                Cloth
                              </div>
                            )}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              aria-label={`Delete ${opt.label}`}
                              title="Delete built-in cover"
                              onClick={() => void removeBuiltInCover(opt)}
                              className="absolute top-1.5 right-1.5 rounded-full bg-slate-950/80 p-1.5 text-white opacity-0 shadow transition-opacity hover:bg-red-700 group-hover:opacity-100 focus:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {builtInCovers.length === 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      No built-in editions yet. Admins can add one above.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={() => goToStep(step - 1)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              )}
              {mode === 'edit' && isAdmin && onSetStoryStatus && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const nextStatus: StoryStatus =
                      initialStatus === 'published' ? 'inactive' : 'published';
                    void onSetStoryStatus(nextStatus);
                    onClose();
                  }}
                  className={`text-xs font-medium hover:underline disabled:opacity-50 ${
                    initialStatus === 'published'
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-teal-800 dark:text-teal-400'
                  }`}
                >
                  {initialStatus === 'published'
                    ? 'Make inactive'
                    : initialStatus === 'inactive'
                    ? 'Reactivate & publish'
                    : 'Publish story'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {mode === 'edit' && step < WIZARD_STEPS.length - 1 && (
                <button
                  type="button"
                  disabled={saving || uploadingCover}
                  onClick={() => void performSave()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {saving ? 'Saving…' : 'Save Options'}
                </button>
              )}

              {step < WIZARD_STEPS.length - 1 ? (
                <button
                  key="wizard-next"
                  type="button"
                  onClick={() => goToStep(step + 1)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  key="wizard-submit"
                  type="submit"
                  disabled={saving || uploadingCover}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {saving ? 'Saving…' : mode === 'create' ? 'Create Story' : 'Save Options'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
