export function headersToObject(headers) {
  const out = {};
  if (!headers || typeof headers.forEach !== "function") return out;
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export function parseJsonText(text) {
  const raw = String(text ?? "");
  const trimmed = raw.trim();
  if (!trimmed) return { json: null, isJson: false };
  try {
    return { json: JSON.parse(trimmed), isJson: true };
  } catch {
    return { json: null, isJson: false };
  }
}

export function isHtmlDocument(text) {
  return /<!doctype|<html|<head|<body|<title|<meta[\s/>]/i.test(String(text || "").slice(0, 8000));
}

export async function readHttpResponse(res) {
  const text = await res.text();
  const parsed = parseJsonText(text);
  return {
    status: res.status,
    ok: res.ok,
    headers: headersToObject(res.headers),
    preview: text.slice(0, 200),
    text,
    json: parsed.json,
    isJson: parsed.isJson,
    isHtml: isHtmlDocument(text),
  };
}

export function debugView(read) {
  return {
    status: read?.status ?? 0,
    headers: read?.headers || {},
    preview: String(read?.preview || "").slice(0, 200),
  };
}
