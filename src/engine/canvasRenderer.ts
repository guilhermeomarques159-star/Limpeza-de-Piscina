import { VISUAL_THEMES, type VisualTheme } from '../data/themes';
import { getSceneBounds } from '../data/presets';
import type { Scene, StudioProject } from '../types';

export interface RenderOptions {
  showSafeZones?: boolean;
  logoImage?: HTMLImageElement | null;
  screenshotImage?: HTMLImageElement | null;
}

const DISPLAY_FONT = '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif';
const BODY_FONT = '"DM Sans", ui-sans-serif, system-ui, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuint(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 5);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = rest;
        break;
      }
    }
  }
  lines.push(current);

  // Trim trailing line if still slightly wider
  if (lines.length > 0) {
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = last.slice(0, -2).trimEnd() + '…';
    }
    lines[lastIdx] = last;
  }

  return lines;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: VisualTheme,
  globalTime: number
) {
  // Base diagonal gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, theme.bgStart);
  grad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient glow pools
  const driftX = Math.sin(globalTime * 0.45) * w * 0.08;
  const driftY = Math.cos(globalTime * 0.35) * h * 0.06;

  const orb1 = ctx.createRadialGradient(
    w * 0.22 + driftX,
    h * 0.2 + driftY,
    0,
    w * 0.22 + driftX,
    h * 0.2 + driftY,
    Math.max(w, h) * 0.55
  );
  orb1.addColorStop(0, theme.accentSoft);
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, w, h);

  const orb2 = ctx.createRadialGradient(
    w * 0.82 - driftX * 0.8,
    h * 0.78 - driftY * 0.8,
    0,
    w * 0.82 - driftX * 0.8,
    h * 0.78 - driftY * 0.8,
    Math.max(w, h) * 0.5
  );
  orb2.addColorStop(0, theme.id === 'swiss' ? 'rgba(10,115,150,0.08)' : 'rgba(56,189,248,0.09)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (theme.pattern === 'caustics') {
    // Flowing water ripple arcs
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = Math.max(1, w * 0.0012);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      const baseY = h * (0.14 + i * 0.16);
      for (let x = 0; x <= w; x += w / 28) {
        const y =
          baseY +
          Math.sin(x * 0.006 + globalTime * 0.9 + i * 1.1) * (h * 0.022) +
          Math.cos(x * 0.011 - globalTime * 0.5 + i) * (h * 0.01);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.globalAlpha = 0.28 - i * 0.025;
      ctx.stroke();
    }
  } else if (theme.pattern === 'grid') {
    const step = Math.round(Math.min(w, h) / 10);
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.35;
    const offset = (globalTime * 14) % step;
    for (let x = -step + offset; x < w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = -step + offset * 0.5; y < h + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (theme.pattern === 'beams') {
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 3; i++) {
      const bx = w * (0.15 + i * 0.35) + Math.sin(globalTime * 0.4 + i) * w * 0.04;
      const beamGrad = ctx.createLinearGradient(bx, 0, bx + w * 0.18, h);
      beamGrad.addColorStop(0, theme.accent);
      beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + w * 0.09, 0);
      ctx.lineTo(bx + w * 0.28, h);
      ctx.lineTo(bx + w * 0.12, h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (theme.pattern === 'rings') {
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = Math.max(1, w * 0.0012);
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (let i = 1; i <= 5; i++) {
      const r = (Math.min(w, h) * 0.18 * i) + Math.sin(globalTime * 0.7 + i) * 14;
      ctx.globalAlpha = 0.24 - i * 0.03;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (theme.pattern === 'editorial') {
    // Clean architectural hairline framing rules
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.7;
    const pad = Math.min(w, h) * 0.05;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  }
  ctx.restore();
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  project: StudioProject,
  theme: VisualTheme,
  logoImage?: HTMLImageElement | null
) {
  const isVertical = h > w;
  const padX = w * (isVertical ? 0.07 : 0.055);
  const padY = h * (isVertical ? 0.055 : 0.075);
  const iconSize = Math.round(Math.min(w, h) * (isVertical ? 0.052 : 0.048));

  ctx.save();
  if (logoImage && logoImage.complete && logoImage.naturalWidth > 0) {
    drawRoundedRect(ctx, padX, padY, iconSize, iconSize, iconSize * 0.26);
    ctx.clip();
    ctx.drawImage(logoImage, padX, padY, iconSize, iconSize);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padX, padY, iconSize, iconSize, iconSize * 0.26);
    ctx.stroke();
  } else {
    ctx.fillStyle = theme.accentSoft;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padX, padY, iconSize, iconSize, iconSize * 0.26);
    ctx.fill();
    ctx.stroke();

    // Minimal geometric mark
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(padX + iconSize * 0.5, padY + iconSize * 0.5, iconSize * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = theme.ink;
  ctx.globalAlpha = 0.88;
  ctx.font = `700 ${Math.round(iconSize * 0.56)}px ${DISPLAY_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(project.productName || 'Product', padX + iconSize + iconSize * 0.34, padY + iconSize * 0.52);
  ctx.restore();
}

function drawCaptionBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  theme: VisualTheme,
  alpha: number
) {
  if (!text.trim() || alpha <= 0.01) return;
  const isVertical = h > w;
  const fontSize = Math.round(Math.min(w, h) * (isVertical ? 0.031 : 0.028));
  ctx.save();
  ctx.font = `500 ${fontSize}px ${BODY_FONT}`;
  const maxWidth = w * (isVertical ? 0.8 : 0.68);
  const lines = wrapText(ctx, text.trim(), maxWidth, 2);
  const lineH = fontSize * 1.38;
  const padX = fontSize * 1.1;
  const padY = fontSize * 0.55;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = widest + padX * 2;
  const boxH = lines.length * lineH + padY * 2;
  const boxX = (w - boxW) / 2;
  const boxY = h - (isVertical ? h * 0.14 : h * 0.115) - boxH;

  ctx.globalAlpha = alpha;
  ctx.fillStyle = theme.id === 'swiss' ? 'rgba(15, 23, 42, 0.88)' : 'rgba(6, 10, 15, 0.78)';
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, fontSize * 0.45);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, boxY + padY + i * lineH);
  });
  ctx.restore();
}

function drawSafeZones(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const isVertical = h > w;
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 1.5;

  if (isVertical) {
    // 9:16 Reels / TikTok / Shorts safe zone
    const left = w * 0.06;
    const right = w * 0.82;
    const top = h * 0.11;
    const bottom = h * 0.79;
    ctx.strokeRect(left, top, right - left, bottom - top);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.8)';
    ctx.font = `600 ${Math.round(w * 0.018)}px ${MONO_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('9:16 SOCIAL SAFE AREA', left + 8, top - 8);
  } else {
    // 16:9 Web hero title-safe margin
    const mx = w * 0.06;
    const my = h * 0.08;
    ctx.strokeRect(mx, my, w - mx * 2, h - my * 2);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.8)';
    ctx.font = `600 ${Math.round(h * 0.018)}px ${MONO_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('16:9 WEB HERO SAFE AREA', mx + 8, my - 8);
  }
  ctx.restore();
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: Scene,
  localTime: number,
  sceneDuration: number,
  project: StudioProject,
  theme: VisualTheme,
  screenshotImage?: HTMLImageElement | null
) {
  const isVertical = h > w;
  const enter = easeOutQuint(localTime / 0.65);
  const enterDelayed = easeOutCubic((localTime - 0.16) / 0.62);
  const enterLate = easeOutCubic((localTime - 0.32) / 0.6);
  const exit =
    sceneDuration - localTime < 0.35
      ? easeOutCubic((sceneDuration - localTime) / 0.35)
      : 1;

  // Apply transition transform
  ctx.save();
  ctx.globalAlpha = clamp(enter * exit, 0, 1);

  if (scene.transition === 'slide_up') {
    const dy = (1 - enter) * h * 0.06;
    ctx.translate(0, dy);
  } else if (scene.transition === 'zoom') {
    const scale = 0.94 + enter * 0.06 + (localTime / sceneDuration) * 0.025;
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);
  } else if (scene.transition === 'wipe') {
    const wipeW = w * easeOutQuint(localTime / 0.55);
    ctx.beginPath();
    ctx.rect(0, 0, wipeW, h);
    ctx.clip();
  }

  const unit = Math.min(w, h);
  const padX = w * (isVertical ? 0.08 : 0.075);
  const contentW = w - padX * 2;
  const captionOffset = project.showCaptions ? (isVertical ? h * 0.045 : h * 0.04) : 0;

  if (scene.template === 'hook') {
    const centerY = h * 0.49 - captionOffset;
    const kickerSize = Math.round(unit * (isVertical ? 0.032 : 0.026));
    const headSize = Math.round(unit * (isVertical ? 0.098 : 0.095));
    const subSize = Math.round(unit * (isVertical ? 0.038 : 0.033));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const headLines = wrapText(ctx, scene.headline, contentW * (isVertical ? 0.98 : 0.86), 3);
    const headLineH = headSize * 1.08;

    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    const subLines = wrapText(ctx, scene.subline, contentW * (isVertical ? 0.9 : 0.68), 2);
    const subLineH = subSize * 1.4;

    const totalH =
      kickerSize +
      unit * 0.04 +
      headLines.length * headLineH +
      unit * 0.042 +
      subLines.length * subLineH;
    let y = centerY - totalH / 2;

    // Accent hairline above kicker
    const barW = unit * 0.1 * enter;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(w / 2 - barW / 2, y - unit * 0.035, barW, Math.max(2, unit * 0.005));

    // Quiet unboxed kicker
    ctx.fillStyle = theme.accent;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, w / 2, y);
    y += kickerSize + unit * 0.04;

    // Kinetic headline lines
    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    headLines.forEach((line, i) => {
      const lineP = easeOutQuint((localTime - i * 0.09) / 0.62);
      ctx.save();
      ctx.globalAlpha = clamp(lineP * exit, 0, 1);
      ctx.translate(0, (1 - lineP) * unit * 0.04);
      ctx.fillText(line, w / 2, y + i * headLineH);
      ctx.restore();
    });
    y += headLines.length * headLineH + unit * 0.042;

    // Subline
    ctx.save();
    ctx.globalAlpha = clamp(enterDelayed * exit, 0, 1);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    subLines.forEach((line, i) => {
      ctx.fillText(line, w / 2, y + i * subLineH);
    });
    ctx.restore();
  } else if (scene.template === 'problem') {
    const bullets = scene.bullets && scene.bullets.length > 0 ? scene.bullets.slice(0, 3) : ['Manual spreadsheets', 'Missed follow-ups', 'No visibility'];
    const kickerSize = Math.round(unit * (isVertical ? 0.031 : 0.024));
    const headSize = Math.round(unit * (isVertical ? 0.08 : 0.072));
    const subSize = Math.round(unit * (isVertical ? 0.034 : 0.028));
    const itemSize = Math.round(unit * (isVertical ? 0.036 : 0.03));

    const startY = h * (isVertical ? 0.2 : 0.22) - captionOffset * 0.5;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.fillStyle = theme.warning;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, padX, startY);

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const headMaxW = isVertical ? contentW : contentW * 0.46;
    const headLines = wrapText(ctx, scene.headline, headMaxW, 3);
    const headY = startY + kickerSize + unit * 0.025;
    headLines.forEach((l, i) => {
      ctx.fillText(l, padX, headY + i * headSize * 1.1);
    });

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    const subY = headY + headLines.length * headSize * 1.1 + unit * 0.032;
    wrapText(ctx, scene.subline, headMaxW, 3).forEach((l, i) => {
      ctx.fillText(l, padX, subY + i * subSize * 1.4);
    });

    // Pain-point rows with animated strikethrough
    const listX = isVertical ? padX : padX + contentW * 0.52;
    const listW = isVertical ? contentW : contentW * 0.48;
    const listStartY = isVertical ? subY + unit * 0.16 : startY + unit * 0.05;
    const rowH = unit * (isVertical ? 0.13 : 0.115);
    const rowGap = unit * 0.028;

    bullets.forEach((b, idx) => {
      const p = easeOutCubic((localTime - 0.18 - idx * 0.16) / 0.52);
      const strikeP = easeOutCubic((localTime - 0.9 - idx * 0.18) / 0.45);
      const ry = listStartY + idx * (rowH + rowGap) + (1 - p) * 20;

      ctx.save();
      ctx.globalAlpha = clamp(p * exit, 0, 1);
      ctx.fillStyle = theme.surface;
      ctx.strokeStyle = theme.surfaceBorder;
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, listX, ry, listW, rowH, unit * 0.024);
      ctx.fill();
      ctx.stroke();

      // Index number
      ctx.fillStyle = theme.warning;
      ctx.font = `600 ${Math.round(itemSize * 0.8)}px ${MONO_FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, listX + unit * 0.036, ry + rowH / 2);

      // Text
      ctx.fillStyle = theme.ink;
      ctx.globalAlpha = clamp(p * exit * (1 - strikeP * 0.42), 0, 1);
      ctx.font = `600 ${itemSize}px ${BODY_FONT}`;
      const textX = listX + unit * 0.11;
      const clipped = wrapText(ctx, b, listW - unit * 0.15, 1)[0] || b;
      ctx.fillText(clipped, textX, ry + rowH / 2);

      // Animated strikethrough sweep
      if (strikeP > 0.01) {
        const textW = ctx.measureText(clipped).width;
        ctx.strokeStyle = theme.warning;
        ctx.lineWidth = Math.max(2, unit * 0.004);
        ctx.globalAlpha = clamp(strikeP * exit * 0.85, 0, 1);
        ctx.beginPath();
        ctx.moveTo(textX, ry + rowH / 2);
        ctx.lineTo(textX + textW * strikeP, ry + rowH / 2);
        ctx.stroke();
      }
      ctx.restore();
    });
  } else if (scene.template === 'showcase') {
    const card = scene.uiCard ?? {
      title: project.productName || 'Product',
      primaryLabel: 'Monthly Forecast',
      primaryValue: '100% Active',
      progress: 82,
      rows: [
        { label: 'Core dashboard', meta: 'Updated live', status: 'Active' },
        { label: 'Client automation', meta: 'Scheduled', status: 'Synced' },
        { label: 'PDF report ready', meta: 'Branded export', status: 'Done' },
      ],
    };

    const kickerSize = Math.round(unit * (isVertical ? 0.03 : 0.024));
    const headSize = Math.round(unit * (isVertical ? 0.074 : 0.066));
    const subSize = Math.round(unit * (isVertical ? 0.032 : 0.026));

    const textY = h * (isVertical ? 0.15 : 0.27) - captionOffset * 0.4;
    const textW = isVertical ? contentW : contentW * 0.4;

    ctx.textAlign = isVertical ? 'center' : 'left';
    ctx.textBaseline = 'top';
    const textX = isVertical ? w / 2 : padX;

    ctx.fillStyle = theme.accent;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, textX, textY);

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const hLines = wrapText(ctx, scene.headline, textW, 3);
    const hStart = textY + kickerSize + unit * 0.022;
    hLines.forEach((l, i) => ctx.fillText(l, textX, hStart + i * headSize * 1.1));

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    const sStart = hStart + hLines.length * headSize * 1.1 + unit * 0.028;
    wrapText(ctx, scene.subline, textW, 3).forEach((l, i) =>
      ctx.fillText(l, textX, sStart + i * subSize * 1.4)
    );

    // Animated Device Showcase Frame
    const devP = easeOutQuint((localTime - 0.12) / 0.72);
    const devW = isVertical ? contentW * 0.94 : contentW * 0.54;
    const devH = isVertical ? h * 0.42 : h * 0.62;
    const devX = isVertical ? (w - devW) / 2 : padX + contentW * 0.45;
    const devY = (isVertical ? h * 0.37 : h * 0.19 - captionOffset * 0.3) + (1 - devP) * 32;

    ctx.save();
    ctx.globalAlpha = clamp(devP * exit, 0, 1);

    // Subtle elevation shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = unit * 0.06;
    ctx.shadowOffsetY = unit * 0.025;
    ctx.fillStyle = theme.surface;
    drawRoundedRect(ctx, devX, devY, devW, devH, unit * 0.036);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, devX, devY, devW, devH, unit * 0.036);
    ctx.stroke();

    // If user uploaded a real screenshot, render it cleanly inside the frame!
    if (screenshotImage && screenshotImage.complete && screenshotImage.naturalWidth > 0) {
      const innerPad = unit * 0.018;
      const topBarH = unit * 0.05;
      // Window header bar
      ctx.fillStyle = theme.accentSoft;
      ctx.font = `600 ${Math.round(unit * 0.02)}px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.inkMuted;
      ctx.fillText(card.title, devX + unit * 0.034, devY + topBarH * 0.55);

      ctx.save();
      drawRoundedRect(
        ctx,
        devX + innerPad,
        devY + topBarH,
        devW - innerPad * 2,
        devH - topBarH - innerPad,
        unit * 0.022
      );
      ctx.clip();
      const boxW = devW - innerPad * 2;
      const boxH = devH - topBarH - innerPad;
      const imgRatio = screenshotImage.naturalWidth / screenshotImage.naturalHeight;
      const boxRatio = boxW / boxH;
      let drawW = boxW;
      let drawH = boxH;
      let ox = devX + innerPad;
      let oy = devY + topBarH;
      if (imgRatio > boxRatio) {
        drawW = boxH * imgRatio;
        ox -= (drawW - boxW) / 2;
      } else {
        drawH = boxW / imgRatio;
        oy -= (drawH - boxH) / 2;
      }
      ctx.drawImage(screenshotImage, ox, oy, drawW, drawH);
      ctx.restore();
    } else {
      // Render crisp native animated product UI card
      const pad = devW * 0.065;
      let cy = devY + pad * 0.9;

      // Top app bar inside mockup
      ctx.fillStyle = theme.ink;
      ctx.font = `700 ${Math.round(unit * 0.028)}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(card.title, devX + pad, cy);

      ctx.fillStyle = theme.accent;
      ctx.font = `600 ${Math.round(unit * 0.02)}px ${MONO_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText('LIVE', devX + devW - pad, cy + unit * 0.005);

      cy += unit * 0.065;

      // Hairline divider
      ctx.strokeStyle = theme.surfaceBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(devX + pad, cy);
      ctx.lineTo(devX + devW - pad, cy);
      ctx.stroke();

      cy += unit * 0.04;

      // Primary KPI inside mockup
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.inkMuted;
      ctx.font = `600 ${Math.round(unit * 0.021)}px ${BODY_FONT}`;
      ctx.fillText(card.primaryLabel, devX + pad, cy);

      cy += unit * 0.036;
      ctx.fillStyle = theme.ink;
      ctx.font = `800 ${Math.round(unit * (isVertical ? 0.064 : 0.058))}px ${DISPLAY_FONT}`;
      ctx.fillText(card.primaryValue, devX + pad, cy);

      // Animated progress bar
      const progVal = clamp(Number(card.progress) || 75, 5, 100);
      const progAnim = easeOutCubic((localTime - 0.35) / 1.1);
      cy += unit * 0.088;

      const trackW = devW - pad * 2;
      const trackH = Math.max(8, unit * 0.015);
      ctx.fillStyle = theme.surfaceBorder;
      drawRoundedRect(ctx, devX + pad, cy, trackW, trackH, trackH / 2);
      ctx.fill();

      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, devX + pad, cy, trackW * (progVal / 100) * progAnim, trackH, trackH / 2);
      ctx.fill();

      ctx.textAlign = 'right';
      ctx.fillStyle = theme.accent;
      ctx.font = `600 ${Math.round(unit * 0.021)}px ${MONO_FONT}`;
      ctx.fillText(`${Math.round(progVal * progAnim)}%`, devX + devW - pad, cy - unit * 0.034);

      cy += trackH + unit * 0.048;

      // Data rows inside mockup
      const rows = (card.rows || []).slice(0, 3);
      const availH = devY + devH - pad * 0.8 - cy;
      const rowH = Math.min(unit * 0.095, (availH - unit * 0.02 * (rows.length - 1)) / Math.max(1, rows.length));

      rows.forEach((row, rIdx) => {
        const rp = easeOutCubic((localTime - 0.42 - rIdx * 0.16) / 0.5);
        const ry = cy + rIdx * (rowH + unit * 0.018) + (1 - rp) * 14;
        ctx.save();
        ctx.globalAlpha = clamp(rp * devP * exit, 0, 1);

        ctx.fillStyle = theme.id === 'swiss' ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.045)';
        drawRoundedRect(ctx, devX + pad, ry, trackW, rowH, unit * 0.018);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = theme.ink;
        ctx.font = `600 ${Math.round(unit * 0.024)}px ${BODY_FONT}`;
        ctx.fillText(
          wrapText(ctx, row.label, trackW * 0.68, 1)[0] || row.label,
          devX + pad + unit * 0.024,
          ry + rowH * 0.36
        );

        ctx.fillStyle = theme.inkMuted;
        ctx.font = `400 ${Math.round(unit * 0.019)}px ${MONO_FONT}`;
        ctx.fillText(
          wrapText(ctx, row.meta, trackW * 0.68, 1)[0] || row.meta,
          devX + pad + unit * 0.024,
          ry + rowH * 0.7
        );

        ctx.textAlign = 'right';
        const isWarn = /atras|cobrar|review|due|hoje/i.test(row.status);
        ctx.fillStyle = isWarn ? theme.warning : theme.positive;
        ctx.font = `700 ${Math.round(unit * 0.02)}px ${BODY_FONT}`;
        ctx.fillText(row.status, devX + devW - pad - unit * 0.024, ry + rowH * 0.52);

        ctx.restore();
      });
    }

    ctx.restore();
  } else if (scene.template === 'feature_list') {
    const bullets = scene.bullets && scene.bullets.length > 0 ? scene.bullets.slice(0, 3) : ['Fast workflow', 'Instant exports', 'Built for teams'];
    const kickerSize = Math.round(unit * (isVertical ? 0.03 : 0.024));
    const headSize = Math.round(unit * (isVertical ? 0.08 : 0.072));
    const subSize = Math.round(unit * (isVertical ? 0.033 : 0.028));

    const topY = h * (isVertical ? 0.17 : 0.19) - captionOffset * 0.4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = theme.accent;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, w / 2, topY);

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const hLines = wrapText(ctx, scene.headline, contentW * 0.9, 2);
    const hY = topY + kickerSize + unit * 0.025;
    hLines.forEach((l, i) => ctx.fillText(l, w / 2, hY + i * headSize * 1.1));

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    const sY = hY + hLines.length * headSize * 1.1 + unit * 0.025;
    ctx.fillText(wrapText(ctx, scene.subline, contentW * 0.8, 1)[0] || scene.subline, w / 2, sY);

    const gridY = sY + subSize + unit * (isVertical ? 0.09 : 0.085);

    if (isVertical) {
      const cardH = unit * 0.16;
      const gap = unit * 0.034;
      bullets.forEach((b, i) => {
        const p = easeOutQuint((localTime - 0.2 - i * 0.15) / 0.58);
        const cy = gridY + i * (cardH + gap) + (1 - p) * 26;
        ctx.save();
        ctx.globalAlpha = clamp(p * exit, 0, 1);
        ctx.fillStyle = theme.surface;
        ctx.strokeStyle = theme.surfaceBorder;
        ctx.lineWidth = 1.5;
        drawRoundedRect(ctx, padX, cy, contentW, cardH, unit * 0.028);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = theme.accent;
        ctx.font = `700 ${Math.round(unit * 0.032)}px ${MONO_FONT}`;
        ctx.fillText(`0${i + 1}`, padX + unit * 0.045, cy + cardH / 2);

        ctx.fillStyle = theme.ink;
        ctx.font = `700 ${Math.round(unit * 0.039)}px ${DISPLAY_FONT}`;
        const lines = wrapText(ctx, b, contentW - unit * 0.18, 2);
        const lh = unit * 0.046;
        const baseY = cy + cardH / 2 - ((lines.length - 1) * lh) / 2;
        lines.forEach((line, li) => ctx.fillText(line, padX + unit * 0.135, baseY + li * lh));
        ctx.restore();
      });
    } else {
      const gap = unit * 0.035;
      const cardW = (contentW - gap * (bullets.length - 1)) / bullets.length;
      const cardH = unit * 0.3;
      bullets.forEach((b, i) => {
        const p = easeOutQuint((localTime - 0.18 - i * 0.14) / 0.58);
        const cx = padX + i * (cardW + gap);
        const cy = gridY + (1 - p) * 28;
        ctx.save();
        ctx.globalAlpha = clamp(p * exit, 0, 1);
        ctx.fillStyle = theme.surface;
        ctx.strokeStyle = theme.surfaceBorder;
        ctx.lineWidth = 1.5;
        drawRoundedRect(ctx, cx, cy, cardW, cardH, unit * 0.028);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = theme.accent;
        ctx.font = `700 ${Math.round(unit * 0.026)}px ${MONO_FONT}`;
        ctx.fillText(`0${i + 1}`, cx + unit * 0.04, cy + unit * 0.042);

        // Minimal progress accent rule
        ctx.fillStyle = theme.accent;
        ctx.fillRect(cx + unit * 0.04, cy + unit * 0.09, unit * 0.065 * p, 3);

        ctx.fillStyle = theme.ink;
        ctx.font = `700 ${Math.round(unit * 0.036)}px ${DISPLAY_FONT}`;
        const lines = wrapText(ctx, b, cardW - unit * 0.08, 3);
        lines.forEach((line, li) =>
          ctx.fillText(line, cx + unit * 0.04, cy + unit * 0.125 + li * unit * 0.046)
        );
        ctx.restore();
      });
    }
  } else if (scene.template === 'metrics') {
    const metrics =
      scene.metrics && scene.metrics.length > 0
        ? scene.metrics.slice(0, 3)
        : [
            { value: '16:9', label: 'Web hero' },
            { value: '9:16', label: 'Social reels' },
            { value: '1-Click', label: 'Direct export' },
          ];

    const kickerSize = Math.round(unit * (isVertical ? 0.03 : 0.024));
    const headSize = Math.round(unit * (isVertical ? 0.078 : 0.068));

    const topY = h * (isVertical ? 0.2 : 0.23) - captionOffset * 0.4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = theme.accent;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, w / 2, topY);

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const hLines = wrapText(ctx, scene.headline, contentW * 0.9, 2);
    const hY = topY + kickerSize + unit * 0.024;
    hLines.forEach((l, i) => ctx.fillText(l, w / 2, hY + i * headSize * 1.1));

    const mStartY = hY + hLines.length * headSize * 1.1 + unit * (isVertical ? 0.11 : 0.1);

    if (isVertical) {
      const rowH = unit * 0.18;
      metrics.forEach((m, i) => {
        const p = easeOutQuint((localTime - 0.18 - i * 0.15) / 0.6);
        const y = mStartY + i * (rowH + unit * 0.025) + (1 - p) * 20;
        ctx.save();
        ctx.globalAlpha = clamp(p * exit, 0, 1);
        ctx.fillStyle = theme.accent;
        ctx.font = `800 ${Math.round(unit * 0.095)}px ${DISPLAY_FONT}`;
        ctx.fillText(m.value, w / 2, y);

        ctx.fillStyle = theme.inkMuted;
        ctx.font = `500 ${Math.round(unit * 0.034)}px ${BODY_FONT}`;
        ctx.fillText(m.label, w / 2, y + unit * 0.105);

        if (i < metrics.length - 1) {
          ctx.strokeStyle = theme.surfaceBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(w * 0.28, y + rowH);
          ctx.lineTo(w * 0.72, y + rowH);
          ctx.stroke();
        }
        ctx.restore();
      });
    } else {
      const colW = contentW / metrics.length;
      metrics.forEach((m, i) => {
        const p = easeOutQuint((localTime - 0.16 - i * 0.15) / 0.6);
        const cx = padX + colW * i + colW / 2;
        const y = mStartY + (1 - p) * 24;
        ctx.save();
        ctx.globalAlpha = clamp(p * exit, 0, 1);
        ctx.fillStyle = theme.accent;
        ctx.font = `800 ${Math.round(unit * 0.1)}px ${DISPLAY_FONT}`;
        ctx.fillText(m.value, cx, y);

        ctx.fillStyle = theme.inkMuted;
        ctx.font = `500 ${Math.round(unit * 0.028)}px ${BODY_FONT}`;
        ctx.fillText(m.label, cx, y + unit * 0.118);

        if (i < metrics.length - 1) {
          ctx.strokeStyle = theme.surfaceBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX + colW * (i + 1), mStartY + unit * 0.015);
          ctx.lineTo(padX + colW * (i + 1), mStartY + unit * 0.155);
          ctx.stroke();
        }
        ctx.restore();
      });
    }
  } else {
    // CTA end card
    const centerY = h * 0.48 - captionOffset * 0.6;
    const kickerSize = Math.round(unit * (isVertical ? 0.032 : 0.025));
    const headSize = Math.round(unit * (isVertical ? 0.105 : 0.1));
    const subSize = Math.round(unit * (isVertical ? 0.038 : 0.032));
    const urlText = project.ctaUrl.trim() || `${(project.productName || 'product').toLowerCase().replace(/\s+/g, '')}.com`;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = theme.accent;
    ctx.font = `600 ${kickerSize}px ${BODY_FONT}`;
    ctx.fillText(scene.kicker, w / 2, centerY - unit * 0.17);

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${headSize}px ${DISPLAY_FONT}`;
    const hLines = wrapText(ctx, scene.headline || project.productName, contentW * 0.92, 2);
    const hY = centerY - unit * 0.11;
    hLines.forEach((l, i) => ctx.fillText(l, w / 2, hY + i * headSize * 1.06));

    const sY = hY + hLines.length * headSize * 1.06 + unit * 0.03;
    ctx.save();
    ctx.globalAlpha = clamp(enterDelayed * exit, 0, 1);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 ${subSize}px ${BODY_FONT}`;
    const sLines = wrapText(ctx, scene.subline, contentW * (isVertical ? 0.88 : 0.65), 2);
    sLines.forEach((l, i) => ctx.fillText(l, w / 2, sY + i * subSize * 1.38));
    ctx.restore();

    // Clean action button lockup
    const btnY = sY + sLines.length * subSize * 1.38 + unit * 0.065;
    const btnFont = Math.round(unit * (isVertical ? 0.034 : 0.028));
    ctx.save();
    ctx.globalAlpha = clamp(enterLate * exit, 0, 1);
    ctx.font = `700 ${btnFont}px ${MONO_FONT}`;
    const btnTextW = ctx.measureText(urlText).width;
    const btnW = Math.max(unit * 0.34, btnTextW + unit * 0.1);
    const btnH = unit * (isVertical ? 0.095 : 0.082);
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, w / 2 - btnW / 2, btnY, btnW, btnH, unit * 0.02);
    ctx.fill();

    ctx.fillStyle = theme.accentText;
    ctx.textBaseline = 'middle';
    ctx.fillText(urlText, w / 2, btnY + btnH / 2);
    ctx.restore();
  }

  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: StudioProject,
  timeSeconds: number,
  options?: RenderOptions
) {
  const theme = VISUAL_THEMES[project.themeId] ?? VISUAL_THEMES.aqua;
  const bounds = getSceneBounds(project.scenes);
  const totalDuration = bounds.length > 0 ? bounds[bounds.length - 1].end : 1;
  const t = clamp(timeSeconds, 0, Math.max(0, totalDuration - 0.0001));

  drawBackground(ctx, width, height, theme, t);

  const active =
    bounds.find((b) => t >= b.start && t < b.end) ?? bounds[bounds.length - 1];

  if (active) {
    const localTime = Math.max(0, t - active.start);
    const sceneDur = active.end - active.start;

    drawBrandMark(ctx, width, height, project, theme, options?.logoImage);

    drawSceneContent(
      ctx,
      width,
      height,
      active.scene,
      localTime,
      sceneDur,
      project,
      theme,
      options?.screenshotImage
    );

    if (project.showCaptions && active.scene.scriptLine) {
      const capIn = easeOutCubic(localTime / 0.35);
      const capOut = sceneDur - localTime < 0.25 ? (sceneDur - localTime) / 0.25 : 1;
      drawCaptionBar(ctx, width, height, active.scene.scriptLine, theme, clamp(capIn * capOut, 0, 1));
    }

    // Subtle top-right scene index indicator
    const isVertical = height > width;
    const padX = width * (isVertical ? 0.07 : 0.055);
    const padY = height * (isVertical ? 0.068 : 0.09);
    ctx.save();
    ctx.fillStyle = theme.inkMuted;
    ctx.globalAlpha = 0.65;
    ctx.font = `500 ${Math.round(Math.min(width, height) * 0.02)}px ${MONO_FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${String(active.index + 1).padStart(2, '0')} / ${String(bounds.length).padStart(2, '0')}`,
      width - padX,
      padY
    );
    ctx.restore();
  }

  // Bottom progress hairline
  if (project.showProgressBar && totalDuration > 0) {
    const barH = Math.max(3, Math.round(height * 0.0055));
    ctx.fillStyle = theme.surfaceBorder;
    ctx.fillRect(0, height - barH, width, barH);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, height - barH, width * clamp(timeSeconds / totalDuration, 0, 1), barH);
  }

  if (options?.showSafeZones) {
    drawSafeZones(ctx, width, height);
  }
}

export function renderSceneThumbnail(
  canvas: HTMLCanvasElement,
  project: StudioProject,
  sceneIndex: number,
  logoImage?: HTMLImageElement | null,
  screenshotImage?: HTMLImageElement | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const bounds = getSceneBounds(project.scenes);
  const target = bounds[sceneIndex];
  if (!target) return;
  // Render at 55% into the scene so kinetic reveals are fully visible
  const sampleTime = target.start + (target.end - target.start) * 0.55;
  renderFrame(ctx, canvas.width, canvas.height, project, sampleTime, {
    showSafeZones: false,
    logoImage,
    screenshotImage,
  });
}
