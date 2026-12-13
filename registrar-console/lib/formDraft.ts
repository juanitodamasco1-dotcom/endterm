const privateField = /password|passwd|token|secret|otp|code|email|phone|photo|upload|description/i;
export function readFormDraft(key: string, fields: readonly string[]): Record<string, string> | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (!saved || typeof saved.time !== "number" || Date.now() - saved.time > 86400000) return null;
    return Object.fromEntries(fields.filter(field => !privateField.test(field) && typeof saved.values?.[field] === "string")
      .map(field => [field, saved.values[field]]));
  } catch { return null; }
}
export function saveFormDraft(key: string, values: Record<string, string> | null) {
  try {
    if (values) sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), values: Object.fromEntries(Object.entries(values).filter(([field]) => !privateField.test(field))) }));
    else sessionStorage.removeItem(key);
  } catch { /* Never block form use when storage is unavailable. */ }
}
