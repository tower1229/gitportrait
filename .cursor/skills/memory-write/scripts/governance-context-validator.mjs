const ALLOWED_MERGE_KINDS = new Set(["subject_expansion", "scope_expansion"]);

function isPlainObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate merge kind used by governance events.
 * Empty/undefined is allowed to keep backward compatibility.
 */
export function validateMergeKind(mergeKind) {
  if (mergeKind == null || mergeKind === "") {
    return { ok: true, value: null };
  }
  if (typeof mergeKind !== "string") {
    return { ok: false, reason: "merge_kind must be string" };
  }
  if (!ALLOWED_MERGE_KINDS.has(mergeKind)) {
    return {
      ok: false,
      reason: `merge_kind must be one of: ${[...ALLOWED_MERGE_KINDS].join(", ")}`,
    };
  }
  return { ok: true, value: mergeKind };
}

/**
 * Normalize governance context payload.
 * Undefined/null is accepted; otherwise it must be a plain object.
 */
export function normalizeGovernanceContext(governanceContext, _event = "") {
  if (governanceContext == null) {
    return { ok: true, value: null };
  }
  if (!isPlainObject(governanceContext)) {
    return { ok: false, reason: "governance_context must be object" };
  }

  // Keep raw shape for forward compatibility; only strip undefined fields.
  const normalized = {};
  for (const [key, value] of Object.entries(governanceContext)) {
    if (value !== undefined) normalized[key] = value;
  }
  return { ok: true, value: normalized };
}
