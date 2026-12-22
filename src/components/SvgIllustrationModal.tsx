import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { api } from '../api';
import type { Story } from '../types';

interface SvgIllustrationModalProps {
  story: Story;
  aiModel: string;
  onInsertSvg: (svg: string) => void;
  onClose: () => void;
}

type PlateStyle = 'engraving' | 'halftone' | 'silhouette';
type PlatePaletteId = 'teal' | 'sepia' | 'indigo';

const PLATE_PALETTES: Record<
  PlatePaletteId,
  { label: string; bg: string; border: string; inks: string[]; accent: string }
> = {
  teal: {
    label: 'Teal Press',
    bg: '#F4F7F6',
    border: '#0F766E',
    inks: ['#0B1720', '#0F3D3E', '#0F766E', '#527074', '#B9CBCB'],
    accent: '#0F766E',
  },
  sepia: {
    label: 'Sepia Woodcut',
    bg: '#F7F3EA',
    border: '#7C5332',
    inks: ['#241710', '#4A2F1D', '#7C5332', '#A6896E', '#D9CBB8'],
    accent: '#7C5332',
  },
  indigo: {
    label: 'Midnight Ink',
    bg: '#F2F4F8',
    border: '#334155',
    inks: ['#0F172A', '#1E293B', '#334155', '#64748B', '#CBD5E1'],
    accent: '#334155',
  },
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function attachTitleCaption(svg: string, caption: string): string {
  const cleanCaption = caption.trim();
  const withoutOldTitle = svg.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '');
  if (!cleanCaption) return withoutOldTitle;
  return withoutOldTitle.replace(
    /(<svg[^>]*>)/i,
    `$1<title>${escapeXml(cleanCaption)}</title>`
  );
}

/**
 * Converts an uploaded raster image into an archival bookplate SVG using one of
 * three literary print techniques: Engraving (woodcut line hatch), Halftone (dot
 * screen), or Silhouette (layered ink wash).
 */
async function convertDataUrlToSvg(
  dataUrl: string,
  style: PlateStyle,
  paletteId: PlatePaletteId,
  caption: string
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    el.src = dataUrl;
  });

  const pal = PLATE_PALETTES[paletteId];
  const aspect = Math.max(0.38, Math.min(1.15, img.naturalHeight / Math.max(1, img.naturalWidth)));
  const viewW = 640;
  const viewH = Math.round(viewW * aspect);
  const pad = 20;
  const innerW = viewW - pad * 2;
  const innerH = viewH - pad * 2;

  const sampleW = style === 'engraving' ? 112 : style === 'halftone' ? 68 : 128;
  const sampleH = Math.max(28, Math.round(sampleW * (innerH / innerW)));

  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  const lums: number[] = [];
  for (let i = 0; i < sampleW * sampleH; i++) {
    const idx = i * 4;
    const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
    lums.push(lum);
  }

  // Slight contrast enhancement for crisp archival print look
  const contrastLum = (l: number) => Math.max(0, Math.min(1, (l - 0.5) * 1.24 + 0.5));

  const shapes: string[] = [];

  if (style === 'engraving') {
    const lineStepY = innerH / sampleH;
    const stepX = innerW / sampleW;
    for (let y = 0; y < sampleH; y++) {
      const cy = pad + (y + 0.5) * lineStepY;
      // Variable-thickness horizontal woodcut hatching runs
      let x = 0;
      while (x < sampleW) {
        const darkness = 1 - contrastLum(lums[y * sampleW + x]);
        if (darkness < 0.14) {
          x++;
          continue;
        }
        const level = darkness > 0.78 ? 0 : darkness > 0.56 ? 1 : darkness > 0.36 ? 2 : 3;
        const startX = x;
        while (x < sampleW) {
          const d = 1 - contrastLum(lums[y * sampleW + x]);
          const lv = d < 0.14 ? -1 : d > 0.78 ? 0 : d > 0.56 ? 1 : d > 0.36 ? 2 : 3;
          if (lv !== level) break;
          x++;
        }
        const strokeW = [lineStepY * 0.96, lineStepY * 0.72, lineStepY * 0.48, lineStepY * 0.28][level];
        const x1 = (pad + startX * stepX).toFixed(1);
        const x2 = (pad + x * stepX).toFixed(1);
        const color = pal.inks[level];
        shapes.push(
          `<line x1="${x1}" y1="${cy.toFixed(1)}" x2="${x2}" y2="${cy.toFixed(1)}" stroke="${color}" stroke-width="${strokeW.toFixed(2)}" stroke-linecap="round"/>`
        );
      }
    }
  } else if (style === 'halftone') {
    const cellW = innerW / sampleW;
    const cellH = innerH / sampleH;
    const maxR = Math.min(cellW, cellH) * 0.52;
    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const darkness = 1 - contrastLum(lums[y * sampleW + x]);
        if (darkness < 0.12) continue;
        const r = Math.max(0.55, darkness * maxR);
        const stagger = y % 2 === 1 ? cellW * 0.25 : 0;
        const cx = pad + (x + 0.5) * cellW + stagger;
        const cy = pad + (y + 0.5) * cellH;
        if (cx - r > pad + innerW) continue;
        const color =
          darkness > 0.75 ? pal.inks[0] : darkness > 0.52 ? pal.inks[1] : darkness > 0.3 ? pal.inks[2] : pal.inks[3];
        shapes.push(
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(2)}" fill="${color}"/>`
        );
      }
    }
  } else {
    // Layered duo-tone ink silhouette mosaic (clean run-length rects)
    const cellW = innerW / sampleW;
    const cellH = innerH / sampleH;
    for (let y = 0; y < sampleH; y++) {
      let runStart = 0;
      let runColor = '';
      for (let x = 0; x <= sampleW; x++) {
        let color = '';
        if (x < sampleW) {
          const lum = contrastLum(lums[y * sampleW + x]);
          const bucket = Math.min(pal.inks.length, Math.floor(lum * (pal.inks.length + 1)));
          color = bucket >= pal.inks.length ? '' : pal.inks[bucket];
        }
        if (color !== runColor) {
          if (runColor) {
            shapes.push(
              `<rect x="${(pad + runStart * cellW).toFixed(1)}" y="${(pad + y * cellH).toFixed(1)}" width="${((x - runStart) * cellW + 0.4).toFixed(1)}" height="${(cellH + 0.4).toFixed(1)}" fill="${runColor}"/>`
            );
          }
          runColor = color;
          runStart = x;
        }
      }
    }
  }

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}" width="100%">
  <rect width="${viewW}" height="${viewH}" fill="${pal.bg}"/>
  <rect x="10" y="10" width="${viewW - 20}" height="${viewH - 20}" fill="none" stroke="${pal.border}" stroke-opacity="0.45" stroke-width="1"/>
  <rect x="15" y="15" width="${viewW - 30}" height="${viewH - 30}" fill="none" stroke="${pal.border}" stroke-opacity="0.25" stroke-width="0.75"/>
  <g>${shapes.join('')}</g>
</svg>`;

  return attachTitleCaption(rawSvg, caption);
}

export function SvgIllustrationModal({
  story,
  aiModel,
  onInsertSvg,
  onClose,
}: SvgIllustrationModalProps) {
  const [tab, setTab] = useState<'upload' | 'generate'>('generate');
  const [scenePrompt, setScenePrompt] = useState('');
  const [caption, setCaption] = useState('');
  const [plateStyle, setPlateStyle] = useState<PlateStyle>('engraving');
  const [paletteId, setPaletteId] = useState<PlatePaletteId>('teal');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [svgBase, setSvgBase] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renderTokenRef = useRef(0);

  const svgPreview = svgBase ? attachTitleCaption(svgBase, caption) : null;

  // Re-render uploaded image instantly whenever style or palette changes
  useEffect(() => {
    if (tab !== 'upload' || !uploadedDataUrl) return;
    const token = ++renderTokenRef.current;
    setBusy(true);
    convertDataUrlToSvg(uploadedDataUrl, plateStyle, paletteId, '')
      .then((svg) => {
        if (token === renderTokenRef.current) setSvgBase(svg);
      })
      .catch((err) => {
        if (token === renderTokenRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to render plate.');
        }
      })
      .finally(() => {
        if (token === renderTokenRef.current) setBusy(false);
      });
  }, [tab, uploadedDataUrl, plateStyle, paletteId]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setUploadedDataUrl(dataUrl);
      if (!caption.trim()) {
        const cleanedName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        if (cleanedName) setCaption(cleanedName);
      }
    };
    reader.onerror = () => setError('Could not read the selected image file.');
    reader.readAsDataURL(file);
  };

  const handleGeneratePlate = async () => {
    if (scenePrompt.trim().length < 3) {
      setError('Describe the scene you want to illustrate.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { svg } = await api.generateSvgPlate({
        storyId: story.id,
        scenePrompt: scenePrompt.trim(),
        model: aiModel,
      });
      setSvgBase(svg);
      if (!caption.trim()) {
        setCaption(scenePrompt.trim().slice(0, 72));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate SVG plate.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="svg-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="svg-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              Embed Archival SVG Plate
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Generate woodcut bookplate art with AI or convert any photo into engraving, halftone, or silhouette ink art.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shrink-0 border-b border-slate-200 px-6 py-2.5 dark:border-slate-800">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                setTab('generate');
                setError(null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                tab === 'generate'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Generate AI Woodcut Plate
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('upload');
                setError(null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                tab === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Convert Image to SVG Plate
            </button>
          </div>
        </div>

        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
              {error}
            </div>
          )}

          {tab === 'upload' ? (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-6 text-center transition-colors hover:border-teal-700/60 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-teal-400/60">
                <Upload className="h-5 w-5 text-slate-400" />
                <span className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                  {uploadedDataUrl ? 'Choose a different image' : 'Choose an image file'}
                </span>
                <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  PNG, JPEG, or WebP — rendered locally in your browser
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleFileChange(e)}
                  className="sr-only"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Plate style
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                    {(
                      [
                        ['engraving', 'Engraving'],
                        ['halftone', 'Halftone'],
                        ['silhouette', 'Ink wash'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPlateStyle(id)}
                        className={`rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          plateStyle === id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Ink palette
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                    {(Object.keys(PLATE_PALETTES) as PlatePaletteId[]).map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setPaletteId(pid)}
                        className={`inline-flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          paletteId === pid
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: PLATE_PALETTES[pid].accent }}
                        />
                        {PLATE_PALETTES[pid].label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={3}
                value={scenePrompt}
                onChange={(e) => setScenePrompt(e.target.value)}
                placeholder="e.g., A lone brass lantern resting on wet stone railway arches in diagonal monsoon rain…"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGeneratePlate()}
                className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {busy ? 'Etching SVG plate…' : 'Generate SVG Plate'}
              </button>
            </div>
          )}

          {/* Optional Plate Caption */}
          <div className="space-y-1.5">
            <label
              htmlFor="plate-caption-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Plate caption <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="plate-caption-input"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="e.g., The rain-soaked viaduct at dusk"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {busy && tab === 'upload' && (
            <p className="flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Rendering archival plate…
            </p>
          )}

          {svgPreview && (
            <figure className="kk-svg-plate p-4">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 border-t border-l border-teal-800/35 dark:border-teal-400/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 border-t border-r border-teal-800/35 dark:border-teal-400/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-teal-800/35 dark:border-teal-400/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-teal-800/35 dark:border-teal-400/35"
              />
              <div className="kk-svg-plate-mat overflow-hidden p-2.5">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgPreview)}`}
                  alt={caption || 'Generated SVG illustration preview'}
                  className="mx-auto max-h-60 w-full object-contain"
                />
              </div>
              <figcaption className="mt-2.5 text-center font-prose text-xs text-slate-600 dark:text-slate-400">
                <span className="font-sans text-[10px] font-semibold tracking-[0.14em] uppercase text-teal-800 dark:text-teal-400">
                  Preview Plate
                </span>
                {caption.trim() && (
                  <>
                    <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="italic">{caption.trim()}</span>
                  </>
                )}
              </figcaption>
            </figure>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!svgPreview}
            onClick={() => {
              if (!svgPreview) return;
              onInsertSvg(svgPreview);
              onClose();
            }}
            className="rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Insert into Chapter
          </button>
        </div>
      </div>
    </div>
  );
}
