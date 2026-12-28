import { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { renderBitPlaneImageData, type ChannelMode } from '../lib/stego';

interface DarkroomCanvasProps {
  imageData: ImageData | null;
  bitPlaneMode: boolean;
  channel: ChannelMode;
  bitIndex: number;
  lensEnabled: boolean;
  isProcessing: boolean;
  processingTone: 'teal' | 'amber';
  pulseKey: number;
  shakeKey: number;
  onFileDrop: (file: File) => void;
  imageLabel: string;
}

const LENS_DIAMETER = 156;
const LENS_SAMPLE_RADIUS = 38; // Magnifies ~2x inside circular loupe

export function DarkroomCanvas({
  imageData,
  bitPlaneMode,
  channel,
  bitIndex,
  lensEnabled,
  isProcessing,
  processingTone,
  pulseKey,
  shakeKey,
  onFileDrop,
  imageLabel,
}: DarkroomCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bitPlaneCacheRef = useRef<HTMLCanvasElement | null>(null);
  const origCacheRef = useRef<HTMLCanvasElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [lensPos, setLensPos] = useState<{ x: number; y: number } | null>(null);
  const [pulseActive, setPulseActive] = useState(false);
  const [shakeActive, setShakeActive] = useState(false);

  // Trigger pulse animation on success
  useEffect(() => {
    if (pulseKey === 0) return;
    setPulseActive(false);
    const raf = requestAnimationFrame(() => setPulseActive(true));
    const timer = window.setTimeout(() => setPulseActive(false), 980);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [pulseKey]);

  // Trigger shake animation on wrong password / error
  useEffect(() => {
    if (shakeKey === 0) return;
    setShakeActive(false);
    const raf = requestAnimationFrame(() => setShakeActive(true));
    const timer = window.setTimeout(() => setShakeActive(false), 520);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [shakeKey]);

  // Precompute the offscreen original canvas whenever imageData changes
  useEffect(() => {
    if (!imageData) {
      origCacheRef.current = null;
      return;
    }
    const orig = document.createElement('canvas');
    orig.width = imageData.width;
    orig.height = imageData.height;
    const origCtx = orig.getContext('2d');
    if (origCtx) {
      origCtx.putImageData(imageData, 0, 0);
    }
    origCacheRef.current = orig;
  }, [imageData]);

  // Precompute the offscreen bit-plane canvas whenever imageData, channel, or bitIndex changes
  useEffect(() => {
    if (!imageData) {
      bitPlaneCacheRef.current = null;
      return;
    }

    const bitData = renderBitPlaneImageData(imageData, channel, bitIndex);
    const off = document.createElement('canvas');
    off.width = imageData.width;
    off.height = imageData.height;
    const offCtx = off.getContext('2d');
    if (offCtx) {
      offCtx.putImageData(bitData, 0, 0);
    }
    bitPlaneCacheRef.current = off;
  }, [imageData, channel, bitIndex]);

  // Paint main canvas (original photo OR full bit-plane view)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageData) return;

    canvas.width = imageData.width;
    canvas.height = imageData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (bitPlaneMode && bitPlaneCacheRef.current) {
      ctx.drawImage(bitPlaneCacheRef.current, 0, 0);
    } else if (bitPlaneMode) {
      const bitData = renderBitPlaneImageData(imageData, channel, bitIndex);
      ctx.putImageData(bitData, 0, 0);
    } else {
      ctx.putImageData(imageData, 0, 0);
    }
  }, [imageData, bitPlaneMode, channel, bitIndex]);

  // Draw magnified bit-layer slice into circular optical lens
  const paintLens = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    const lensCanvas = lensCanvasRef.current;
    const bitSource = bitPlaneCacheRef.current;
    if (!stage || !imageData || !lensEnabled || isProcessing) {
      setLensPos(null);
      return;
    }

    const rect = stage.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      setLensPos(null);
      return;
    }

    setLensPos({ x, y });

    if (!lensCanvas || !bitSource) return;

    // Map stage coordinates accounting for object-fit: contain letterboxing
    const imgAspect = imageData.width / imageData.height;
    const stageAspect = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (imgAspect > stageAspect) {
      drawH = rect.width / imgAspect;
      offsetY = (rect.height - drawH) / 2;
    } else {
      drawW = rect.height * imgAspect;
      offsetX = (rect.width - drawW) / 2;
    }

    const imgX = ((x - offsetX) / drawW) * imageData.width;
    const imgY = ((y - offsetY) / drawH) * imageData.height;

    const lCtx = lensCanvas.getContext('2d');
    if (!lCtx) return;

    if (lensCanvas.width !== LENS_DIAMETER) lensCanvas.width = LENS_DIAMETER;
    if (lensCanvas.height !== LENS_DIAMETER) lensCanvas.height = LENS_DIAMETER;

    lCtx.imageSmoothingEnabled = false;
    lCtx.clearRect(0, 0, LENS_DIAMETER, LENS_DIAMETER);
    lCtx.fillStyle = '#07090d';
    lCtx.fillRect(0, 0, LENS_DIAMETER, LENS_DIAMETER);

    // If inside Full Bit-Plane View, let the lens peek back at the real photo.
    // Otherwise (default), let the lens reveal the hidden bit layer!
    if (bitPlaneMode && origCacheRef.current) {
      lCtx.imageSmoothingEnabled = true;
      lCtx.drawImage(
        origCacheRef.current,
        imgX - LENS_SAMPLE_RADIUS,
        imgY - LENS_SAMPLE_RADIUS,
        LENS_SAMPLE_RADIUS * 2,
        LENS_SAMPLE_RADIUS * 2,
        0,
        0,
        LENS_DIAMETER,
        LENS_DIAMETER
      );
    } else {
      lCtx.drawImage(
        bitSource,
        imgX - LENS_SAMPLE_RADIUS,
        imgY - LENS_SAMPLE_RADIUS,
        LENS_SAMPLE_RADIUS * 2,
        LENS_SAMPLE_RADIUS * 2,
        0,
        0,
        LENS_DIAMETER,
        LENS_DIAMETER
      );
    }

    // Subtle hairline crosshair
    lCtx.strokeStyle = 'rgba(46, 230, 214, 0.35)';
    lCtx.lineWidth = 1;
    lCtx.beginPath();
    lCtx.moveTo(LENS_DIAMETER / 2 - 10, LENS_DIAMETER / 2);
    lCtx.lineTo(LENS_DIAMETER / 2 + 10, LENS_DIAMETER / 2);
    lCtx.moveTo(LENS_DIAMETER / 2, LENS_DIAMETER / 2 - 10);
    lCtx.lineTo(LENS_DIAMETER / 2, LENS_DIAMETER / 2 + 10);
    lCtx.stroke();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = () => {
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onFileDrop(file);
    }
  };

  return (
    <div
      ref={stageRef}
      className="stage-frame"
      data-drag-active={dragActive ? 'true' : 'false'}
      data-pulse={pulseActive ? 'true' : 'false'}
      data-shake={shakeActive ? 'true' : 'false'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPointerMove={(e) => paintLens(e.clientX, e.clientY)}
      onPointerDown={(e) => paintLens(e.clientX, e.clientY)}
      onPointerLeave={() => setLensPos(null)}
      aria-label={`Darkroom image canvas showing ${imageLabel}`}
    >
      {imageData ? (
        <canvas
          ref={canvasRef}
          className="stage-canvas"
          style={{ cursor: lensEnabled && !isProcessing ? 'none' : 'default' }}
        />
      ) : (
        <div
          className="flex flex-col items-center justify-center h-full text-center px-6 gap-3"
          style={{ color: 'var(--text-muted)' }}
        >
          <ImagePlus size={36} strokeWidth={1.5} style={{ color: 'var(--teal)', opacity: 0.8 }} />
          <p className="text-sm m-0">Drop a PNG or cover photograph here to begin</p>
        </div>
      )}

      {/* Circular optical lens revealing hidden bit plane (or original image if in full bit-plane view) */}
      {lensEnabled && lensPos && imageData && !isProcessing && (
        <div
          className="bit-lens"
          style={{
            left: `${lensPos.x}px`,
            top: `${lensPos.y}px`,
          }}
          aria-hidden="true"
        >
          <canvas ref={lensCanvasRef} />
          <div className="bit-lens-ring" />
          <span className="bit-lens-tag">
            {bitPlaneMode ? 'ORIGINAL' : `${channel.toUpperCase()} · B${bitIndex}`}
          </span>
        </div>
      )}

      {/* Active scanning line sweep */}
      {isProcessing && (
        <div className="scan-overlay" role="status" aria-live="polite">
          <div className={`scan-beam ${processingTone === 'amber' ? 'scan-beam-amber' : ''}`} />
        </div>
      )}

      {/* Drag drop scrim */}
      {dragActive && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 z-20"
          style={{
            background: 'rgba(7, 9, 13, 0.78)',
            backdropFilter: 'blur(6px)',
            color: 'var(--teal)',
          }}
        >
          <ImagePlus size={32} />
          <span className="text-sm font-semibold">Release to load image onto canvas</span>
        </div>
      )}
    </div>
  );
}
