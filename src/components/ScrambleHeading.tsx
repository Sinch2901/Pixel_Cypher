import { useEffect, useRef, useState } from 'react';

const GLYPHS = '01#%&*+=-:/?<>[]';

interface ScrambleHeadingProps {
  text: string;
  as?: 'h2' | 'h3';
  className?: string;
}

export function ScrambleHeading({ text, as = 'h2', className = '' }: ScrambleHeadingProps) {
  const [display, setDisplay] = useState(text);
  const elRef = useRef<HTMLHeadingElement | null>(null);
  const hasPlayedRef = useRef(false);

  useEffect(() => {
    const node = elRef.current;
    if (!node) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(text);
      return;
    }

    let rafId: number | null = null;

    const runScramble = () => {
      if (hasPlayedRef.current) return;
      hasPlayedRef.current = true;

      const duration = 680;
      const start = performance.now();

      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        const revealed = Math.floor(progress * text.length);

        let next = '';
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (ch === ' ' || i < revealed) {
            next += ch;
          } else {
            next += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          }
        }
        setDisplay(next);

        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          setDisplay(text);
        }
      };

      rafId = requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          runScramble();
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [text]);

  const Tag = as;
  return (
    <Tag ref={elRef} className={className} aria-label={text}>
      {display}
    </Tag>
  );
}
