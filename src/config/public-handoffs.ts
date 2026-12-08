export const retrievedAt = "2026-12-04";

export const officialBookingUrl = "https://cal.com/gharpayy.com/stay";

export const officialContactNumber = "+918307396042";

export const officialContactUrl = "https://wa.me/918307396042?text=";

export const listingOrigin = "https://id-preview--a089512d-1ddf-43cd-a0a2-5bea92218334.lovable.app";

export function canonicalListingUrl(id: string) {
  return `${listingOrigin}/explore/stay/${encodeURIComponent(id)}`;
}

export function cleanPropertyLink(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

export const officialContactSource = { url: "https://gharpayy.com/", retrievedAt };
