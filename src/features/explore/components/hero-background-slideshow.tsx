import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { HERO_SLIDE_INTERVAL_MS, type HeroSlide } from "../data/hero-slides";

type Props = {
  slides: readonly HeroSlide[];
  intervalMs?: number;
};

/**
 * Crossfading background layer for a hero. Every slide stays mounted so the
 * browser loads them ahead of time, and autoplay only advances to a slide whose
 * image has finished loading, so a transition never shows a blank frame.
 * Server and first client render are identical (slide 0, playing); motion
 * preferences and tab visibility are read only after mount.
 */
export function HeroBackgroundSlideshow({ slides, intervalMs = HERO_SLIDE_INTERVAL_MS }: Props) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [loaded, setLoaded] = useState<readonly boolean[]>(() => slides.map(() => false));
  const imageRefs = useRef<(HTMLImageElement | null)[]>([]);

  const markLoaded = (index: number) =>
    setLoaded((current) =>
      current[index] ? current : current.map((value, i) => (i === index ? true : value)),
    );

  // Images can finish loading from the server-rendered HTML before hydration
  // attaches onLoad, so pick those up from the DOM once mounted.
  useEffect(() => {
    imageRefs.current.forEach((img, index) => {
      if (img?.complete && img.naturalWidth > 0) markLoaded(index);
    });
  }, []);

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const sync = () => {
      setReducedMotion(query.matches);
      if (query.matches) setPlaying(false);
    };
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const sync = () => setTabHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const next = (active + 1) % slides.length;
  const nextReady = loaded[next] ?? false;

  // Re-armed on every slide change, so a manual pick gets a full interval.
  // If the next image is still loading, wait; the effect re-runs once it loads.
  useEffect(() => {
    if (!playing || tabHidden || slides.length < 2 || !nextReady) return;
    const timer = window.setTimeout(
      () => setActive((current) => (current + 1) % slides.length),
      intervalMs,
    );
    return () => window.clearTimeout(timer);
  }, [active, playing, tabHidden, slides.length, intervalMs, nextReady]);

  return (
    <>
      <div
        className={`hero-slides${reducedMotion ? " hero-slides--still" : ""}`}
        aria-hidden="true"
      >
        {slides.map((slide, index) => (
          <img
            key={slide.id}
            ref={(img) => {
              imageRefs.current[index] = img;
            }}
            onLoad={() => markLoaded(index)}
            src={slide.src}
            alt=""
            width={1920}
            height={1080}
            decoding="async"
            loading="eager"
            fetchPriority={index === 0 ? "high" : "low"}
            className={index === active ? "is-active" : undefined}
            data-testid="hero-slide"
          />
        ))}
      </div>
      {slides.length > 1 && (
        <div className="hero-slide-controls" role="group" aria-label="Background images">
          <button
            type="button"
            className="hero-slide-toggle"
            onClick={() => setPlaying((value) => !value)}
            aria-label={playing ? "Pause background slideshow" : "Play background slideshow"}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              className="hero-slide-dot"
              onClick={() => setActive(index)}
              aria-label={`Show image ${index + 1} of ${slides.length}: ${slide.description}`}
              aria-current={index === active ? "true" : undefined}
            />
          ))}
        </div>
      )}
    </>
  );
}
