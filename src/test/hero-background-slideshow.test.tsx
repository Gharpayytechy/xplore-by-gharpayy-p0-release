import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroBackgroundSlideshow } from "@/features/explore/components/hero-background-slideshow";
import { heroSlides, type HeroSlide } from "@/features/explore/data/hero-slides";

const slides: HeroSlide[] = ["a", "b", "c", "d"].map((id) => ({
  id,
  src: `/${id}.webp`,
  description: `Slide ${id}`,
  credit: "Test",
  sourceUrl: "https://example.test",
  license: "Unsplash License",
  retrieved: "2026-12-05",
}));

const activeIndex = () =>
  screen.getAllByTestId("hero-slide").findIndex((img) => img.classList.contains("is-active"));

/** jsdom never loads images, so simulate every slide finishing. */
function renderLoaded() {
  const result = render(<HeroBackgroundSlideshow slides={slides} />);
  screen.getAllByTestId("hero-slide").forEach((img) => fireEvent.load(img));
  return result;
}

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  );
}

describe("HeroBackgroundSlideshow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps every slide mounted, prioritising the first", () => {
    render(<HeroBackgroundSlideshow slides={slides} />);
    const imgs = screen.getAllByTestId("hero-slide");
    expect(imgs).toHaveLength(4);
    expect(imgs[0]).toHaveAttribute("fetchpriority", "high");
    expect(activeIndex()).toBe(0);
  });

  it("advances every 3 seconds and loops", () => {
    renderLoaded();
    for (const expected of [1, 2, 3, 0]) {
      act(() => vi.advanceTimersByTime(3000));
      expect(activeIndex()).toBe(expected);
    }
  });

  it("lets a dot select a slide and restarts the interval", () => {
    renderLoaded();
    act(() => vi.advanceTimersByTime(2000));
    fireEvent.click(screen.getByRole("button", { name: /show image 3 of 4/i }));
    expect(activeIndex()).toBe(2);
    expect(screen.getByRole("button", { name: /show image 3 of 4/i })).toHaveAttribute(
      "aria-current",
      "true",
    );
    act(() => vi.advanceTimersByTime(2000));
    expect(activeIndex()).toBe(2);
    act(() => vi.advanceTimersByTime(1000));
    expect(activeIndex()).toBe(3);
  });

  it("pauses and resumes", () => {
    renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: /pause background slideshow/i }));
    act(() => vi.advanceTimersByTime(20000));
    expect(activeIndex()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /play background slideshow/i }));
    act(() => vi.advanceTimersByTime(3000));
    expect(activeIndex()).toBe(1);
  });

  it("does not advance while the tab is hidden", () => {
    renderLoaded();
    const spy = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => vi.advanceTimersByTime(20000));
    expect(activeIndex()).toBe(0);
    spy.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => vi.advanceTimersByTime(3000));
    expect(activeIndex()).toBe(1);
    spy.mockRestore();
  });

  it("starts paused when reduced motion is preferred", () => {
    mockReducedMotion(true);
    render(<HeroBackgroundSlideshow slides={slides} />);
    act(() => vi.advanceTimersByTime(20000));
    expect(activeIndex()).toBe(0);
    expect(screen.getByRole("button", { name: /play background slideshow/i })).toBeInTheDocument();
  });

  it("waits for the next image to load before advancing", () => {
    render(<HeroBackgroundSlideshow slides={slides} />);
    act(() => vi.advanceTimersByTime(9000));
    expect(activeIndex()).toBe(0);
    fireEvent.load(screen.getAllByTestId("hero-slide")[1]!);
    act(() => vi.advanceTimersByTime(3000));
    expect(activeIndex()).toBe(1);
  });

  it("clears its timer on unmount", () => {
    const { unmount } = render(<HeroBackgroundSlideshow slides={slides} />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ships four distinct, licensed local hero images", () => {
    expect(heroSlides.map((slide) => slide.id)).toEqual([
      "furnished-bedroom",
      "modern-apartment",
      "studio-living",
      "coliving-space",
    ]);
    expect(new Set(heroSlides.map((slide) => slide.src)).size).toBe(4);
    for (const slide of heroSlides) {
      expect(slide.src).not.toMatch(/^https?:/);
      expect(slide.sourceUrl).toMatch(/^https:\/\/unsplash\.com\/photos\//);
    }
  });
});
