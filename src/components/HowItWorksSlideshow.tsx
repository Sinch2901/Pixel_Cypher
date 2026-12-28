import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { ScrambleHeading } from './ScrambleHeading';

interface Slide {
  id: string;
  step: string;
  title: string;
  body: string;
  caption: string;
  diagram: ReactNode;
}

const SLIDE_DURATION = 6800;

const SLIDES: Slide[] = [
  {
    id: 'steganography',
    step: '01 / 05',
    title: 'What steganography is',
    body: 'Encryption scrambles a message so outsiders cannot read it, yet they can still see a secret exists. Steganography hides the very existence of the message inside an ordinary photograph.',
    caption: 'Carrier image + hidden bit layer = one visually unchanged PNG',
    diagram: (
      <svg viewBox="0 0 360 260" width="100%" height="100%" role="img" aria-label="Layered acetate diagram showing a photograph carrying a hidden message layer">
        <defs>
          <linearGradient id="photoGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1b2a38" />
            <stop offset="100%" stopColor="#0e1620" />
          </linearGradient>
        </defs>
        {/* Bottom Carrier Layer */}
        <g className="diagram-float-b">
          <rect x="64" y="118" width="232" height="104" rx="10" fill="url(#photoGrad)" stroke="rgba(232,238,245,0.28)" strokeWidth="1.5" transform="skewX(-12) translate(22,0)" />
          <circle cx="132" cy="156" r="14" fill="rgba(255,181,71,0.55)" />
          <path d="M90 202 L145 154 L190 184 L235 142 L278 202 Z" fill="rgba(46,230,214,0.2)" stroke="rgba(46,230,214,0.45)" strokeWidth="1.2" />
          <text x="64" y="242" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono, monospace">Carrier photograph (visible)</text>
        </g>
        {/* Top Secret Layer */}
        <g className="diagram-float-a">
          <rect x="78" y="34" width="214" height="74" rx="10" fill="rgba(46,230,214,0.1)" stroke="#2ee6d6" strokeWidth="1.5" strokeDasharray="5 4" transform="skewX(-12) translate(16,0)" />
          <text x="112" y="68" fill="#2ee6d6" fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="600">01001000 01101001</text>
          <text x="112" y="88" fill="#e8eef5" fontSize="11" fontFamily="JetBrains Mono, monospace">Hidden payload ("Hi")</text>
        </g>
        {/* Connector dots */}
        <line x1="180" y1="108" x2="180" y2="132" stroke="#2ee6d6" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" />
      </svg>
    ),
  },
  {
    id: 'pixels',
    step: '02 / 05',
    title: 'How pixels store colour',
    body: 'Every pixel in an image contains three colour channels: red, green, and blue. Each channel stores an integer from 0 to 255 written as an 8-bit binary number.',
    caption: 'One pixel holds 24 bits of RGB colour data (3 channels × 8 bits)',
    diagram: (
      <svg viewBox="0 0 360 260" width="100%" height="100%" role="img" aria-label="Single pixel split into red, green, and blue 8-bit binary channels">
        {/* Swatch pixel */}
        <rect x="28" y="82" width="76" height="76" rx="12" fill="rgb(54,186,178)" stroke="rgba(232,238,245,0.45)" strokeWidth="1.5" />
        <text x="66" y="182" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono, monospace">1 Pixel</text>
        {/* Split lines */}
        <path d="M104 120 L134 62 M104 120 L134 120 M104 120 L134 178" stroke="rgba(232,238,245,0.28)" strokeWidth="1.5" />
        {/* R Channel */}
        <rect x="136" y="40" width="196" height="44" rx="8" fill="rgba(255,107,107,0.12)" stroke="rgba(255,107,107,0.45)" />
        <text x="150" y="66" fill="#ff9e9e" fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="600">R  00110110  (54)</text>
        {/* G Channel */}
        <rect x="136" y="98" width="196" height="44" rx="8" fill="rgba(46,230,214,0.12)" stroke="rgba(46,230,214,0.45)" />
        <text x="150" y="124" fill="#2ee6d6" fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="600">G  10111010  (186)</text>
        {/* B Channel */}
        <rect x="136" y="156" width="196" height="44" rx="8" fill="rgba(125,180,255,0.12)" stroke="rgba(125,180,255,0.45)" />
        <text x="150" y="182" fill="#9ec5ff" fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="600">B  10110010  (178)</text>
        <text x="180" y="232" textAnchor="middle" fill="#64748b" fontSize="11" fontFamily="JetBrains Mono, monospace">3 channels × 1 LSB = 3 hidden bits per pixel</text>
      </svg>
    ),
  },
  {
    id: 'lsb',
    step: '03 / 05',
    title: 'How the last bit holds data',
    body: 'Changing the leftmost bit shifts brightness by 128 — instantly visible. Changing the rightmost least significant bit shifts brightness by just 1 out of 255, completely invisible to human eyes.',
    caption: 'Bit 0 flips colour intensity by ±1/255 — mathematically exact, visually silent',
    diagram: (
      <svg viewBox="0 0 360 260" width="100%" height="100%" role="img" aria-label="8-bit byte bar highlighting bit 0 least significant bit flipping silently">
        <text x="180" y="46" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono, monospace">Most significant (128) → Least significant (1)</text>
        {/* 8 bit boxes */}
        {[1, 0, 1, 1, 1, 0, 1, 0].map((val, idx) => {
          const isLsb = idx === 7;
          const x = 32 + idx * 38;
          return (
            <g key={idx}>
              <rect
                x={x}
                y={72}
                width="32"
                height="48"
                rx="6"
                className={isLsb ? 'diagram-bit-flip' : undefined}
                fill={isLsb ? 'rgba(46,230,214,0.22)' : 'rgba(232,238,245,0.06)'}
                stroke={isLsb ? '#2ee6d6' : 'rgba(232,238,245,0.2)'}
                strokeWidth={isLsb ? 2 : 1}
              />
              <text
                x={x + 16}
                y={102}
                textAnchor="middle"
                fill={isLsb ? '#07090d' : '#e8eef5'}
                fontSize="16"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {val}
              </text>
              <text x={x + 16} y={138} textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {Math.pow(2, 7 - idx)}
              </text>
            </g>
          );
        })}
        {/* Side-by-side color swatches */}
        <rect x="64" y="168" width="96" height="44" rx="8" fill="rgb(54,186,178)" stroke="rgba(232,238,245,0.25)" />
        <text x="112" y="229" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono, monospace">Before: G=186</text>
        <text x="180" y="195" textAnchor="middle" fill="#2ee6d6" fontSize="16" fontFamily="JetBrains Mono, monospace">≈</text>
        <rect x="200" y="168" width="96" height="44" rx="8" fill="rgb(54,187,178)" stroke="#2ee6d6" strokeWidth="1.2" />
        <text x="248" y="229" textAnchor="middle" fill="#2ee6d6" fontSize="11" fontFamily="JetBrains Mono, monospace">After: G=187</text>
      </svg>
    ),
  },
  {
    id: 'password',
    step: '04 / 05',
    title: 'Adding a password',
    body: 'Without a password, anyone who inspects the least significant bits can read your text. PixelCipher uses Web Crypto PBKDF2 and AES-256-GCM to lock the payload before embedding it.',
    caption: '120,000 PBKDF2 rounds + random salt & IV + authenticated AES-256-GCM',
    diagram: (
      <svg viewBox="0 0 360 260" width="100%" height="100%" role="img" aria-label="Encryption flow from plaintext message through AES-256-GCM lock into randomized ciphertext bits">
        {/* Plaintext */}
        <rect x="24" y="76" width="90" height="84" rx="10" fill="rgba(232,238,245,0.06)" stroke="rgba(232,238,245,0.22)" />
        <text x="69" y="110" textAnchor="middle" fill="#e8eef5" fontSize="11" fontFamily="JetBrains Mono, monospace">"Meet at</text>
        <text x="69" y="128" textAnchor="middle" fill="#e8eef5" fontSize="11" fontFamily="JetBrains Mono, monospace">dusk"</text>
        <text x="69" y="182" textAnchor="middle" fill="#94a3b8" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Plaintext</text>

        <path d="M118 118 L138 118" stroke="#ffb547" strokeWidth="1.8" />

        {/* AES Lock */}
        <rect x="142" y="62" width="76" height="112" rx="12" fill="rgba(255,181,71,0.12)" stroke="#ffb547" strokeWidth="1.6" />
        <path d="M168 106 V96 a12 12 0 0 1 24 0 V106" fill="none" stroke="#ffb547" strokeWidth="2.2" />
        <rect x="160" y="106" width="40" height="30" rx="5" fill="#ffb547" />
        <circle cx="180" cy="121" r="4" fill="#161005" />
        <text x="180" y="156" textAnchor="middle" fill="#ffb547" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">AES-GCM</text>
        <text x="180" y="198" textAnchor="middle" fill="#ffb547" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Key + Salt</text>

        <path d="M222 118 L242 118" stroke="#2ee6d6" strokeWidth="1.8" />

        {/* Ciphertext noise */}
        <rect x="246" y="76" width="90" height="84" rx="10" fill="rgba(46,230,214,0.08)" stroke="#2ee6d6" strokeWidth="1.4" className="diagram-pulse" />
        <text x="291" y="108" textAnchor="middle" fill="#2ee6d6" fontSize="10.5" fontFamily="JetBrains Mono, monospace">9f a4 1c</text>
        <text x="291" y="126" textAnchor="middle" fill="#2ee6d6" fontSize="10.5" fontFamily="JetBrains Mono, monospace">7e 0b d8</text>
        <text x="291" y="144" textAnchor="middle" fill="#2ee6d6" fontSize="10.5" fontFamily="JetBrains Mono, monospace">33 f2 81</text>
        <text x="291" y="182" textAnchor="middle" fill="#94a3b8" fontSize="10.5" fontFamily="JetBrains Mono, monospace">Ciphertext</text>
      </svg>
    ),
  },
  {
    id: 'jpeg',
    step: '05 / 05',
    title: 'Why JPEG destroys messages',
    body: 'PNG preserves every single pixel value bit-for-bit. JPEG discards fine high-frequency detail during compression, scrambling the least significant bits and permanently erasing hidden text.',
    caption: 'Always export and share stego images as lossless PNG files',
    diagram: (
      <svg viewBox="0 0 360 260" width="100%" height="100%" role="img" aria-label="Comparison showing clean lossless PNG pixel grid versus corrupted JPEG compressed block grid">
        {/* Left: PNG */}
        <text x="92" y="42" textAnchor="middle" fill="#2ee6d6" fontSize="12" fontWeight="600" fontFamily="JetBrains Mono, monospace">PNG (Lossless)</text>
        <g transform="translate(36, 56)">
          {Array.from({ length: 16 }).map((_, i) => {
            const col = i % 4;
            const row = Math.floor(i / 4);
            return (
              <rect
                key={i}
                x={col * 28}
                y={row * 28}
                width="24"
                height="24"
                rx="4"
                fill={(i + row) % 2 === 0 ? 'rgba(46,230,214,0.22)' : 'rgba(46,230,214,0.09)'}
                stroke="rgba(46,230,214,0.5)"
                strokeWidth="1"
              />
            );
          })}
          <text x="54" y="138" textAnchor="middle" fill="#e8eef5" fontSize="11" fontFamily="JetBrains Mono, monospace">Bits intact: 100%</text>
        </g>

        {/* Divider */}
        <line x1="180" y1="36" x2="180" y2="212" stroke="rgba(232,238,245,0.14)" strokeDasharray="4 4" />

        {/* Right: JPEG */}
        <text x="268" y="42" textAnchor="middle" fill="#ffb547" fontSize="12" fontWeight="600" fontFamily="JetBrains Mono, monospace">JPEG (Lossy)</text>
        <g transform="translate(212, 56)">
          {Array.from({ length: 16 }).map((_, i) => {
            const col = i % 4;
            const row = Math.floor(i / 4);
            return (
              <rect
                key={i}
                x={col * 28}
                y={row * 28}
                width="24"
                height="24"
                rx="4"
                fill={i % 3 === 0 ? 'rgba(255,107,107,0.3)' : 'rgba(255,181,71,0.14)'}
                stroke={i % 3 === 0 ? '#ff6b6b' : 'rgba(255,181,71,0.4)'}
                strokeWidth="1"
              />
            );
          })}
          {/* Lossy block smear overlay */}
          <rect
            x="0"
            y="0"
            width="108"
            height="108"
            rx="6"
            fill="rgba(255,181,71,0.18)"
            stroke="#ffb547"
            strokeWidth="2"
            className="diagram-jpeg-fade"
          />
          <line x1="18" y1="18" x2="90" y2="90" stroke="#ff6b6b" strokeWidth="3" strokeLinecap="round" className="diagram-jpeg-fade" />
          <line x1="90" y1="18" x2="18" y2="90" stroke="#ff6b6b" strokeWidth="3" strokeLinecap="round" className="diagram-jpeg-fade" />
          <text x="54" y="138" textAnchor="middle" fill="#ffb547" fontSize="11" fontFamily="JetBrains Mono, monospace">LSBs overwritten</text>
        </g>
      </svg>
    ),
  },
];

export function HowItWorksSlideshow() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const pointerStartX = useRef<number | null>(null);

  const goTo = useCallback((index: number) => {
    setActiveIndex(((index % SLIDES.length) + SLIDES.length) % SLIDES.length);
  }, []);

  const next = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const prev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced && isPlaying) {
      setIsPlaying(false);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setActiveIndex((cur) => (cur + 1) % SLIDES.length);
    }, SLIDE_DURATION);
    return () => window.clearInterval(id);
  }, [isPlaying, activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
    } else if (e.key === ' ') {
      e.preventDefault();
      setIsPlaying((p) => !p);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerStartX.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (pointerStartX.current === null) return;
    const delta = e.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(delta) > 48) {
      if (delta < 0) next();
      else prev();
    }
  };

  const current = SLIDES[activeIndex];

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="How PixelCipher works"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <ScrambleHeading text="Inside the pixel" className="text-3xl md:text-4xl font-bold m-0" />
          <p className="text-sm md:text-base mt-2 mb-0" style={{ color: 'var(--text-muted)', maxWidth: '58ch' }}>
            Five short visual guides explaining how hidden messages live inside colour bits—and why lossless PNG keeps them intact.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
            title={isPlaying ? 'Pause auto-play' : 'Resume auto-play'}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={prev}
            aria-label="Previous slide"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={next}
            aria-label="Next slide"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div
        className="glass-panel slideshow-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <div key={current.id} className="slide-layer">
          <div className="font-mono-data text-xs mb-3" style={{ color: 'var(--teal)' }}>
            {current.step}
          </div>
          <h3 className="text-2xl md:text-3xl font-bold mt-0 mb-4" style={{ color: 'var(--text)' }}>
            {current.title}
          </h3>
          <p className="text-base leading-relaxed mt-0 mb-6" style={{ color: 'var(--text-muted)', maxWidth: '46ch' }}>
            {current.body}
          </p>
          <p className="font-mono-data text-xs m-0" style={{ color: 'var(--text-subtle)' }}>
            {current.caption}
          </p>
        </div>

        <div key={`diag-${current.id}`} className="slide-diagram-box slide-layer">
          {current.diagram}
        </div>
      </div>

      {/* Progress bar & dot controls */}
      <div className="mt-5 flex flex-col gap-3">
        <div className="slide-progress-track" aria-hidden="true">
          <div
            key={`${activeIndex}-${isPlaying}`}
            className="slide-progress-fill"
            style={{
              animationDuration: `${SLIDE_DURATION}ms`,
              animationPlayState: isPlaying ? 'running' : 'paused',
              transform: isPlaying ? undefined : 'scaleX(1)',
            }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2" role="tablist" aria-label="Slide selector">
            {SLIDES.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Slide ${idx + 1}: ${slide.title}`}
                className="slide-dot"
                data-active={idx === activeIndex ? 'true' : 'false'}
                onClick={() => goTo(idx)}
              />
            ))}
          </div>
          <span className="font-mono-data text-xs" style={{ color: 'var(--text-subtle)' }}>
            Swipe or use arrow keys
          </span>
        </div>
      </div>
    </div>
  );
}
