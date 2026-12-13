type ChallengeDraft = { email: string; started: number; tab?: "register" | "signin"; reset?: boolean };
export function readChallengeDraft(key: string): ChallengeDraft | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const draft = JSON.parse(sessionStorage.getItem(key) || "null");
    if (draft && typeof draft.email === "string" && typeof draft.started === "number" &&
        draft.started <= Date.now() && Date.now() - draft.started < 600000) {
      return { email: draft.email, started: draft.started,
        tab: draft.tab === "register" ? "register" : "signin", reset: draft.reset === true };
    }
    sessionStorage.removeItem(key);
  } catch { /* Recovery metadata is optional; credentials are never persisted. */ }
  return null;
}
