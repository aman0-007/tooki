/** localStorage that never throws: it is unavailable in some private modes and embedded views. */
export const storage = {
  get(k: string): string | null {
    try { return localStorage.getItem(k) } catch { return null }
  },
  set(k: string, v: string) {
    try { localStorage.setItem(k, v) } catch { /* keep the choice for this page only */ }
  },
}
