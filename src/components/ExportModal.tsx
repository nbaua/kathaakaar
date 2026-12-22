import { useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  CheckCircle2,
  FileCode2,
  FileDown,
  FileText,
  FileType2,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import type { StoryDetail } from '../types';

interface ExportModalProps {
  story: StoryDetail;
  onClose: () => void;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'kathaakaar-story'
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeSvgMarkup(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/javascript:/gi, '');
  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<\/?u>/gi, '')
    .replace(/`([^`]+)`/g, '$1');
}

/**
 * Normalizes smart punctuation so jsPDF's built-in Times font renders cleanly
 * without missing-glyph artifacts.
 */
function normalizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00B7/g, ' | ');
}

function hasNonLatin1(text: string): boolean {
  return /[^\x00-\xFF]/.test(text);
}

/**
 * Renders an inline SVG string into a crisp PNG data URL via Canvas so jsPDF can embed it.
 */
async function rasterizeSvgToPng(rawSvg: string): Promise<{ dataUrl: string; aspect: number } | null> {
  const clean = sanitizeSvgMarkup(rawSvg);
  if (!clean) return null;

  let width = 640;
  let height = 280;
  const vbMatch = clean.match(/viewBox\s*=\s*["']\s*[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vbMatch) {
    width = Math.max(100, Number(vbMatch[1]) || 640);
    height = Math.max(60, Number(vbMatch[2]) || 280);
  }
  const aspect = height / Math.max(1, width);
  const scale = 2;
  const canvasW = Math.min(1400, Math.round(width * scale));
  const canvasH = Math.max(80, Math.round(canvasW * aspect));

  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(0, 0, canvasW, canvasH);
        ctx.drawImage(img, 0, 0, canvasW, canvasH);
        resolve({ dataUrl: canvas.toDataURL('image/png'), aspect });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

/**
 * Renders non-Latin scripts (e.g., Hindi, Bengali, Tamil, Japanese, Arabic) cleanly
 * to a PNG strip via Canvas using the browser's font stack.
 */
function renderUnicodeParagraphToPng(
  text: string,
  widthMm: number,
  fontPx: number,
  italic = false
): { dataUrl: string; heightMm: number } | null {
  try {
    const pxPerMm = 7.2; // crisp ~180dpi
    const canvasW = Math.round(widthMm * pxPerMm);
    const padX = 0;
    const lineHeightPx = Math.round(fontPx * 1.65);

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) return null;
    const fontStr = `${italic ? 'italic ' : ''}${fontPx}px "Source Serif 4", Georgia, system-ui, sans-serif`;
    mCtx.font = fontStr;

    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (mCtx.measureText(candidate).width > canvasW - padX * 2 && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);

    const canvasH = Math.max(lineHeightPx, lines.length * lineHeightPx + 8);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.fillStyle = '#1E293B';
    ctx.font = fontStr;
    ctx.textBaseline = 'top';

    lines.forEach((line, idx) => {
      ctx.fillText(line, padX, idx * lineHeightPx + 2);
    });

    return { dataUrl: canvas.toDataURL('image/png'), heightMm: canvasH / pxPerMm };
  } catch {
    return null;
  }
}

type ExportBlock =
  | { type: 'svg'; raw: string }
  | { type: 'hr' }
  | { type: 'heading'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'paragraph'; text: string };

function parseExportBlocks(content: string): ExportBlock[] {
  const blocks: ExportBlock[] = [];
  const svgPattern = /```svg\s*([\s\S]*?)```/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushText = (chunk: string) => {
    for (const rawPara of chunk.split(/\n{2,}/)) {
      const trimmed = rawPara.trim();
      if (!trimmed) continue;
      if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
        blocks.push({ type: 'hr' });
      } else if (/^#{1,3}\s+/.test(trimmed)) {
        blocks.push({ type: 'heading', text: trimmed.replace(/^#{1,3}\s+/, '').trim() });
      } else if (trimmed.startsWith('>')) {
        blocks.push({
          type: 'blockquote',
          text: trimmed
            .split('\n')
            .map((l) => l.replace(/^>\s?/, ''))
            .join(' ')
            .trim(),
        });
      } else {
        blocks.push({ type: 'paragraph', text: trimmed });
      }
    }
  };

  while ((match = svgPattern.exec(content)) !== null) {
    if (match.index > lastIndex) pushText(content.slice(lastIndex, match.index));
    blocks.push({ type: 'svg', raw: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) pushText(content.slice(lastIndex));
  return blocks;
}

function formatChapterHtml(markdown: string): string {
  const svgBlocks: string[] = [];
  const withPlaceholders = markdown.replace(/```svg\s*([\s\S]*?)```/gi, (_m, rawSvg: string) => {
    const clean = sanitizeSvgMarkup(rawSvg);
    if (!clean) return '';
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
    const token = `__SVG_PLATE_${svgBlocks.length}__`;
    svgBlocks.push(
      `<figure style="margin:32px auto;padding:18px;max-width:580px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(15,23,42,0.06);text-align:center;"><img src="${uri}" alt="Illustration plate ${svgBlocks.length + 1}" style="max-width:100%;max-height:340px;display:block;margin:0 auto;border-radius:4px;" /><figcaption style="margin-top:10px;font-family:Georgia,serif;font-style:italic;font-size:12px;color:#64748b;">Plate ${svgBlocks.length + 1}</figcaption></figure>`
    );
    return `\n\n${token}\n\n`;
  });

  return withPlaceholders
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const tokenMatch = block.match(/^__SVG_PLATE_(\d+)__$/);
      if (tokenMatch) return svgBlocks[Number(tokenMatch[1])] ?? '';
      if (/^---+$/.test(block) || /^\*\*\*+$/.test(block)) {
        return '<p style="text-align:center;letter-spacing:0.35em;color:#94a3b8;margin:28px 0;">&#167;</p>';
      }
      if (/^#{1,3}\s+/.test(block)) {
        return `<h3 style="font-family:Georgia,serif;font-size:20px;margin:28px 0 12px 0;color:#0f172a;">${escapeHtml(block.replace(/^#{1,3}\s+/, ''))}</h3>`;
      }
      if (block.startsWith('>')) {
        return `<blockquote style="margin:22px 24px;padding:14px 20px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;font-style:italic;color:#334155;">${escapeHtml(block.replace(/^>\s?/gm, ''))}</blockquote>`;
      }
      let safe = escapeHtml(block);
      safe = safe
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
      return `<p style="margin:0 0 16px 0;">${safe.replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');
}

export function ExportModal({ story, onClose }: ExportModalProps) {
  const [busyPdf, setBusyPdf] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasExportableContent = story.chapters.some(
    (chapter) => chapter.content.trim().length > 0
  );

  const handleDownloadPdf = async () => {
    if (!hasExportableContent) {
      setError('Add chapter content before exporting.');
      return;
    }
    setBusyPdf(true);
    setError(null);
    setNotice(null);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageW = doc.internal.pageSize.getWidth(); // 210mm
      const pageH = doc.internal.pageSize.getHeight(); // 297mm
      const marginX = 22;
      const marginTop = 26;
      const marginBottom = 24;
      const contentW = pageW - marginX * 2;
      const maxY = pageH - marginBottom;

      // ---- Cover Page ----
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.5);
      doc.rect(14, 14, pageW - 28, pageH - 28);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(17, 17, pageW - 34, pageH - 34);

      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(15, 118, 110);
      doc.text('KATHAAKAAR EDITION', marginX + 6, 86);

      const safeTitle = normalizeWinAnsi(story.title);
      doc.setTextColor(15, 23, 42);
      if (hasNonLatin1(safeTitle)) {
        const titleImg = renderUnicodeParagraphToPng(story.title, contentW - 12, 46);
        if (titleImg) {
          doc.addImage(titleImg.dataUrl, 'PNG', marginX + 6, 94, contentW - 12, titleImg.heightMm);
        }
      } else {
        doc.setFont('times', 'bold');
        doc.setFontSize(30);
        const titleLines = doc.splitTextToSize(safeTitle, contentW - 12) as string[];
        doc.text(titleLines, marginX + 6, 102);
      }

      let coverY = 136;
      if (story.authorName) {
        doc.setFont('times', 'italic');
        doc.setFontSize(14);
        doc.setTextColor(51, 65, 85);
        doc.text(`by ${normalizeWinAnsi(story.authorName)}`, marginX + 6, coverY);
        coverY += 14;
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(marginX + 6, coverY, marginX + 54, coverY);
      coverY += 12;

      if (story.synopsis) {
        const cleanSynopsis = normalizeWinAnsi(story.synopsis);
        if (hasNonLatin1(cleanSynopsis)) {
          const synImg = renderUnicodeParagraphToPng(story.synopsis, contentW - 16, 24, true);
          if (synImg) {
            doc.addImage(synImg.dataUrl, 'PNG', marginX + 6, coverY, contentW - 16, synImg.heightMm);
            coverY += synImg.heightMm + 10;
          }
        } else {
          doc.setFont('times', 'italic');
          doc.setFontSize(11.5);
          doc.setTextColor(71, 85, 105);
          const synLines = doc.splitTextToSize(cleanSynopsis, contentW - 16) as string[];
          doc.text(synLines.slice(0, 12), marginX + 6, coverY);
          coverY += Math.min(synLines.length, 12) * 6 + 10;
        }
      }

      const metaLine = normalizeWinAnsi(
        [
          story.genre,
          story.targetAudience,
          story.writingStyle,
          story.language,
          `${story.chapters.length} chapters`,
          `${story.totalWords.toLocaleString()} words`,
        ]
          .filter(Boolean)
          .join('  |  ')
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(metaLine, marginX + 6, pageH - 34);

      // ---- Chapters ----
      let plateCounter = 0;
      const bodyLineH = 6.2;

      const addLineWithBreak = (y: number, neededHeight: number): number => {
        if (y + neededHeight > maxY) {
          doc.addPage();
          return marginTop;
        }
        return y;
      };

      for (const ch of story.chapters) {
        doc.addPage();
        let y = marginTop + 8;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(15, 118, 110);
        doc.text(`CHAPTER ${ch.chapterOrder}`, marginX, y);
        y += 9;

        const chTitleNorm = normalizeWinAnsi(ch.title);
        if (hasNonLatin1(chTitleNorm)) {
          const tImg = renderUnicodeParagraphToPng(ch.title, contentW, 34);
          if (tImg) {
            doc.addImage(tImg.dataUrl, 'PNG', marginX, y - 4, contentW, tImg.heightMm);
            y += tImg.heightMm + 4;
          }
        } else {
          doc.setFont('times', 'bold');
          doc.setFontSize(20);
          doc.setTextColor(15, 23, 42);
          const chTitleLines = doc.splitTextToSize(chTitleNorm, contentW) as string[];
          doc.text(chTitleLines, marginX, y);
          y += chTitleLines.length * 8.2 + 2;
        }

        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.line(marginX, y, marginX + 36, y);
        y += 11;

        const blocks = parseExportBlocks(ch.content);
        if (blocks.length === 0) {
          doc.setFont('times', 'italic');
          doc.setFontSize(11);
          doc.setTextColor(100, 116, 139);
          doc.text('(No prose yet in this chapter.)', marginX, y);
          continue;
        }

        for (const block of blocks) {
          if (block.type === 'svg') {
            const raster = await rasterizeSvgToPng(block.raw);
            if (!raster) continue;
            plateCounter += 1;
            const imgW = Math.min(contentW - 10, 148);
            const imgH = Math.min(82, imgW * raster.aspect);
            const frameW = imgW + 8;
            const frameH = imgH + 14;
            y = addLineWithBreak(y + 2, frameH + 6);
            const frameX = marginX + (contentW - frameW) / 2;

            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(0.3);
            doc.roundedRect(frameX, y, frameW, frameH, 1.5, 1.5, 'FD');
            doc.addImage(raster.dataUrl, 'PNG', frameX + 4, y + 4, imgW, imgH);

            doc.setFont('times', 'italic');
            doc.setFontSize(8.5);
            doc.setTextColor(100, 116, 139);
            doc.text(`Plate ${plateCounter}`, pageW / 2, y + imgH + 9.5, { align: 'center' });
            y += frameH + 8;
            continue;
          }

          if (block.type === 'hr') {
            y = addLineWithBreak(y + 2, 12);
            doc.setFont('times', 'normal');
            doc.setFontSize(11);
            doc.setTextColor(148, 163, 184);
            doc.text('*   *   *', pageW / 2, y + 4, { align: 'center' });
            y += 12;
            continue;
          }

          if (block.type === 'heading') {
            const hText = normalizeWinAnsi(stripInlineMarkdown(block.text));
            y = addLineWithBreak(y + 3, 12);
            if (hasNonLatin1(hText)) {
              const img = renderUnicodeParagraphToPng(stripInlineMarkdown(block.text), contentW, 24);
              if (img) {
                y = addLineWithBreak(y, img.heightMm + 4);
                doc.addImage(img.dataUrl, 'PNG', marginX, y, contentW, img.heightMm);
                y += img.heightMm + 4;
              }
            } else {
              doc.setFont('times', 'bold');
              doc.setFontSize(13.5);
              doc.setTextColor(15, 23, 42);
              const lines = doc.splitTextToSize(hText, contentW) as string[];
              doc.text(lines, marginX, y);
              y += lines.length * 6.5 + 4;
            }
            continue;
          }

          if (block.type === 'blockquote') {
            const qText = normalizeWinAnsi(stripInlineMarkdown(block.text));
            if (hasNonLatin1(qText)) {
              const img = renderUnicodeParagraphToPng(
                stripInlineMarkdown(block.text),
                contentW - 14,
                21,
                true
              );
              if (img) {
                y = addLineWithBreak(y + 2, img.heightMm + 8);
                doc.setFillColor(241, 245, 249);
                doc.rect(marginX + 4, y - 2, contentW - 8, img.heightMm + 5, 'F');
                doc.addImage(img.dataUrl, 'PNG', marginX + 7, y, contentW - 14, img.heightMm);
                y += img.heightMm + 9;
              }
            } else {
              doc.setFont('times', 'italic');
              doc.setFontSize(10.8);
              doc.setTextColor(51, 65, 85);
              const lines = doc.splitTextToSize(qText, contentW - 16) as string[];
              const boxH = lines.length * 5.8 + 6;
              y = addLineWithBreak(y + 1, boxH + 4);
              doc.setFillColor(241, 245, 249);
              doc.rect(marginX + 4, y - 3.5, contentW - 8, boxH, 'F');
              doc.text(lines, marginX + 8, y + 1);
              y += boxH + 4;
            }
            continue;
          }

          // Standard paragraph
          const cleanPara = stripInlineMarkdown(block.text).replace(/\n/g, ' ');
          const normPara = normalizeWinAnsi(cleanPara);

          if (hasNonLatin1(normPara)) {
            const img = renderUnicodeParagraphToPng(cleanPara, contentW, 21);
            if (img) {
              y = addLineWithBreak(y, img.heightMm + 4);
              doc.addImage(img.dataUrl, 'PNG', marginX, y, contentW, img.heightMm);
              y += img.heightMm + 4;
            }
            continue;
          }

          doc.setFont('times', 'normal');
          doc.setFontSize(11);
          doc.setTextColor(30, 41, 59);
          const lines = doc.splitTextToSize(normPara, contentW) as string[];
          for (const line of lines) {
            y = addLineWithBreak(y, bodyLineH);
            doc.text(line, marginX, y);
            y += bodyLineH;
          }
          y += 3.5;
        }
      }

      // ---- Running Headers & Page Numbers (skip cover page 1) ----
      const totalPages = doc.getNumberOfPages();
      const headerTitle = normalizeWinAnsi(story.title).slice(0, 65);
      for (let p = 2; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        if (!hasNonLatin1(headerTitle)) {
          doc.text(headerTitle, pageW / 2, 13, { align: 'center' });
        }
        doc.text(`${p - 1} / ${totalPages - 1}`, pageW / 2, pageH - 12, { align: 'center' });
      }

      doc.save(`${slugify(story.title)}.pdf`);
      setNotice('PDF downloaded successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate PDF. Please try another format.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!hasExportableContent) {
      setError('Add chapter content before exporting.');
      return;
    }
    setError(null);
    const lines = [
      `# ${story.title}`,
      '',
      story.authorName ? `*by ${story.authorName}*` : '',
      story.synopsis ? `\n> ${story.synopsis}` : '',
      '',
      `- **Genre:** ${story.genre || 'Literary Fiction'}`,
      `- **Audience:** ${story.targetAudience}`,
      `- **Style:** ${story.writingStyle}`,
      `- **Language:** ${story.language}`,
      `- **Access Tier:** ${story.accessTier}`,
      `- **Chapters:** ${story.chapters.length}`,
      `- **Words:** ${story.totalWords.toLocaleString()}`,
      '',
      '---',
      '',
      ...story.chapters.flatMap((ch) => [
        `## Chapter ${ch.chapterOrder}: ${ch.title}`,
        '',
        ch.content,
        '',
        '---',
        '',
      ]),
    ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

    triggerDownload(`${slugify(story.title)}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    setNotice('Markdown file downloaded.');
  };

  const handleExportHtml = () => {
    if (!hasExportableContent) {
      setError('Add chapter content before exporting.');
      return;
    }
    setError(null);
    const chaptersHtml = story.chapters
      .map(
        (ch) => `
      <section class="chapter">
        <p class="chapter-kicker">Chapter ${ch.chapterOrder}</p>
        <h2>${escapeHtml(ch.title)}</h2>
        ${formatChapterHtml(ch.content)}
      </section>`
      )
      .join('\n');

    const doc = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(story.title)}</title>
  <style>
    body { max-width: 720px; margin: 48px auto; padding: 0 24px; font-family: Georgia, 'Times New Roman', serif; font-size: 17px; line-height: 1.82; color: #1e293b; background: #ffffff; }
    header { padding-bottom: 32px; border-bottom: 1px solid #e2e8f0; }
    .kicker { font-family: system-ui, sans-serif; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #0f766e; margin: 0 0 12px 0; }
    h1 { font-size: 40px; line-height: 1.15; margin: 0 0 10px 0; color: #0f172a; }
    .author { font-style: italic; color: #334155; margin: 0 0 16px 0; }
    .synopsis { font-style: italic; color: #475569; margin: 0 0 14px 0; }
    .meta { font-family: system-ui, sans-serif; font-size: 13px; color: #64748b; margin: 0; }
    .chapter { margin-top: 52px; page-break-before: always; }
    .chapter-kicker { font-family: system-ui, sans-serif; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #0f766e; margin: 0 0 8px 0; }
    h2 { font-size: 28px; margin: 0 0 24px 0; color: #0f172a; }
    @media print { body { margin: 0; } .chapter:first-of-type { page-break-before: auto; } }
  </style>
</head>
<body>
  <header>
    <p class="kicker">KathaaKaar Edition</p>
    <h1>${escapeHtml(story.title)}</h1>
    ${story.authorName ? `<p class="author">by ${escapeHtml(story.authorName)}</p>` : ''}
    ${story.synopsis ? `<p class="synopsis">${escapeHtml(story.synopsis)}</p>` : ''}
    <p class="meta">${escapeHtml([story.genre, story.targetAudience, story.writingStyle, story.language, `${story.chapters.length} chapters`, `${story.totalWords.toLocaleString()} words`].filter(Boolean).join(' · '))}</p>
  </header>
  ${chaptersHtml}
</body>
</html>`;
    triggerDownload(`${slugify(story.title)}.html`, doc, 'text/html;charset=utf-8');
    setNotice('Standalone HTML book downloaded.');
  };

  const handleExportTxt = () => {
    if (!hasExportableContent) {
      setError('Add chapter content before exporting.');
      return;
    }
    setError(null);
    const lines = [
      story.title.toUpperCase(),
      story.authorName ? `by ${story.authorName}` : '',
      '',
      story.synopsis ? story.synopsis : '',
      '',
      `${story.genre || 'Fiction'} | ${story.targetAudience} | ${story.writingStyle} | ${story.language} | ${story.totalWords.toLocaleString()} words`,
      '='.repeat(64),
      '',
      ...story.chapters.flatMap((ch) => {
        const cleaned = ch.content
          .replace(/```svg[\s\S]*?```/gi, '\n[Illustration plate]\n')
          .replace(/^#{1,3}\s+/gm, '')
          .replace(/^>\s?/gm, '  ')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/\*([^*]+)\*/g, '$1')
          .replace(/<\/?u>/gi, '')
          .trim();
        return [
          `CHAPTER ${ch.chapterOrder}: ${ch.title}`,
          '-'.repeat(48),
          '',
          cleaned || '(No content yet)',
          '',
          '',
        ];
      }),
    ];
    triggerDownload(`${slugify(story.title)}.txt`, lines.join('\n'), 'text/plain;charset=utf-8');
    setNotice('Plain text file downloaded.');
  };

  const handleBrowserPrint = () => {
    if (!hasExportableContent) {
      setError('Add chapter content before exporting.');
      return;
    }
    onClose();
    window.setTimeout(() => {
      try {
        window.print();
      } catch {
        // print dialog may be blocked in sandboxed iframes
      }
    }, 150);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="export-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              Export Story
            </h2>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {story.chapters.length} chapters · {story.totalWords.toLocaleString()} words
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

        <div className="space-y-3 p-6">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
              {error}
            </div>
          )}

          {notice && (
            <div className="flex items-center gap-2 rounded-md border border-teal-700/25 bg-teal-50/70 px-3 py-2 text-xs font-medium text-teal-900 dark:border-teal-500/30 dark:bg-teal-950/40 dark:text-teal-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
              {notice}
            </div>
          )}

          <button
            type="button"
            disabled={busyPdf || !hasExportableContent}
            onClick={() => void handleDownloadPdf()}
            className="flex w-full items-start gap-3 rounded-lg border border-teal-700/40 bg-teal-50/50 p-4 text-left transition-colors hover:bg-teal-50 disabled:opacity-60 dark:border-teal-500/40 dark:bg-teal-950/30 dark:hover:bg-teal-950/50"
          >
            {busyPdf ? (
              <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-teal-800 dark:text-teal-400" />
            ) : (
              <FileDown className="mt-0.5 h-5 w-5 shrink-0 text-teal-800 dark:text-teal-400" />
            )}
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {busyPdf ? 'Building PDF book…' : 'Download PDF (.pdf)'}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Typeset A4 book with framed cover page, chapter breaks, page numbers, and SVG plates.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={!hasExportableContent}
            onClick={handleExportHtml}
            className="flex w-full items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <FileCode2 className="mt-0.5 h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Download Standalone Book (.html)
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Self-contained serif web edition with archival SVG plates readable offline.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={!hasExportableContent}
            onClick={handleExportMarkdown}
            className="flex w-full items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <FileText className="mt-0.5 h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Download Markdown (.md)
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Manuscript text with chapter headings, metadata, and inline SVG blocks preserved.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={!hasExportableContent}
            onClick={handleExportTxt}
            className="flex w-full items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <FileType2 className="mt-0.5 h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Download Plain Text (.txt)
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Clean unformatted prose ready to paste into Word, Google Docs, or email.
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-6 py-3 dark:border-slate-800 dark:bg-[#0D1218]">
          <button
            type="button"
            disabled={!hasExportableContent}
            onClick={handleBrowserPrint}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <Printer className="h-3.5 w-3.5" />
            Open browser print dialog
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
