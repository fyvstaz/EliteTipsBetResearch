function comparable(value) {
  const copy = { ...value };
  delete copy.retrieved_at;
  delete copy.last_seen_at;
  return JSON.stringify(copy);
}

// Preserve the first-seen timestamp for unchanged records, but keep the
// current retrieval's last_seen_at so freshness metadata reflects reality.
export function mergeSnapshotRecord(prior, current) {
  if (!prior || comparable(prior) !== comparable(current)) return current;
  return { ...current, retrieved_at: prior.retrieved_at ?? current.retrieved_at };
}
