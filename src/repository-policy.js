const PRIVATE_MEDIA_PATTERN =
  /\.(?:png|jpe?g|webp|gif|bmp|tiff?|mp4|webm|mov|mkv)$/i;
const PRIVATE_CONFIGURATION_PATTERN =
  /(?:^|\/)(?:\.env(?:\..+)?|secrets?\.json|[^/]+\.local\.json|[^/]+\.private\.json|[^/]+\.(?:sqlite3?|db))$/i;
const ABSOLUTE_WINDOWS_PATH_PATTERN = /(?:^|[\s"'`(])[a-z]:[\\/]/i;
const ABSOLUTE_USER_PATH_PATTERN = /(?:^|[\s"'`(])\/(?:home|Users)\/[^/\s]+/;
const LOCAL_ENDPOINT_PATTERN =
  /https?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?::\d+)?(?:[/?#\s]|$)/i;
const TOKEN_PATTERNS = [
  /\bghp_[A-Za-z0-9]{30,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*["'][^"']{12,}["']/i,
];

export function inspectRepositoryEntry(file, content) {
  const normalizedFile = String(file).replaceAll('\\', '/');
  if (PRIVATE_CONFIGURATION_PATTERN.test(normalizedFile)) {
    return [{ code: 'PRIVATE_CONFIGURATION_FILE', file: normalizedFile }];
  }
  if (PRIVATE_MEDIA_PATTERN.test(normalizedFile)) {
    return [{ code: 'PRIVATE_MEDIA_FILE', file: normalizedFile }];
  }

  const text = String(content ?? '');
  const issues = [];
  if (
    ABSOLUTE_WINDOWS_PATH_PATTERN.test(text) ||
    ABSOLUTE_USER_PATH_PATTERN.test(text)
  ) {
    issues.push({ code: 'ABSOLUTE_LOCAL_PATH', file: normalizedFile });
  }
  if (LOCAL_ENDPOINT_PATTERN.test(text)) {
    issues.push({ code: 'LOCAL_ENDPOINT', file: normalizedFile });
  }
  if (TOKEN_PATTERNS.some((pattern) => pattern.test(text))) {
    issues.push({ code: 'TOKEN_LIKE_SECRET', file: normalizedFile });
  }
  return issues;
}
