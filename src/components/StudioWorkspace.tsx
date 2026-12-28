import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Lock,
  ScanEye,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  calculateCapacity,
  decodeMessage,
  encodeMessage,
  formatBytes,
  getUtf8ByteLength,
  peekHeader,
  StegoError,
  type ChannelMode,
  type EncodeResult,
} from '../lib/stego';
import { DarkroomCanvas } from './DarkroomCanvas';
import { ScrambleHeading } from './ScrambleHeading';

interface SampleImage {
  id: string;
  label: string;
  url: string;
}

const SAMPLE_IMAGES: SampleImage[] = [
  {
    id: 'prism',
    label: 'Optical Prism',
    url: '/src/assets/images/sample_prism_glass_1798457000584.jpg',
  },
  {
    id: 'coastal',
    label: 'Coastal Fog',
    url: '/src/assets/images/sample_coastal_fog_1798457000537.jpg',
  },
  {
    id: 'courtyard',
    label: 'Night Courtyard',
    url: '/src/assets/images/sample_night_architecture_1798456997978.jpg',
  },
];

const CHANNELS: { id: ChannelMode; label: string }[] = [
  { id: 'rgb', label: 'RGB' },
  { id: 'r', label: 'R' },
  { id: 'g', label: 'G' },
  { id: 'b', label: 'B' },
];

type StudioMode = 'hide' | 'reveal';

function loadImageToImageData(src: string): Promise<{ imageData: ImageData; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      // Cap extreme dimensions gently so canvas stays fast on mobile devices while preserving PNG clarity
      const maxDim = 1800;
      let width = img.naturalWidth;
      let height = img.naturalHeight;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Could not initialize canvas context.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve({
        imageData: ctx.getImageData(0, 0, width, height),
        width,
        height,
      });
    };
    img.onerror = () => reject(new Error('Failed to load the selected image.'));
    img.src = src;
  });
}

function imageDataToPngUrl(imageData: ImageData): string {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas export failed.');
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function StudioWorkspace() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const [mode, setMode] = useState<StudioMode>('hide');
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(SAMPLE_IMAGES[0].id);
  const [imageLabel, setImageLabel] = useState<string>(SAMPLE_IMAGES[0].label);
  const [isUploadedJpeg, setIsUploadedJpeg] = useState(false);

  const [sourceData, setSourceData] = useState<ImageData | null>(null);
  const [encodedData, setEncodedData] = useState<ImageData | null>(null);
  const [encodedPngUrl, setEncodedPngUrl] = useState<string | null>(null);
  const [encodeMeta, setEncodeMeta] = useState<EncodeResult | null>(null);

  // Hide form fields
  const [messageText, setMessageText] = useState('');
  const [hidePassword, setHidePassword] = useState('');
  const [showHidePassword, setShowHidePassword] = useState(false);

  // Reveal form fields
  const [revealPassword, setRevealPassword] = useState('');
  const [showRevealPassword, setShowRevealPassword] = useState(false);
  const [revealedText, setRevealedText] = useState<string | null>(null);
  const [revealedEncrypted, setRevealedEncrypted] = useState(false);
  const [copied, setCopied] = useState(false);

  // Bit-plane & lens inspector
  const [lensEnabled, setLensEnabled] = useState(true);
  const [bitPlaneMode, setBitPlaneMode] = useState(false);
  const [channel, setChannel] = useState<ChannelMode>('rgb');
  const [bitIndex, setBitIndex] = useState(0);

  // Interaction feedback
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);

  const activeImageData = mode === 'hide' && encodedData ? encodedData : sourceData;

  const detectedHeader = useMemo(() => {
    if (!activeImageData) return null;
    return peekHeader(activeImageData);
  }, [activeImageData]);

  const capacity = useMemo(() => {
    if (!sourceData) return null;
    return calculateCapacity(sourceData.width, sourceData.height);
  }, [sourceData]);

  const messageBytes = useMemo(() => getUtf8ByteLength(messageText), [messageText]);
  const maxAllowedBytes = useMemo(() => {
    if (!capacity) return 0;
    return hidePassword.length > 0 ? capacity.maxEncryptedBytes : capacity.maxPlaintextBytes;
  }, [capacity, hidePassword]);

  const capacityPct = maxAllowedBytes > 0 ? Math.min(100, (messageBytes / maxAllowedBytes) * 100) : 0;
  const capacityState =
    messageBytes > maxAllowedBytes ? 'overflow' : capacityPct > 80 ? 'warn' : 'ok';

  const loadSample = useCallback(async (sample: SampleImage) => {
    try {
      setErrorMsg(null);
      setErrorCode(null);
      setRevealedText(null);
      setEncodedData(null);
      setEncodedPngUrl(null);
      setEncodeMeta(null);
      setIsUploadedJpeg(false);
      setSelectedSampleId(sample.id);
      setImageLabel(sample.label);

      const loaded = await loadImageToImageData(sample.url);
      setSourceData(loaded.imageData);
    } catch {
      setErrorMsg('Unable to load the sample photograph. Try uploading a local image instead.');
    }
  }, []);

  // Load default darkroom sample image on first mount
  useEffect(() => {
    loadSample(SAMPLE_IMAGES[0]);
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, [loadSample]);

  const handleFile = useCallback(async (file: File) => {
    const isJpeg =
      file.type === 'image/jpeg' ||
      /\.jpe?g$/i.test(file.name);

    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
    }
    const objUrl = URL.createObjectURL(file);
    activeObjectUrlRef.current = objUrl;

    try {
      setErrorMsg(null);
      setErrorCode(null);
      setRevealedText(null);
      setEncodedData(null);
      setEncodedPngUrl(null);
      setEncodeMeta(null);
      setSelectedSampleId(null);
      setImageLabel(file.name);
      setIsUploadedJpeg(isJpeg);

      const loaded = await loadImageToImageData(objUrl);
      setSourceData(loaded.imageData);
    } catch {
      setErrorMsg('Could not decode that image file. Try a valid PNG, WebP, or JPEG.');
    }
  }, []);

  const handleEncode = async () => {
    if (!sourceData) return;
    if (messageText.length === 0) {
      setErrorMsg('Enter a secret message before encoding.');
      setErrorCode('EMPTY');
      setShakeKey((k) => k + 1);
      return;
    }

    setErrorMsg(null);
    setErrorCode(null);
    setIsProcessing(true);

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    try {
      const start = performance.now();
      const result = await encodeMessage(sourceData, messageText, hidePassword);
      const pngUrl = imageDataToPngUrl(result.imageData);

      // Allow a brief crisp scan sweep so the user sees encoding in action
      const elapsed = performance.now() - start;
      const minWait = prefersReduced ? 0 : 720;
      if (elapsed < minWait) {
        await new Promise((res) => window.setTimeout(res, minWait - elapsed));
      }

      setEncodedData(result.imageData);
      setEncodedPngUrl(pngUrl);
      setEncodeMeta(result);
      setPulseKey((k) => k + 1);
    } catch (err) {
      if (err instanceof StegoError) {
        setErrorMsg(err.message);
        setErrorCode(err.code);
      } else {
        setErrorMsg('Encoding failed unexpectedly. Please try another PNG image.');
      }
      setShakeKey((k) => k + 1);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReveal = async () => {
    const targetData = sourceData;
    if (!targetData) return;

    setErrorMsg(null);
    setErrorCode(null);
    setRevealedText(null);
    setIsProcessing(true);

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    try {
      const start = performance.now();
      const result = await decodeMessage(targetData, revealPassword);

      const elapsed = performance.now() - start;
      const minWait = prefersReduced ? 0 : 680;
      if (elapsed < minWait) {
        await new Promise((res) => window.setTimeout(res, minWait - elapsed));
      }

      setRevealedText(result.message);
      setRevealedEncrypted(result.encrypted);
      setPulseKey((k) => k + 1);
    } catch (err) {
      if (err instanceof StegoError) {
        setErrorMsg(err.message);
        setErrorCode(err.code);
      } else {
        setErrorMsg('Unable to decode this image.');
      }
      setShakeKey((k) => k + 1);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTestInReveal = () => {
    if (!encodedData) return;
    setSourceData(encodedData);
    setEncodedData(null);
    setEncodedPngUrl(null);
    setEncodeMeta(null);
    setIsUploadedJpeg(false);
    setImageLabel('encoded-pixelcipher.png');
    setRevealPassword(hidePassword);
    setRevealedText(null);
    setErrorMsg(null);
    setErrorCode(null);
    setMode('reveal');
  };

  const handleDownloadPng = () => {
    if (!encodedPngUrl) return;
    const baseName = imageLabel.replace(/\.[^.]+$/, '') || 'pixelcipher-image';
    const link = document.createElement('a');
    link.href = encodedPngUrl;
    link.download = `${baseName}-cipher.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyRevealed = async () => {
    if (!revealedText) return;
    try {
      await navigator.clipboard.writeText(revealedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const switchMode = (nextMode: StudioMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setErrorCode(null);
    setRevealedText(null);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <ScrambleHeading text="Darkroom studio" className="text-3xl md:text-4xl font-bold m-0" />
          <p className="text-sm md:text-base mt-2 mb-0" style={{ color: 'var(--text-muted)' }}>
            Move the cursor over the photograph to inspect hidden bit planes through the optical lens.
          </p>
        </div>
        {sourceData && (
          <div className="meta-line">
            <span>{sourceData.width} × {sourceData.height} px</span>
            <span className="meta-sep" aria-hidden="true">·</span>
            <span>{formatBytes(capacity?.maxPlaintextBytes ?? 0)} capacity</span>
          </div>
        )}
      </div>

      <div className="studio-grid">
        {/* LEFT (Asymmetric centrepiece): Darkroom image stage + Bit-plane viewer toolbar */}
        <div className="flex flex-col gap-4 min-w-0">
          <div className="glass-panel p-3 md:p-4">
            <DarkroomCanvas
              imageData={activeImageData}
              bitPlaneMode={bitPlaneMode}
              channel={channel}
              bitIndex={bitIndex}
              lensEnabled={lensEnabled}
              isProcessing={isProcessing}
              processingTone={mode === 'reveal' ? 'amber' : 'teal'}
              pulseKey={pulseKey}
              shakeKey={shakeKey}
              onFileDrop={handleFile}
              imageLabel={imageLabel}
            />

            {/* Bit-plane viewer controls */}
            <div
              className="mt-4 pt-4 flex flex-col gap-4"
              style={{ borderTop: '1px solid var(--border)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    className={`btn btn-sm ${lensEnabled ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setLensEnabled((v) => !v)}
                    aria-pressed={lensEnabled}
                  >
                    <ScanEye size={15} />
                    <span>{lensEnabled ? 'Lens on' : 'Lens off'}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${bitPlaneMode ? 'btn-amber' : 'btn-ghost'}`}
                    onClick={() => setBitPlaneMode((v) => !v)}
                    aria-pressed={bitPlaneMode}
                  >
                    <Layers size={15} />
                    <span>{bitPlaneMode ? 'Full bit plane' : 'View bit plane'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5" role="group" aria-label="Colour channel selector">
                  {CHANNELS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="channel-btn"
                      data-active={channel === c.id ? 'true' : 'false'}
                      onClick={() => setChannel(c.id)}
                      aria-pressed={channel === c.id}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-mono-data" style={{ color: 'var(--text-muted)' }}>
                  <label htmlFor="bit-plane-slider">
                    Bit plane {bitIndex} {bitIndex === 0 ? '(LSB — holds hidden data)' : bitIndex === 7 ? '(MSB — main image structure)' : ''}
                  </label>
                  <span style={{ color: bitIndex === 0 ? 'var(--teal)' : 'var(--text-subtle)' }}>
                    weight {Math.pow(2, bitIndex)}
                  </span>
                </div>
                <input
                  id="bit-plane-slider"
                  type="range"
                  min={0}
                  max={7}
                  step={1}
                  value={bitIndex}
                  onChange={(e) => setBitIndex(Number(e.target.value))}
                  className="range-slider"
                />
              </div>
            </div>
          </div>

          {/* Source upload + sample cover picker */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="sample-strip flex-1">
              {SAMPLE_IMAGES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  className="sample-thumb"
                  data-active={selectedSampleId === sample.id ? 'true' : 'false'}
                  onClick={() => loadSample(sample)}
                  aria-label={`Load ${sample.label} sample image`}
                >
                  <img src={sample.url} alt={sample.label} referrerPolicy="no-referrer" />
                  <span className="sample-thumb-label">{sample.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-ghost sm:self-stretch"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} />
              <span>Upload image</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.currentTarget.value = '';
              }}
            />
          </div>
        </div>

        {/* RIGHT: Frosted-glass Hide / Reveal control dock */}
        <aside className={`glass-panel p-5 md:p-6 flex flex-col gap-5 min-w-0 ${encodedPngUrl || revealedText ? 'glass-panel-glow' : ''}`}>
          <div className="segmented-track" role="tablist" aria-label="Studio mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'hide'}
              className="segmented-btn"
              data-active={mode === 'hide' ? 'true' : 'false'}
              onClick={() => switchMode('hide')}
            >
              <Lock size={15} />
              <span>Hide message</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reveal'}
              className="segmented-btn"
              data-active={mode === 'reveal' ? 'true' : 'false'}
              onClick={() => switchMode('reveal')}
            >
              <Unlock size={15} />
              <span>Reveal message</span>
            </button>
          </div>

          {/* JPEG Warning whenever user uploads a lossy JPEG */}
          {isUploadedJpeg && (
            <div className="notice-box notice-amber flex items-start gap-2.5" role="alert">
              <AlertTriangle size={17} className="shrink-0 mt-0.5" style={{ color: 'var(--amber)' }} />
              <span>
                {mode === 'reveal'
                  ? 'JPEG files use lossy compression that erases hidden bits. Reveal only works on unmodified PNG files.'
                  : 'JPEG source loaded. Your output will be exported as a lossless PNG so your hidden message survives.'}
              </span>
            </div>
          )}

          {mode === 'hide' ? (
            <div className="flex flex-col gap-4">
              <div>
                <div className="field-label">
                  <label htmlFor="secret-message">Secret message</label>
                  <span className="font-mono-data text-xs" style={{ color: capacityState === 'overflow' ? 'var(--danger)' : 'var(--text-subtle)' }}>
                    {formatBytes(messageBytes)} / {formatBytes(maxAllowedBytes)}
                  </span>
                </div>
                <textarea
                  id="secret-message"
                  className="field-textarea"
                  placeholder="Write the text you want concealed inside the image pixels..."
                  value={messageText}
                  onChange={(e) => {
                    setMessageText(e.target.value);
                    if (encodedData) {
                      setEncodedData(null);
                      setEncodedPngUrl(null);
                      setEncodeMeta(null);
                    }
                    setErrorMsg(null);
                  }}
                />
                {/* Capacity meter */}
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <div className="meter-track" role="progressbar" aria-valuenow={Math.round(capacityPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Image message capacity used">
                    <div
                      className="meter-fill"
                      data-state={capacityState}
                      style={{ width: `${Math.min(100, capacityPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono-data" style={{ color: 'var(--text-subtle)' }}>
                    <span>{capacityPct.toFixed(1)}% of capacity used</span>
                    <span>{hidePassword ? 'AES-GCM +44 B overhead' : 'Plaintext UTF-8'}</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="field-label">
                  <label htmlFor="hide-password">Password (optional)</label>
                  <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                    Encrypts with AES-256-GCM
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="hide-password"
                    type={showHidePassword ? 'text' : 'password'}
                    className="field-input pr-11"
                    placeholder="Leave blank for unencrypted LSB"
                    value={hidePassword}
                    onChange={(e) => setHidePassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-transparent border-0 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    onClick={() => setShowHidePassword((v) => !v)}
                    aria-label={showHidePassword ? 'Hide password' : 'Show password'}
                  >
                    {showHidePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="notice-box notice-danger" role="alert">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary w-full"
                onClick={handleEncode}
                disabled={isProcessing || !sourceData || messageBytes > maxAllowedBytes}
              >
                <Lock size={16} />
                <span>{isProcessing ? 'Embedding bits...' : 'Encode into PNG'}</span>
              </button>

              {encodedPngUrl && encodeMeta && (
                <div className="notice-box notice-teal flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm" style={{ color: 'var(--teal)' }}>
                        Message concealed
                      </div>
                      <div className="font-mono-data text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                        {formatBytes(encodeMeta.messageBytes)} hidden across {encodeMeta.pixelsTouched.toLocaleString()} pixels
                        {encodeMeta.encrypted ? ' · Encrypted' : ' · Plaintext'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary btn-sm flex-1" onClick={handleDownloadPng}>
                      <Download size={15} />
                      <span>Download PNG</span>
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={handleTestInReveal}>
                      <span>Test reveal</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <p className="text-xs m-0" style={{ color: 'var(--amber)' }}>
                    PNG only — do not re-save or send as JPEG, or the hidden message will be lost.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {detectedHeader?.found && (
                <div className="notice-box notice-teal text-xs font-mono-data">
                  {detectedHeader.encrypted
                    ? `Encrypted payload detected (${formatBytes(detectedHeader.payloadBytes)}). Enter password to decrypt.`
                    : `Unencrypted payload detected (${formatBytes(detectedHeader.payloadBytes)}). Ready to reveal.`}
                </div>
              )}

              <div>
                <div className="field-label">
                  <label htmlFor="reveal-password">Password (if encrypted)</label>
                  <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                    Optional for plaintext
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="reveal-password"
                    type={showRevealPassword ? 'text' : 'password'}
                    className="field-input pr-11"
                    placeholder="Enter password used when hiding"
                    value={revealPassword}
                    onChange={(e) => {
                      setRevealPassword(e.target.value);
                      if (errorCode === 'WRONG_PASSWORD' || errorCode === 'PASSWORD_REQUIRED') {
                        setErrorMsg(null);
                        setErrorCode(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleReveal();
                    }}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-transparent border-0 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    onClick={() => setShowRevealPassword((v) => !v)}
                    aria-label={showRevealPassword ? 'Hide password' : 'Show password'}
                  >
                    {showRevealPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="notice-box notice-danger" role="alert">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                className="btn btn-amber w-full"
                onClick={handleReveal}
                disabled={isProcessing || !sourceData}
              >
                <Unlock size={16} />
                <span>{isProcessing ? 'Scanning pixels...' : 'Reveal message'}</span>
              </button>

              {revealedText !== null && (
                <div className="reveal-output flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-data text-xs" style={{ color: 'var(--teal)' }}>
                      Revealed · {revealedText.length} chars {revealedEncrypted ? '· Decrypted' : ''}
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyRevealed}>
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre
                    className="m-0 font-mono-data text-sm whitespace-pre-wrap break-words"
                    style={{ color: 'var(--text)', maxHeight: '220px', overflowY: 'auto' }}
                  >
                    {revealedText}
                  </pre>
                </div>
              )}
            </div>
          )}

          <div
            className="mt-auto pt-4 text-xs flex items-center justify-between gap-2"
            style={{ borderTop: '1px solid var(--border)', color: 'var(--text-subtle)' }}
          >
            <span>Processed locally on canvas pixels</span>
            <span className="font-mono-data">No uploads</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
