export const ALLOWED_UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTENSIONS: Record<string, Set<string>> = {
  "image/jpeg": new Set(["jpg", "jpeg"]),
  "image/png": new Set(["png"]),
  "image/webp": new Set(["webp"]),
  "image/gif": new Set(["gif"]),
};

export type UploadValidationResult = { ok: true } | { ok: false; reason: string; status: number };

export function validateUploadInput(input: {
  contentType: string;
  fileName: string;
  size: number;
}): UploadValidationResult {
  if (!ALLOWED_UPLOAD_TYPES.has(input.contentType)) {
    return { ok: false, reason: "Unsupported file type.", status: 415 };
  }
  if (input.size <= 0 || input.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large.", status: 413 };
  }
  const ext = input.fileName.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_UPLOAD_EXTENSIONS[input.contentType]?.has(ext)) {
    return { ok: false, reason: "File extension does not match content type.", status: 415 };
  }
  return { ok: true };
}