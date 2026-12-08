export const OUTPUT_STRING_MAX_CHARS = 512;
export const ENVELOPE_MAX_BYTES = 64 * 1024;

const REDACTED_SECRET = "[redacted-secret]";
const REDACTED_PATH = "[redacted-path]";
const PRIVATE_KEY_RE = new RegExp(
  `${"-----"}${"BEGIN"} [A-Z ]*PRIVATE KEY${"-----"}[\\s\\S]*?${"-----"}${"END"} [A-Z ]*PRIVATE KEY${"-----"}`,
  "g",
);

function clipUnicode(value, maxChars = OUTPUT_STRING_MAX_CHARS) {
  const chars = Array.from(value);
  if (chars.length <= maxChars) return value;
  return chars.slice(0, maxChars).join("");
}

function redactKnownCredentialPatterns(text) {
  return text
    .replace(PRIVATE_KEY_RE, REDACTED_SECRET)
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{8,}\b/g, REDACTED_SECRET)
    .replace(/\bgithub_pat_[A-Za-z0-9_]{8,}\b/g, REDACTED_SECRET)
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, REDACTED_SECRET)
    .replace(/\bAKIA[0-9A-Z]{12,20}\b/g, REDACTED_SECRET)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, `Bearer ${REDACTED_SECRET}`)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${REDACTED_SECRET}@`);
}

function redactCredentialKeyValues(text) {
  let out = text.replace(
    /\b(authorization["']?\s*[:=]\s*)(["']?)(?:basic\s+|bearer\s+)?[^\s,;"'`]+/gi,
    (_match, key, quote) => `${key}${quote}${REDACTED_SECRET}`,
  );
  const keyPattern = String.raw`(?:api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|token|password|passwd|secret|client[-_ ]?secret|cookie)`;
  out = out.replace(
    new RegExp(String.raw`\b((?:${keyPattern})["']?\s*[:=]\s*)"(?:\\.|[^"\\])*"`, "gi"),
    (_match, key) => `${key}"${REDACTED_SECRET}"`,
  );
  out = out.replace(
    new RegExp(String.raw`\b((?:${keyPattern})["']?\s*[:=]\s*)'(?:\\.|[^'\\])*'`, "gi"),
    (_match, key) => `${key}'${REDACTED_SECRET}'`,
  );
  out = out.replace(
    new RegExp(String.raw`\b((?:${keyPattern})["']?\s*[:=]\s*)(["']?)[^\s,;"'` + "`" + String.raw`]+`, "gi"),
    (_match, key, quote) => `${key}${quote}${REDACTED_SECRET}`,
  );
  out = out.replace(
    /\b([A-Z][A-Z0-9_]{2,})=([^\s,;"'`]+)/g,
    (_match, key) => `${key}=${REDACTED_SECRET}`,
  );
  return out;
}

function canonicalPathKey(value) {
  let out = value.replaceAll("/", "\\");
  while (out.length > 3 && out.endsWith("\\")) out = out.slice(0, -1);
  return out.toLowerCase();
}

function relativeWorkspacePath(match, workspaceRoot) {
  const cleanWorkspace = canonicalPathKey(workspaceRoot);
  const cleanMatch = canonicalPathKey(match);
  if (cleanMatch === cleanWorkspace) return ".";
  const prefix = cleanWorkspace.endsWith("\\")
    ? cleanWorkspace
    : `${cleanWorkspace}\\`;
  if (!cleanMatch.startsWith(prefix)) return null;
  const relative = match.slice(prefix.length);
  return `./${relative.replaceAll("\\", "/")}`;
}

function splitTrailingPathPunctuation(match) {
  let end = match.length;
  while (end > 0 && /[.,;:!?)\]}"']/.test(match[end - 1])) end--;
  return [match.slice(0, end), match.slice(end)];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceWorkspaceRootPaths(text, workspaceRoot) {
  const variants = new Set([
    workspaceRoot,
    workspaceRoot.replaceAll("\\", "/"),
    workspaceRoot.replaceAll("/", "\\"),
  ]);
  let out = text;
  for (const variant of variants) {
    if (variant.length === 0) continue;
    const pattern = new RegExp(`${escapeRegExp(variant)}([\\/][^\\s"'<>|]+)`, "gi");
    out = out.replace(pattern, (_match, suffix) => {
      if (typeof suffix !== "string" || suffix.length <= 1) return ".";
      return `.${suffix.replaceAll("\\", "/")}`;
    });
  }
  return out;
}

function redactAbsolutePaths(text, workspaceRoot) {
  if (typeof workspaceRoot !== "string" || workspaceRoot.length === 0) {
    return text.replace(/\b[A-Za-z]:[\\/][^\s"'<>|]*/g, REDACTED_PATH);
  }
  const withWorkspaceRelative = replaceWorkspaceRootPaths(text, workspaceRoot);
  const pattern = /(?:\b[A-Za-z]:[\\/][^\s"'<>|]*|\\\\[^\s"'<>|]+|(?<![A-Za-z0-9:/])\/[^\s"'<>|]+)/g;
  return withWorkspaceRelative.replace(pattern, (match) => {
    const [pathPart, suffix] = splitTrailingPathPunctuation(match);
    if (pathPart.length === 0) return match;
    const relative = relativeWorkspacePath(pathPart, workspaceRoot);
    return `${relative ?? REDACTED_PATH}${suffix}`;
  });
}

export function redactText(value, { workspaceRoot, maxChars = OUTPUT_STRING_MAX_CHARS } = {}) {
  if (typeof value !== "string") return value;
  let text = redactKnownCredentialPatterns(value);
  text = redactCredentialKeyValues(text);
  text = redactAbsolutePaths(text, workspaceRoot);
  return clipUnicode(text, maxChars);
}

export function sanitizeOutput(value, options = {}) {
  if (typeof value === "string") return redactText(value, options);
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    return "[redacted-nonstring]";
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeOutput(entry, options));
  }
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = sanitizeOutput(entry, options);
    }
    return out;
  }
  return value;
}

function envelopeBytes(envelope) {
  return Buffer.byteLength(JSON.stringify(envelope), "utf8");
}

export function finalizeEnvelope(envelope, options = {}) {
  const out = sanitizeOutput(envelope, options);
  if (envelopeBytes(out) <= ENVELOPE_MAX_BYTES) return out;

  out.complete = false;
  if (!out.warnings.includes("output-json-cap")) {
    out.warnings.push("output-json-cap");
  }
  while (
    envelopeBytes(out) > ENVELOPE_MAX_BYTES &&
    Array.isArray(out.data?.items) &&
    out.data.items.length > 0
  ) {
    out.data.items.pop();
  }
  return out;
}
