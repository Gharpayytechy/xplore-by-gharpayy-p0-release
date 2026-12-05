import furnishedBedroom from "@/assets/hero/furnished-bedroom.webp";
import modernApartment from "@/assets/hero/modern-apartment.webp";
import studioLiving from "@/assets/hero/studio-living.webp";
import colivingSpace from "@/assets/hero/coliving-space.webp";

/**
 * Illustrative homepage hero backgrounds. These are licensed stock photographs,
 * not Gharpayy properties: never pair them with property names or facts.
 * All files are 1920×1080 WebP crops stored locally (no hotlinking).
 */
export type HeroSlide = {
  id: string;
  src: string;
  /** Describes the scene only; the images are decorative backgrounds. */
  description: string;
  credit: string;
  sourceUrl: string;
  license: "Unsplash License";
  retrieved: string;
};

export const heroSlides: readonly HeroSlide[] = [
  {
    id: "furnished-bedroom",
    src: furnishedBedroom,
    description: "Bright, modern furnished bedroom with large windows",
    credit: "Aalo Lens",
    sourceUrl: "https://unsplash.com/photos/IMEXRkPK6q0",
    license: "Unsplash License",
    retrieved: "2026-12-05",
  },
  {
    id: "modern-apartment",
    src: modernApartment,
    description: "Sunlit apartment living room with sofa and work desk",
    credit: "Med Badr Chemmaoui",
    sourceUrl: "https://unsplash.com/photos/xtDpXi_a-YQ",
    license: "Unsplash License",
    retrieved: "2026-12-05",
  },
  {
    id: "studio-living",
    src: studioLiving,
    description: "Furnished studio with bed, desk and city view",
    credit: "Marc Wieland",
    sourceUrl: "https://unsplash.com/photos/f_mWO1Spf4w",
    license: "Unsplash License",
    retrieved: "2026-12-05",
  },
  {
    id: "coliving-space",
    src: colivingSpace,
    description: "Shared lounge and dining area with string lights",
    credit: "T (Unsplash)",
    sourceUrl: "https://unsplash.com/photos/zUu9ph989LE",
    license: "Unsplash License",
    retrieved: "2026-12-05",
  },
];

export const HERO_SLIDE_INTERVAL_MS = 3000;
