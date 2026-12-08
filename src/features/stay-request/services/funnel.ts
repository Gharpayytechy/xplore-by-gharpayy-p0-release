/** Local-only funnel markers. Nothing is sent to a server or CRM. */
export type FunnelMarker = "form_start" | "form_valid" | "whatsapp_click";

export function markFunnel(marker: FunnelMarker) {
  try {
    const key = "xplore-stay-request-markers-v1";
    const list = JSON.parse(sessionStorage.getItem(key) ?? "[]") as unknown[];
    sessionStorage.setItem(
      key,
      JSON.stringify([...list, { marker, at: new Date().toISOString() }].slice(-50)),
    );
  } catch {
    /* storage unavailable */
  }
}
