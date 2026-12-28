import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { ScrambleHeading } from './ScrambleHeading';

const W = 1280;
const H = 720;
const TOTAL_DURATION = 24; // seconds

interface Chapter {
  id: string;
  label: string;
  start: number;
  end: number;
  caption: string;
}

const CHAPTERS: Chapter[] = [
  {
    id: 'cover',
    label: 'Cover image',
    start: 0,
    end: 4.5,
    caption: '1. Load a cover photograph into the local darkroom canvas',
  },
  {
    id: 'message',
    label: 'Message & key',
    start: 4.5,
    end: 10,
    caption: '2. Type your secret note and add an optional AES-256-GCM password',
  },
  {
    id: 'encode',
    label: 'Encode PNG',
    start: 10,
    end: 14.5,
    caption: '3. Embed bits into the LSB plane and export a lossless PNG',
  },
  {
    id: 'lens',
    label: 'Bit lens',
    start: 14.5,
    end: 19,
    caption: '4. Sweep the optical lens to inspect the concealed bit plane',
  },
  {
    id: 'reveal',
    label: 'Reveal',
    start: 19,
    end: 24,
    caption: '5. Switch to Reveal mode, enter the password, and unlock the text',
  },
];

const SECRET_TEXT = 'Meet at the north pier at 21:00';
const PASSWORD_DOTS = '••••••••••';

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t), 3);
}

function easeInOutQuad(t: number): number {
  const x = clamp(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, clicking = false) {
  ctx.save();
  if (clicking) {
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(46, 230, 214, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(6, 17);
  ctx.lineTo(10, 25);
  ctx.lineTo(14, 23);
  ctx.lineTo(10, 15);
  ctx.lineTo(17, 15);
  ctx.closePath();
  ctx.fillStyle = '#e8eef5';
  ctx.fill();
  ctx.strokeStyle = '#07090d';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

function renderDemoFrame(
  ctx: CanvasRenderingContext2D,
  t: number,
  coverImg: HTMLImageElement | null,
  bitLayerCanvas: HTMLCanvasElement | null
) {
  ctx.clearRect(0, 0, W, H);

  // Darkroom backdrop gradient
  const bgGrad = ctx.createRadialGradient(W * 0.22, 0, 40, W * 0.5, H * 0.5, W * 0.9);
  bgGrad.addColorStop(0, '#0f1d24');
  bgGrad.addColorStop(0.5, '#090d14');
  bgGrad.addColorStop(1, '#06080b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top bar inside the demo window
  ctx.fillStyle = 'rgba(16, 20, 28, 0.85)';
  ctx.fillRect(0, 0, W, 56);
  ctx.strokeStyle = 'rgba(232, 238, 245, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 56);
  ctx.lineTo(W, 56);
  ctx.stroke();

  // Brand inside demo top bar
  ctx.fillStyle = '#e8eef5';
  ctx.font = '700 20px Syne, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('PixelCipher', 42, 29);

  // Minimal navigation label inside demo bar
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 13px Inter, sans-serif';
  ctx.fillText('Darkroom walkthrough', 190, 29);

  // Right status chapter indicator inside demo bar
  const activeChapter =
    CHAPTERS.find((c) => t >= c.start && t < c.end) || CHAPTERS[CHAPTERS.length - 1];
  ctx.textAlign = 'right';
  ctx.fillStyle = '#2ee6d6';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText(activeChapter.label.toUpperCase(), W - 42, 29);
  ctx.textAlign = 'left';

  // Layout bounds for simulated darkroom studio
  const stageX = 48;
  const stageY = 92;
  const stageW = 736;
  const stageH = 516;

  const dockX = 816;
  const dockY = 92;
  const dockW = 416;
  const dockH = 516;

  // Determine scene states
  const isRevealMode = t >= 19;
  const isEncoding = t >= 10.6 && t < 13.0;
  const isEncoded = t >= 13.0;
  const isScanningReveal = t >= 20.1 && t < 21.8;
  const isRevealed = t >= 21.8;
  const imageFade = easeOutCubic(clamp((t - 0.3) / 1.4));

  // Image stage glass card
  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 16);
  ctx.fillStyle = 'rgba(16, 20, 28, 0.72)';
  ctx.fill();

  // Border pulses teal on encode done & reveal done
  let stageBorder = 'rgba(232, 238, 245, 0.14)';
  let pulseAlpha = 0;
  if (t >= 13.0 && t < 14.3) {
    pulseAlpha = Math.sin(clamp((t - 13.0) / 1.3) * Math.PI);
  } else if (t >= 21.8 && t < 23.1) {
    pulseAlpha = Math.sin(clamp((t - 21.8) / 1.3) * Math.PI);
  }
  if (pulseAlpha > 0) {
    ctx.save();
    ctx.shadowColor = `rgba(46, 230, 214, ${pulseAlpha * 0.75})`;
    ctx.shadowBlur = 28 * pulseAlpha;
    stageBorder = `rgba(46, 230, 214, ${0.4 + pulseAlpha * 0.55})`;
    ctx.strokeStyle = stageBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 16);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.strokeStyle = stageBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Draw cover photograph inside stage
  const imgX = stageX + 16;
  const imgY = stageY + 16;
  const imgW = stageW - 32;
  const imgH = stageH - 96;

  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 10);
  ctx.clip();

  ctx.fillStyle = '#07090d';
  ctx.fillRect(imgX, imgY, imgW, imgH);

  if (coverImg && coverImg.complete && coverImg.naturalWidth > 0) {
    ctx.globalAlpha = imageFade;
    const scale = 1.0 + (1 - imageFade) * 0.05;
    const dw = imgW * scale;
    const dh = imgH * scale;
    ctx.drawImage(coverImg, imgX - (dw - imgW) / 2, imgY - (dh - imgH) / 2, dw, dh);
    ctx.globalAlpha = 1;
  } else {
    // Fallback gradient art while photo finishes loading
    const fg = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
    fg.addColorStop(0, '#102029');
    fg.addColorStop(0.5, '#0b1018');
    fg.addColorStop(1, '#261a0c');
    ctx.fillStyle = fg;
    ctx.fillRect(imgX, imgY, imgW, imgH);
  }

  // Subtle scan-line beam sweep during encode (teal) or reveal (amber)
  if (isEncoding || isScanningReveal) {
    const p = isEncoding ? (t - 10.6) / 2.4 : (t - 20.1) / 1.7;
    const sweepY = imgY + imgH * easeInOutQuad((p * 1.15) % 1);
    const beamColor = isEncoding ? '46, 230, 214' : '255, 181, 71';
    const grad = ctx.createLinearGradient(0, sweepY - 80, 0, sweepY + 8);
    grad.addColorStop(0, `rgba(${beamColor}, 0)`);
    grad.addColorStop(0.85, `rgba(${beamColor}, 0.25)`);
    grad.addColorStop(1, `rgba(${beamColor}, 0.95)`);
    ctx.fillStyle = grad;
    ctx.fillRect(imgX, sweepY - 80, imgW, 88);

    ctx.fillStyle = isEncoding ? '#b7fff8' : '#ffe6ba';
    ctx.fillRect(imgX, sweepY - 2, imgW, 3);
  }

  // Circular optical lens sweeping across image in Scene 4 (14.5s - 19s)
  let lensCenter: { x: number; y: number } | null = null;
  if (t >= 14.5 && t < 19.0) {
    const lp = (t - 14.5) / 4.5;
    const lx = imgX + imgW * (0.24 + 0.54 * easeInOutQuad(lp));
    const ly = imgY + imgH * (0.5 + 0.16 * Math.sin(lp * Math.PI * 2));
    lensCenter = { x: lx, y: ly };

    const radius = 84;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, radius, 0, Math.PI * 2);
    ctx.clip();

    if (bitLayerCanvas) {
      ctx.imageSmoothingEnabled = false;
      const sx = ((lx - imgX) / imgW) * bitLayerCanvas.width - 42;
      const sy = ((ly - imgY) / imgH) * bitLayerCanvas.height - 42;
      ctx.drawImage(bitLayerCanvas, sx, sy, 84, 84, lx - radius, ly - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = '#07090d';
      ctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);
    }

    // Subtle lens rim vignette & crosshair
    const vig = ctx.createRadialGradient(lx, ly, radius * 0.55, lx, ly, radius);
    vig.addColorStop(0, 'rgba(7,9,13,0)');
    vig.addColorStop(1, 'rgba(7,9,13,0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);

    ctx.strokeStyle = 'rgba(46, 230, 214, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx - 12, ly);
    ctx.lineTo(lx + 12, ly);
    ctx.moveTo(lx, ly - 12);
    ctx.lineTo(lx, ly + 12);
    ctx.stroke();

    // Small tag inside lens
    drawRoundedRect(ctx, lx - 38, ly + radius - 30, 76, 20, 4);
    ctx.fillStyle = 'rgba(7, 9, 13, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 230, 214, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#2ee6d6';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RGB · B0', lx, ly + radius - 19);
    ctx.textAlign = 'left';
    ctx.restore();

    // Outer lens glowing ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#2ee6d6';
    ctx.lineWidth = 2.2;
    ctx.shadowColor = 'rgba(46, 230, 214, 0.6)';
    ctx.shadowBlur = 18;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore(); // end image clip

  // Bottom stage bit-plane toolbar
  const barY = imgY + imgH + 22;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText('Bit plane 0 (LSB — holds hidden data)', imgX, barY + 6);

  // Slider track
  drawRoundedRect(ctx, imgX, barY + 24, imgW, 6, 3);
  ctx.fillStyle = 'rgba(232, 238, 245, 0.14)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(imgX + 12, barY + 27, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#2ee6d6';
  ctx.fill();

  // Channel indicators on right
  ctx.textAlign = 'right';
  ctx.fillStyle = t >= 14.5 && t < 19 ? '#2ee6d6' : '#64748b';
  ctx.fillText('LENS ACTIVE  ·  RGB  R  G  B', imgX + imgW, barY + 6);
  ctx.textAlign = 'left';

  // RIGHT: Control Dock frosted glass card
  drawRoundedRect(ctx, dockX, dockY, dockW, dockH, 16);
  ctx.fillStyle = 'rgba(16, 20, 28, 0.72)';
  ctx.fill();
  ctx.strokeStyle =
    isEncoded || isRevealed ? 'rgba(46, 230, 214, 0.36)' : 'rgba(232, 238, 245, 0.12)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const innerX = dockX + 24;
  const innerW = dockW - 48;

  // Segmented toggle: Hide message / Reveal message
  drawRoundedRect(ctx, innerX, dockY + 24, innerW, 44, 10);
  ctx.fillStyle = 'rgba(7, 9, 13, 0.7)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 238, 245, 0.1)';
  ctx.stroke();

  const tabW = (innerW - 8) / 2;
  drawRoundedRect(ctx, innerX + (isRevealMode ? tabW + 4 : 4), dockY + 28, tabW, 36, 8);
  ctx.fillStyle = 'rgba(46, 230, 214, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(46, 230, 214, 0.42)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '600 13px Inter, sans-serif';
  ctx.fillStyle = !isRevealMode ? '#2ee6d6' : '#94a3b8';
  ctx.fillText('Hide message', innerX + 4 + tabW / 2, dockY + 46);
  ctx.fillStyle = isRevealMode ? '#2ee6d6' : '#94a3b8';
  ctx.fillText('Reveal message', innerX + 4 + tabW + tabW / 2, dockY + 46);
  ctx.textAlign = 'left';

  if (!isRevealMode) {
    // Message textarea box
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px Inter, sans-serif';
    ctx.fillText('Secret message', innerX, dockY + 96);

    const typeProgress = clamp((t - 4.7) / 2.8);
    const charsShown = Math.floor(typeProgress * SECRET_TEXT.length);
    const shownText = SECRET_TEXT.slice(0, charsShown);

    drawRoundedRect(ctx, innerX, dockY + 112, innerW, 114, 8);
    ctx.fillStyle = 'rgba(7, 9, 13, 0.78)';
    ctx.fill();
    ctx.strokeStyle = t >= 4.5 && t < 8 ? 'rgba(46, 230, 214, 0.55)' : 'rgba(232, 238, 245, 0.12)';
    ctx.stroke();

    ctx.fillStyle = shownText ? '#e8eef5' : '#64748b';
    ctx.font = '400 14px "JetBrains Mono", monospace';
    const cursorChar = t >= 4.7 && t < 8 && Math.floor(t * 2.5) % 2 === 0 ? '|' : '';
    ctx.fillText(
      shownText ? `${shownText}${cursorChar}` : 'Write secret note...',
      innerX + 14,
      dockY + 142
    );

    // Capacity meter bar
    const usedRatio = clamp(charsShown / SECRET_TEXT.length) * 0.24;
    drawRoundedRect(ctx, innerX, dockY + 238, innerW, 6, 3);
    ctx.fillStyle = 'rgba(232, 238, 245, 0.1)';
    ctx.fill();
    if (usedRatio > 0.005) {
      drawRoundedRect(ctx, innerX, dockY + 238, Math.max(8, innerW * usedRatio), 6, 3);
      ctx.fillStyle = '#2ee6d6';
      ctx.fill();
    }
    ctx.fillStyle = '#64748b';
    ctx.font = '400 11px "JetBrains Mono", monospace';
    const byteCount = Math.round(charsShown);
    ctx.fillText(`${byteCount} B / 432.0 KB capacity`, innerX, dockY + 260);

    // Password field
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px Inter, sans-serif';
    ctx.fillText('Password (AES-256-GCM)', innerX, dockY + 296);

    const passProgress = clamp((t - 7.8) / 1.4);
    const passCount = Math.floor(passProgress * PASSWORD_DOTS.length);
    drawRoundedRect(ctx, innerX, dockY + 312, innerW, 44, 8);
    ctx.fillStyle = 'rgba(7, 9, 13, 0.78)';
    ctx.fill();
    ctx.strokeStyle = t >= 7.7 && t < 9.5 ? 'rgba(255, 181, 71, 0.55)' : 'rgba(232, 238, 245, 0.12)';
    ctx.stroke();

    ctx.fillStyle = passCount > 0 ? '#ffb547' : '#64748b';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(
      passCount > 0 ? PASSWORD_DOTS.slice(0, passCount) : 'Optional encryption key',
      innerX + 14,
      dockY + 335
    );

    // Encode Button
    drawRoundedRect(ctx, innerX, dockY + 378, innerW, 44, 8);
    ctx.fillStyle = isEncoding ? '#4ef0e1' : '#2ee6d6';
    ctx.fill();
    ctx.fillStyle = '#051312';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isEncoding ? 'Embedding bits...' : 'Encode into PNG', innerX + innerW / 2, dockY + 400);
    ctx.textAlign = 'left';

    // Encoded confirmation badge
    if (isEncoded) {
      const fadeIn = easeOutCubic(clamp((t - 13.0) / 0.5));
      ctx.globalAlpha = fadeIn;
      drawRoundedRect(ctx, innerX, dockY + 436, innerW, 56, 8);
      ctx.fillStyle = 'rgba(46, 230, 214, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46, 230, 214, 0.42)';
      ctx.stroke();

      ctx.fillStyle = '#2ee6d6';
      ctx.font = '600 13px Inter, sans-serif';
      ctx.fillText('Message concealed  ·  PNG ready', innerX + 14, dockY + 457);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '400 11px "JetBrains Mono", monospace';
      ctx.fillText('31 B hidden across 200 pixels', innerX + 14, dockY + 477);
      ctx.globalAlpha = 1;
    }
  } else {
    // REVEAL MODE UI
    drawRoundedRect(ctx, innerX, dockY + 92, innerW, 46, 8);
    ctx.fillStyle = 'rgba(46, 230, 214, 0.11)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 230, 214, 0.32)';
    ctx.stroke();
    ctx.fillStyle = '#cbfaf5';
    ctx.font = '400 11.5px "JetBrains Mono", monospace';
    ctx.fillText('Encrypted payload detected (75 B)', innerX + 14, dockY + 115);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px Inter, sans-serif';
    ctx.fillText('Password', innerX, dockY + 168);

    drawRoundedRect(ctx, innerX, dockY + 184, innerW, 44, 8);
    ctx.fillStyle = 'rgba(7, 9, 13, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 181, 71, 0.4)';
    ctx.stroke();
    ctx.fillStyle = '#ffb547';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(PASSWORD_DOTS, innerX + 14, dockY + 206);

    // Reveal Button
    drawRoundedRect(ctx, innerX, dockY + 248, innerW, 44, 8);
    ctx.fillStyle = '#ffb547';
    ctx.fill();
    ctx.fillStyle = '#161005';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      isScanningReveal ? 'Scanning pixels...' : 'Reveal message',
      innerX + innerW / 2,
      dockY + 270
    );
    ctx.textAlign = 'left';

    // Revealed message output card
    if (isRevealed) {
      const rf = easeOutCubic(clamp((t - 21.8) / 0.55));
      ctx.globalAlpha = rf;
      drawRoundedRect(ctx, innerX, dockY + 318, innerW, 130, 10);
      ctx.fillStyle = 'rgba(7, 9, 13, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46, 230, 214, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#2ee6d6';
      ctx.font = '500 11.5px "JetBrains Mono", monospace';
      ctx.fillText('Revealed · 31 chars · Decrypted', innerX + 16, dockY + 344);

      ctx.fillStyle = '#e8eef5';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(SECRET_TEXT, innerX + 16, dockY + 388);
      ctx.globalAlpha = 1;
    }
  }

  // Animated presentation caption bar at bottom of video frame
  ctx.fillStyle = 'rgba(7, 9, 13, 0.78)';
  ctx.fillRect(0, H - 74, W, 74);
  ctx.strokeStyle = 'rgba(232, 238, 245, 0.08)';
  ctx.beginPath();
  ctx.moveTo(0, H - 74);
  ctx.lineTo(W, H - 74);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8eef5';
  ctx.font = '500 17px Inter, sans-serif';
  ctx.fillText(activeChapter.caption, W / 2, H - 37);
  ctx.textAlign = 'left';

  // Animated cursor guiding the viewer through actions
  if (t >= 9.4 && t < 11.2) {
    const p = easeInOutQuad((t - 9.4) / 1.0);
    const cx = innerX + 80 + (innerW / 2 - 80) * p;
    const cy = dockY + 335 + 65 * p;
    drawCursor(ctx, cx, cy, t >= 10.45 && t < 10.75);
  } else if (lensCenter) {
    drawCursor(ctx, lensCenter.x, lensCenter.y, false);
  } else if (t >= 19.2 && t < 20.5) {
    const p = easeInOutQuad((t - 19.2) / 0.85);
    const cx = innerX + innerW * 0.72 + (innerW * 0.5 - innerW * 0.72) * p;
    const cy = dockY + 52 + (270 - 52) * p;
    drawCursor(ctx, cx, cy, t >= 20.0 && t < 20.3);
  }
}

export function AppDemoVideo() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const bitLayerRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const timeRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordNote, setRecordNote] = useState<string | null>(null);

  // Load real sample image & compute a high-contrast LSB noise layer for the lens scene
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      coverImgRef.current = img;

      const cw = 320;
      const ch = 220;
      const off = document.createElement('canvas');
      off.width = cw;
      off.height = ch;
      const offCtx = off.getContext('2d');
      if (offCtx) {
        offCtx.drawImage(img, 0, 0, cw, ch);
        const src = offCtx.getImageData(0, 0, cw, ch);
        const d = src.data;
        for (let i = 0; i < d.length; i += 4) {
          const rBit = (d[i] & 1) ? 255 : 0;
          const gBit = (d[i + 1] & 1) ? 255 : 0;
          const bBit = (d[i + 2] & 1) ? 255 : 0;
          d[i] = Math.round(rBit * 0.28 + gBit * 0.14);
          d[i + 1] = Math.round(gBit * 0.88 + rBit * 0.12);
          d[i + 2] = Math.round(bBit * 0.82 + gBit * 0.16);
          d[i + 3] = 255;
        }
        offCtx.putImageData(src, 0, 0);
        bitLayerRef.current = off;
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderDemoFrame(ctx, timeRef.current, coverImgRef.current, bitLayerRef.current);
      }
    };
    img.src = '/src/assets/images/sample_prism_glass_1798457000584.jpg';
  }, []);

  // Respect prefers-reduced-motion on initial mount
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIsPlaying(false);
    }
  }, []);

  // Animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const drawCurrent = () => {
      renderDemoFrame(ctx, timeRef.current, coverImgRef.current, bitLayerRef.current);
    };

    if (!isPlaying) {
      drawCurrent();
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const deltaSec = Math.min(0.1, (now - lastFrameTimeRef.current) / 1000) * speed;
      lastFrameTimeRef.current = now;

      let nextTime = timeRef.current + deltaSec;
      if (nextTime >= TOTAL_DURATION) {
        nextTime = 0;
      }
      timeRef.current = nextTime;
      setCurrentTime(nextTime);
      drawCurrent();

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
    };
  }, [isPlaying, speed]);

  // Listen to fullscreen state changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const seekTo = useCallback((sec: number) => {
    const clamped = clamp(sec, 0, TOTAL_DURATION - 0.01);
    timeRef.current = clamped;
    setCurrentTime(clamped);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      renderDemoFrame(ctx, clamped, coverImgRef.current, bitLayerRef.current);
    }
  }, []);

  const handleRestart = () => {
    seekTo(0);
    setIsPlaying(true);
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen unavailable in restricted iframe
    }
  };

  const handleExportVideo = () => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;

    if (typeof MediaRecorder === 'undefined' || !('captureStream' in canvas)) {
      setRecordNote('Video export is not supported in this browser.');
      return;
    }

    setRecordNote(null);
    setIsRecording(true);
    setSpeed(2);
    seekTo(0);
    setIsPlaying(true);

    const stream = canvas.captureStream(30);
    const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: preferredMime });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pixelcipher-demo.webm';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setIsRecording(false);
      setSpeed(1);
      setRecordNote('Demo video downloaded (pixelcipher-demo.webm)');
      window.setTimeout(() => setRecordNote(null), 4000);
    };

    recorder.start();

    // Stop after full 24s demo plays at 2x (~12s real time)
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, (TOTAL_DURATION / 2) * 1000 + 250);
  };

  const activeChapter =
    CHAPTERS.find((c) => currentTime >= c.start && currentTime < c.end) || CHAPTERS[CHAPTERS.length - 1];
  const progressPct = (currentTime / TOTAL_DURATION) * 100;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <ScrambleHeading text="App demo" className="text-3xl md:text-4xl font-bold m-0" />
          <p className="text-sm md:text-base mt-2 mb-0" style={{ color: 'var(--text-muted)', maxWidth: '58ch' }}>
            Watch the full workflow from hiding an encrypted note to inspecting the bit-plane lens and revealing it back.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={handleExportVideo}
          disabled={isRecording}
        >
          <Download size={15} />
          <span>{isRecording ? 'Recording demo...' : 'Download WebM'}</span>
        </button>
      </div>

      <div ref={containerRef} className="glass-panel demo-player-shell">
        <div
          className="demo-viewport"
          onClick={() => setIsPlaying((p) => !p)}
          role="button"
          tabIndex={0}
          aria-label={isPlaying ? 'Pause demo video' : 'Play demo video'}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setIsPlaying((p) => !p);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              seekTo(currentTime + 2);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              seekTo(currentTime - 2);
            }
          }}
        >
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            className="demo-canvas"
          />

          {!isPlaying && (
            <div className="demo-play-overlay" aria-hidden="true">
              <div className="demo-play-circle">
                <Play size={28} fill="currentColor" />
              </div>
            </div>
          )}
        </div>

        {/* Video player controls bar */}
        <div className="demo-controls">
          {/* Interactive scrubber */}
          <div
            className="demo-scrubber"
            role="slider"
            tabIndex={0}
            aria-label="Demo timeline scrubber"
            aria-valuemin={0}
            aria-valuemax={TOTAL_DURATION}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = clamp((e.clientX - rect.left) / rect.width);
              seekTo(ratio * TOTAL_DURATION);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seekTo(currentTime + 1);
              if (e.key === 'ArrowLeft') seekTo(currentTime - 1);
            }}
          >
            <div className="demo-scrubber-track">
              <div className="demo-scrubber-fill" style={{ width: `${progressPct}%` }} />
              {CHAPTERS.slice(1).map((ch) => (
                <span
                  key={ch.id}
                  className="demo-scrubber-tick"
                  style={{ left: `${(ch.start / TOTAL_DURATION) * 100}%` }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={handleRestart}
                aria-label="Restart demo"
              >
                <RotateCcw size={15} />
              </button>
              <span className="font-mono-data text-xs ml-1" style={{ color: 'var(--text-muted)' }}>
                {formatTime(currentTime)} / {formatTime(TOTAL_DURATION)}
              </span>
            </div>

            {/* Chapter jump buttons */}
            <div className="hidden md:flex items-center gap-1.5" role="group" aria-label="Demo chapters">
              {CHAPTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="channel-btn"
                  data-active={activeChapter.id === ch.id ? 'true' : 'false'}
                  onClick={() => seekTo(ch.start + 0.05)}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="channel-btn"
                onClick={() => setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))}
                aria-label={`Playback speed ${speed}x`}
              >
                {speed}x
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {recordNote && (
        <p className="font-mono-data text-xs mt-3 mb-0" style={{ color: 'var(--teal)' }}>
          {recordNote}
        </p>
      )}
    </div>
  );
}
