import { ArrowDown, Play } from 'lucide-react';
import { AppDemoVideo } from './components/AppDemoVideo';
import { HowItWorksSlideshow } from './components/HowItWorksSlideshow';
import { PixelTitleCanvas } from './components/PixelTitleCanvas';
import { RevealSection } from './components/RevealSection';
import { ScrambleHeading } from './components/ScrambleHeading';
import { StudioWorkspace } from './components/StudioWorkspace';

export default function App() {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean 3-zone top navigation bar */}
      <header className="site-header">
        <div className="container-shell site-header-inner">
          <a href="#top" className="brand-wordmark">
            PixelCipher
          </a>

          <nav className="header-nav" aria-label="Primary navigation">
            <a href="#demo" className="header-nav-link">
              Demo
            </a>
            <a href="#studio" className="header-nav-link">
              Studio
            </a>
            <a href="#how-it-works" className="header-nav-link">
              How it works
            </a>
            <a href="#security" className="header-nav-link">
              Security
            </a>
          </nav>

          <a href="#studio" className="btn btn-ghost btn-sm">
            Open studio
          </a>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero with pixel scatter & reassemble canvas title */}
        <section className="hero-section">
          <div className="container-shell">
            <PixelTitleCanvas />

            <p className="hero-lead">
              Conceal plain or AES-256-GCM encrypted messages inside the least significant bits of
              lossless PNG photographs. Every pixel is read and written directly inside your browser.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <a href="#studio" className="btn btn-primary">
                <span>Hide a message</span>
                <ArrowDown size={15} />
              </a>
              <a href="#demo" className="btn btn-ghost">
                <Play size={14} />
                <span>Watch demo</span>
              </a>
            </div>

            <div className="meta-line mt-8">
              <span>Zero server uploads</span>
              <span className="meta-sep" aria-hidden="true">·</span>
              <span>Web Crypto AES-256-GCM</span>
              <span className="meta-sep" aria-hidden="true">·</span>
              <span>Lossless PNG output</span>
            </div>
          </div>
        </section>

        {/* Playable App Demo Video */}
        <RevealSection id="demo" className="demo-section">
          <div className="container-shell">
            <AppDemoVideo />
          </div>
        </RevealSection>

        {/* Main Interactive Darkroom Studio */}
        <RevealSection id="studio" className="studio-section">
          <div className="container-shell">
            <StudioWorkspace />
          </div>
        </RevealSection>

        {/* 5-Slide Interactive Educational Slideshow */}
        <RevealSection id="how-it-works" className="slideshow-section">
          <div className="container-shell">
            <HowItWorksSlideshow />
          </div>
        </RevealSection>

        {/* Editorial Security Principles */}
        <RevealSection id="security" className="py-20">
          <div className="container-shell">
            <ScrambleHeading text="Built for quiet privacy" className="text-3xl md:text-4xl font-bold m-0 mb-3" />
            <p className="text-sm md:text-base mt-0 mb-10" style={{ color: 'var(--text-muted)', maxWidth: '58ch' }}>
              No accounts, no cloud processing, and no AI rewriting. Just deterministic bit math and native browser cryptography.
            </p>

            <div className="principles-grid">
              <article className="principle-item">
                <span className="principle-num">01</span>
                <h3>Strictly in-browser canvas</h3>
                <p>
                  Images never leave your device. Reading pixels, flipping least significant bits, and exporting your finished PNG all run locally inside an HTML5 canvas.
                </p>
              </article>

              <article className="principle-item">
                <span className="principle-num">02</span>
                <h3>Authenticated encryption</h3>
                <p>
                  Adding a password derives a 256-bit key with PBKDF2 (120,000 SHA-256 rounds) and seals your message with AES-GCM. Wrong passwords fail loudly instead of leaking garbage text.
                </p>
              </article>

              <article className="principle-item">
                <span className="principle-num">03</span>
                <h3>Lossless PNG discipline</h3>
                <p>
                  PixelCipher only downloads PNG files because JPEG compression discards the exact least significant bit plane where your hidden message lives.
                </p>
              </article>
            </div>
          </div>
        </RevealSection>
      </main>

      <footer className="site-footer">
        <div className="container-shell flex flex-wrap items-center justify-between gap-4">
          <span className="font-display font-semibold" style={{ color: 'var(--text-muted)' }}>
            PixelCipher
          </span>
          <span>Client-side LSB steganography &amp; Web Crypto</span>
        </div>
      </footer>
    </div>
  );
}
