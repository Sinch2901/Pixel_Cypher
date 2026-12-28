import { useCallback, useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  size: number;
  color: string;
  delay: number;
}

const TITLE_TEXT = 'PixelCipher';

export function PixelTitleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const startTimeRef = useRef<number>(0);

  const buildAndRun = useCallback((instant = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, Math.floor(parent.clientWidth));
    const height = Math.max(82, Math.floor(parent.clientHeight));

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Sample glyph pixels from an offscreen canvas
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    let fontSize = Math.floor(Math.min(width / 6.3, height * 0.82));
    fontSize = Math.max(38, Math.min(fontSize, 128));

    offCtx.clearRect(0, 0, width, height);
    offCtx.fillStyle = '#e8eef5';
    offCtx.font = `800 ${fontSize}px 'Syne', sans-serif`;
    offCtx.textAlign = 'left';
    offCtx.textBaseline = 'middle';

    // Ensure text fits comfortably inside canvas width
    const measured = offCtx.measureText(TITLE_TEXT).width;
    if (measured > width - 8) {
      fontSize = Math.floor((fontSize * (width - 12)) / measured);
      offCtx.font = `800 ${fontSize}px 'Syne', sans-serif`;
    }

    offCtx.fillText(TITLE_TEXT, 2, height / 2 + 4);

    const img = offCtx.getImageData(0, 0, width, height);
    const pixels = img.data;
    const step = width < 480 ? 3 : 4;
    const particles: Particle[] = [];

    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const idx = (y * width + x) * 4;
        if (pixels[idx + 3] > 140) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 48 + Math.random() * Math.max(width * 0.42, 160);
          const nx = x / width;
          const isAccent = Math.random() < 0.14;
          let color = '#e8eef5';
          if (isAccent) {
            color = nx > 0.45 ? '#2ee6d6' : '#ffb547';
          } else if (nx > 0.44 && Math.random() < 0.25) {
            color = '#c7faf5';
          }

          particles.push({
            x: x + Math.cos(angle) * dist,
            y: y + Math.sin(angle) * (dist * 0.55),
            startX: x + Math.cos(angle) * dist,
            startY: y + Math.sin(angle) * (dist * 0.55),
            targetX: x,
            targetY: y,
            size: Math.max(2, step - 1),
            color,
            delay: nx * 0.34 + Math.random() * 0.22,
          });
        }
      }
    }

    particlesRef.current = particles;

    const drawStaticCrisp = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle teal luminescence across the wordmark
      const grad = ctx.createLinearGradient(0, 0, width * 0.85, 0);
      grad.addColorStop(0, '#e8eef5');
      grad.addColorStop(0.42, '#e8eef5');
      grad.addColorStop(0.75, '#7ff3e9');
      grad.addColorStop(1, '#2ee6d6');

      ctx.font = `800 ${fontSize}px 'Syne', sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = grad;
      ctx.fillText(TITLE_TEXT, 2, height / 2 + 4);
    };

    if (instant) {
      drawStaticCrisp();
      return;
    }

    const duration = 1650;
    startTimeRef.current = performance.now();

    const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const globalT = Math.min(1, elapsed / duration);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const list = particlesRef.current;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const localRaw = Math.max(0, Math.min(1, (globalT - p.delay * 0.45) / (1 - 0.38)));
        const eased = easeOutExpo(localRaw);

        const x = p.startX + (p.targetX - p.startX) * eased;
        const y = p.startY + (p.targetY - p.startY) * eased;

        ctx.globalAlpha = 0.28 + eased * 0.72;
        ctx.fillStyle = localRaw > 0.94 && p.color !== '#2ee6d6' && p.color !== '#ffb547'
          ? '#e8eef5'
          : p.color;
        ctx.fillRect(x, y, p.size, p.size);
      }

      ctx.globalAlpha = 1;

      if (globalT < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        drawStaticCrisp();
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;

    const init = async () => {
      try {
        await document.fonts.ready;
      } catch {
        // Ignore font readiness failures and render fallback
      }
      if (!cancelled) {
        buildAndRun(prefersReduced);
      }
    };
    init();

    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => buildAndRun(true), 140);
    };

    window.addEventListener('resize', onResize);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [buildAndRun]);

  const handleReplay = () => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced) {
      buildAndRun(false);
    }
  };

  return (
    <div className="hero-canvas-wrap">
      <h1 className="sr-only">PixelCipher</h1>
      <canvas
        ref={canvasRef}
        className="hero-canvas"
        aria-hidden="true"
        onClick={handleReplay}
        title="Click to replay pixel assembly"
      />
    </div>
  );
}
