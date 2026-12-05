import { getTotalDuration } from '../data/presets';
import type { ExportedClip, ExportQuality, StudioProject } from '../types';
import { TeaserAudioEngine } from './audioEngine';
import { renderFrame } from './canvasRenderer';

export function getExportDimensions(aspectRatio: '16:9' | '9:16', quality: ExportQuality): { width: number; height: number } {
  if (aspectRatio === '9:16') {
    return quality === '1080p' ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return quality === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function pickSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

export async function exportTeaserVideo(params: {
  project: StudioProject;
  quality: ExportQuality;
  logoImage?: HTMLImageElement | null;
  screenshotImage?: HTMLImageElement | null;
  onProgress: (percent: number, elapsedSec: number, totalSec: number) => void;
  signal?: AbortSignal;
}): Promise<ExportedClip> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording (MediaRecorder) is not supported in this browser.');
  }

  const { project, quality, logoImage, screenshotImage, onProgress, signal } = params;
  const { width, height } = getExportDimensions(project.aspectRatio, quality);
  const totalDuration = Math.max(1, getTotalDuration(project.scenes));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize offscreen 2D canvas for video rendering.');
  }

  // Ensure web fonts are loaded before first frame
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const fps = 30;
  const canvasStream = canvas.captureStream(fps);
  const audioEngine = new TeaserAudioEngine();
  const audioStream = audioEngine.start(project.soundtrack, {
    forRecording: true,
    mutedMonitor: true,
  });

  const combinedStream = new MediaStream();
  canvasStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
  if (audioStream) {
    audioStream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
  }

  const mimeType = pickSupportedMimeType();
  const videoBitsPerSecond = quality === '1080p' ? 8_000_000 : 4_500_000;
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  return new Promise<ExportedClip>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      audioEngine.dispose();
      combinedStream.getTracks().forEach((t) => t.stop());
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(new Error('Export cancelled.'));
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('MediaRecorder encountered an error during encoding.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', handleAbort);
      cleanup();

      const blob = new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const safeSlug = (project.productName || 'teaser')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'teaser';
      const ratioSlug = project.aspectRatio === '9:16' ? '9x16-reel' : '16x9-hero';
      const fileName = `${safeSlug}-${ratioSlug}-${quality}.${ext}`;

      resolve({
        id: `clip_${Date.now()}`,
        title: `${project.productName || 'Product Teaser'} (${project.aspectRatio})`,
        aspectRatio: project.aspectRatio,
        resolution: `${width}×${height}`,
        duration: totalDuration,
        sizeBytes: blob.size,
        mimeType: blob.type,
        fileName,
        url,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        themeId: project.themeId,
        sceneCount: project.scenes.length,
      });
    };

    // Draw initial frame before starting recorder
    renderFrame(ctx, width, height, project, 0, {
      showSafeZones: false,
      logoImage,
      screenshotImage,
    });

    const startPerf = performance.now();
    recorder.start(250);

    const tick = (now: number) => {
      if (settled) return;
      const elapsedSec = (now - startPerf) / 1000;
      const clamped = Math.min(elapsedSec, totalDuration);

      renderFrame(ctx, width, height, project, clamped, {
        showSafeZones: false,
        logoImage,
        screenshotImage,
      });

      const pct = Math.min(99, Math.round((clamped / totalDuration) * 100));
      onProgress(pct, clamped, totalDuration);

      if (elapsedSec >= totalDuration) {
        onProgress(100, totalDuration, totalDuration);
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 120);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
