import { publishDueScheduledChapters } from './db.ts';
import { recordAudit } from './logger.ts';

let schedulerTimer: NodeJS.Timeout | null = null;
let running = false;

export function runScheduledPublishTick(): number {
  if (running) return 0;
  running = true;
  try {
    const published = publishDueScheduledChapters();
    for (const item of published) {
      recordAudit(
        null,
        {
          actor: null,
          category: 'story',
          action: 'chapter.scheduled_published',
          targetType: 'chapter',
          targetId: item.chapterId,
          summary: `Auto-published scheduled chapter "${item.chapterTitle}" in "${item.storyTitle}"`,
          metadata: { storyId: item.storyId, chapterId: item.chapterId },
        }
      );
    }
    return published.length;
  } catch (err) {
    console.error('[scheduler] failed to publish due chapters:', err);
    return 0;
  } finally {
    running = false;
  }
}

export function startScheduledPublishLoop(intervalMs = 60_000): void {
  if (schedulerTimer) return;
  runScheduledPublishTick();
  schedulerTimer = setInterval(() => {
    runScheduledPublishTick();
  }, intervalMs);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}
