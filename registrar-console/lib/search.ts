"use client";

import { useDeferredValue, useMemo } from "react";

/**
 * Fast client-side search.
 *
 * - Builds a lowercase, accent-free search index once per item list
 *   (not on every keystroke).
 * - Multi-word queries: every word must match somewhere in the item
 *   ("comp soc" finds "Computer Science Society"), in any order and across
 *   any of the indexed fields. Acronyms work too ("css").
 * - Incremental narrowing: when the user keeps typing (the new query
 *   extends the previous one), only the previous matches are re-checked
 *   instead of the whole list.
 * - useDeferredValue keeps the input responsive while results update.
 *
 * Pass a `fields` function defined at module level (stable reference) so
 * the index is only rebuilt when the items change.
 */

export function normalizeText(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(q: string): string[] {
  const n = normalizeText(q);
  return n ? Array.from(new Set(n.split(" "))) : [];
}

interface IndexEntry<T> {
  item: T;
  hay: string;
  initials: string;
}

function matches(e: { hay: string; initials: string }, words: string[]): boolean {
  for (const w of words) {
    if (e.hay.includes(w)) continue;
    if (w.length > 1 && e.initials.includes(w)) continue;
    return false;
  }
  return true;
}

function buildIndex<T>(items: T[], fields: (item: T) => unknown[]): IndexEntry<T>[] {
  return items.map((item) => {
    const parts = fields(item).map(normalizeText).filter(Boolean);
    const initials = parts
      .map((f) =>
        f
          .split(/[^a-z0-9]+/)
          .filter(Boolean)
          .map((w) => w[0])
          .join("")
      )
      .join(" ");
    return { item, hay: parts.join(" | "), initials };
  });
}

// Last query + hits per index, kept outside React so narrowing survives renders.
const lastHits = new WeakMap<object, { key: string; hits: IndexEntry<unknown>[] }>();

export function searchIndex<T>(index: IndexEntry<T>[], query: string): T[] {
  const words = tokenize(query);
  const key = words.join(" ");
  if (!words.length) {
    lastHits.delete(index);
    return index.map((e) => e.item);
  }
  const prev = lastHits.get(index) as { key: string; hits: IndexEntry<T>[] } | undefined;
  const pool = prev && key.startsWith(prev.key) ? prev.hits : index;
  const hits = pool.filter((e) => matches(e, words));
  lastHits.set(index, { key, hits: hits as IndexEntry<unknown>[] });
  return hits.map((e) => e.item);
}

export function useFastSearch<T>(
  items: T[],
  fields: (item: T) => unknown[],
  query: string
): { results: T[]; isSearching: boolean } {
  const deferred = useDeferredValue(query);
  const index = useMemo(() => buildIndex(items, fields), [items, fields]);
  const results = useMemo(() => searchIndex(index, deferred), [index, deferred]);
  return { results, isSearching: deferred !== query };
}
