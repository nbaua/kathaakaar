import React, { useEffect, useState } from 'react';
import { Download, Maximize2, X } from 'lucide-react';

interface RichTextViewProps {
  content: string;
  className?: string;
  bareTypography?: boolean;
  dropCaps?: boolean;
}

function sanitizeSvgString(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/javascript:/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function extractSvgCaption(svg: string): string | null {
  const titleMatch = svg.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch) return null;
  const cleaned = titleMatch[1].replace(/<[^>]+>/g, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

function toRoman(num: number): string {
  const pairs: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let remaining = Math.max(1, num);
  let out = '';
  for (const [val, sym] of pairs) {
    while (remaining >= val) {
      out += sym;
      remaining -= val;
    }
  }
  return out;
}

/**
 * Safely renders inline **bold**, *italic*, and <u>underline</u> spans
 * as pure React nodes without using raw innerHTML sinks.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|<u>[\s\S]*?<\/u>)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-50">
          {renderInline(part.slice(2, -2), `${key}b`)}
        </strong>
      );
    }
    if (part.startsWith('<u>') && part.endsWith('</u>') && part.length > 7) {
      return (
        <u
          key={key}
          className="underline decoration-teal-700/60 underline-offset-4 dark:decoration-teal-400/70"
        >
          {renderInline(part.slice(3, -4), `${key}u`)}
        </u>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic">
          {renderInline(part.slice(1, -1), `${key}i`)}
        </em>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

type Block =
  | { type: 'svg'; raw: string }
  | { type: 'hr' }
  | { type: 'heading'; level: number; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'paragraph'; text: string };

function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  const svgPattern = /```svg\s*([\s\S]*?)```/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushTextBlocks = (chunk: string) => {
    const rawParas = chunk.split(/\n{2,}/);
    for (const para of rawParas) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
        blocks.push({ type: 'hr' });
      } else if (/^#{1,3}\s+/.test(trimmed)) {
        const headingMatch = trimmed.match(/^(#{1,3})\s+([\s\S]+)$/);
        if (headingMatch) {
          blocks.push({
            type: 'heading',
            level: headingMatch[1].length,
            text: headingMatch[2].trim(),
          });
        }
      } else if (trimmed.startsWith('>')) {
        const quoteText = trimmed
          .split('\n')
          .map((line) => line.replace(/^>\s?/, ''))
          .join(' ')
          .trim();
        blocks.push({ type: 'blockquote', text: quoteText });
      } else {
        blocks.push({ type: 'paragraph', text: trimmed });
      }
    }
  };

  while ((match = svgPattern.exec(content)) !== null) {
    if (match.index > lastIndex) {
      pushTextBlocks(content.slice(lastIndex, match.index));
    }
    blocks.push({ type: 'svg', raw: match[1] });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    pushTextBlocks(content.slice(lastIndex));
  }

  return blocks;
}

interface LightboxPlate {
  svg: string;
  dataUri: string;
  label: string;
  caption: string | null;
}

export function RichTextView({
  content,
  className = '',
  bareTypography = false,
  dropCaps = false,
}: RichTextViewProps) {
  const blocks = React.useMemo(() => parseBlocks(content), [content]);
  const [lightbox, setLightbox] = useState<LightboxPlate | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const handleDownloadSvg = (plate: LightboxPlate) => {
    const blob = new Blob([plate.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plate.label.toLowerCase().replace(/\s+/g, '-')}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (blocks.length === 0) {
    return (
      <p className="font-prose text-base italic text-slate-500 dark:text-slate-400">
        This chapter has no prose yet. Switch to Editor mode to draft or generate prose.
      </p>
    );
  }

  const wrapperClass = bareTypography
    ? `space-y-6 ${className}`
    : `space-y-6 font-prose text-[1.0625rem] leading-[1.82] text-slate-800 dark:text-slate-200 ${className}`;

  let plateCounter = 0;
  let dropCapUsed = false;

  return (
    <>
      <div className={wrapperClass}>
        {blocks.map((block, index) => {
          if (block.type === 'svg') {
            const cleanSvg = sanitizeSvgString(block.raw);
            if (!cleanSvg) return null;
            plateCounter += 1;
            const label = `Plate ${toRoman(plateCounter)}`;
            const caption = extractSvgCaption(cleanSvg);
            const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;

            return (
              <figure key={`svg-${index}`} className="kk-svg-plate group my-9 p-4 sm:p-5">
                {/* Subtle archival corner registration marks */}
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

                <button
                  type="button"
                  onClick={() => setLightbox({ svg: cleanSvg, dataUri, label, caption })}
                  aria-label={`Inspect ${label}${caption ? `: ${caption}` : ''}`}
                  className="kk-svg-plate-mat block w-full cursor-zoom-in overflow-hidden p-2.5 sm:p-3.5 focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  <img
                    src={dataUri}
                    alt={caption || `${label} illustration`}
                    className="mx-auto max-h-88 w-full object-contain transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                  <span className="no-print pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded bg-slate-900/75 px-2 py-1 font-sans text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <Maximize2 className="h-3 w-3" />
                    Inspect
                  </span>
                </button>

                <figcaption className="mt-3 flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5 text-center font-prose text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-sans text-[10px] font-semibold tracking-[0.14em] uppercase text-teal-800 dark:text-teal-400">
                    {label}
                  </span>
                  {caption && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="italic">{caption}</span>
                    </>
                  )}
                </figcaption>
              </figure>
            );
          }

          if (block.type === 'hr') {
            return (
              <div
                key={`hr-${index}`}
                className="my-8 flex items-center justify-center gap-4 text-slate-400 dark:text-slate-600"
                aria-hidden="true"
              >
                <span className="h-px w-16 bg-slate-300 dark:bg-slate-700" />
                <span className="font-display text-sm tracking-widest">§</span>
                <span className="h-px w-16 bg-slate-300 dark:bg-slate-700" />
              </div>
            );
          }

          if (block.type === 'heading') {
            return (
              <h3
                key={`h-${index}`}
                className="pt-4 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                {renderInline(block.text, `h-${index}`)}
              </h3>
            );
          }

          if (block.type === 'blockquote') {
            return (
              <blockquote
                key={`bq-${index}`}
                className="mx-auto my-6 max-w-[54ch] rounded-md border border-slate-200/80 bg-slate-100/70 px-6 py-4 font-prose text-[1.02rem] italic leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300"
              >
                {renderInline(block.text, `bq-${index}`)}
              </blockquote>
            );
          }

          const isDropCap = dropCaps && !dropCapUsed && block.text.length >= 40;
          if (isDropCap) {
            dropCapUsed = true;
          }

          return (
            <p
              key={`p-${index}`}
              className={`whitespace-pre-line ${
                isDropCap
                  ? 'first-letter:float-left first-letter:mr-2.5 first-letter:mt-1 first-letter:font-display first-letter:text-[3.35em] first-letter:font-semibold first-letter:leading-[0.82] first-letter:text-teal-800 dark:first-letter:text-teal-400'
                  : ''
              }`}
            >
              {renderInline(block.text, `p-${index}`)}
            </p>
          );
        })}
      </div>

      {/* Archival Plate Lightbox */}
      {lightbox && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.label}
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-[#10151C] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
              <div className="min-w-0">
                <span className="font-sans text-[11px] font-semibold tracking-[0.14em] uppercase text-teal-400">
                  {lightbox.label}
                </span>
                {lightbox.caption && (
                  <p className="truncate font-prose text-sm italic text-slate-200">
                    {lightbox.caption}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadSvg(lightbox)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save SVG
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Close plate preview"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex max-h-[76vh] items-center justify-center overflow-auto bg-[#0B0F14] p-6">
              <div className="w-full rounded-lg border border-slate-700/60 bg-[#F1F5F9] p-4 shadow-xl">
                <img
                  src={lightbox.dataUri}
                  alt={lightbox.caption || `${lightbox.label} full view`}
                  className="mx-auto max-h-[64vh] w-full object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
