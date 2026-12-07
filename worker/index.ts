import { connect } from "cloudflare:sockets";

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  JPESA_API_KEY?: string;
  JPESA_API_URL?: string;
  JPESA_VERIFY_STATUS_ENDPOINT?: string;
  JPESA_USD_TO_UGX_RATE?: string;
  FIXIE_URL?: string;
  JPESA_PROXY_URL?: string;
}

const DEFAULT_PROJECT_ID = "buwembo-property-app";
const DEFAULT_JPESA_URL = "https://jpesa.com/api/";
const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const DEFAULT_PLANS: Record<
  string,
  { code: string; name: string; mappedPlan: string; durationDays: number; amount: number; currency: "UGX" | "USD" }
> = {
  monthly: {
    code: "monthly",
    name: "1 Month Plan",
    mappedPlan: "monthly",
    durationDays: 30,
    amount: 150000,
    currency: "UGX",
  },
  quarterly: {
    code: "quarterly",
    name: "3 Months Plan",
    mappedPlan: "quarterly",
    durationDays: 90,
    amount: 400000,
    currency: "UGX",
  },
  annual: {
    code: "annual",
    name: "12 Months Plan",
    mappedPlan: "annual",
    durationDays: 365,
    amount: 1400000,
    currency: "UGX",
  },
};

// In-memory isolate caches
let cachedJwks: { keys: Record<string, JsonWebKey>; expiresAt: number } | null = null;
let cachedSaToken: { token: string; expiresAt: number } | null = null;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomHex(byteLen = 16): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function getFirebaseJwks(): Promise<Record<string, JsonWebKey>> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase JWKS (${res.status})`);
  }
  const data = (await res.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const map: Record<string, JsonWebKey> = {};
  for (const k of data.keys || []) {
    if (k.kid) map[k.kid] = k;
  }
  cachedJwks = { keys: map, expiresAt: now + 3600_000 };
  return map;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
}

async function verifyFirebaseIdToken(
  authHeader: string | null,
  projectId: string
): Promise<VerifiedFirebaseToken | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const headerJson = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0]))) as {
      alg?: string;
      kid?: string;
    };
    const payloadJson = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1]))) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
    };

    if (headerJson.alg !== "RS256" || !headerJson.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payloadJson.exp || payloadJson.exp <= nowSec) return null;
    if (payloadJson.aud !== projectId) return null;
    if (payloadJson.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payloadJson.sub || typeof payloadJson.sub !== "string") return null;

    const jwks = await getFirebaseJwks();
    const jwk = jwks[headerJson.kid];
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = base64UrlToUint8Array(parts[2]);
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, sigBytes, signedData);
    if (!valid) return null;

    return { uid: payloadJson.sub, email: payloadJson.email };
  } catch {
    return null;
  }
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getGoogleAccessToken(serviceAccountJson: string): Promise<string> {
  const now = Date.now();
  if (cachedSaToken && cachedSaToken.expiresAt > now + 60_000) {
    return cachedSaToken.token;
  }

  let sa: { client_email?: string; private_key?: string };
  try {
    sa = JSON.parse(serviceAccountJson) as {
      client_email?: string;
      private_key?: string;
    };
  } catch {
    throw new Error(
      "Invalid FIREBASE_SERVICE_ACCOUNT_JSON secret: paste the full JSON contents of your Firebase service account key file (starting with '{'), not the filename or email."
    );
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error(
      "Invalid FIREBASE_SERVICE_ACCOUNT_JSON secret: missing client_email or private_key."
    );
  }
  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;

  const header = uint8ArrayToBase64Url(
    new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  );
  const claimSet = uint8ArrayToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/datastore",
        aud: "https://oauth2.googleapis.com/token",
        iat,
        exp,
      })
    )
  );

  const signingInput = `${header}.${claimSet}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${uint8ArrayToBase64Url(new Uint8Array(signature))}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth token failed (${tokenRes.status}): ${errText}`);
  }
  const tokenData = (await tokenRes.json()) as { access_token: string; expires_in?: number };
  cachedSaToken = {
    token: tokenData.access_token,
    expiresAt: now + (tokenData.expires_in ?? 3600) * 1000,
  };
  return tokenData.access_token;
}

// Firestore REST value converters
type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFsValue) } };
  if (typeof val === "object") {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) return (val.arrayValue.values || []).map(fromFsValue);
  if ("mapValue" in val) return fromFsFields(val.mapValue.fields || {});
  return undefined;
}

function fromFsFields(fields: Record<string, FsValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFsValue(v);
  }
  return out;
}

function toFsFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  return fields;
}

interface FsDoc {
  id: string;
  data: Record<string, unknown>;
}

async function fsGetDoc(
  accessToken: string,
  projectId: string,
  docPath: string
): Promise<FsDoc | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore GET ${docPath} failed (${res.status})`);
  const raw = (await res.json()) as { name: string; fields?: Record<string, FsValue> };
  const id = raw.name.split("/").pop() || "";
  return { id, data: fromFsFields(raw.fields || {}) };
}

async function fsCreateDoc(
  accessToken: string,
  projectId: string,
  collectionPath: string,
  data: Record<string, unknown>
): Promise<FsDoc> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionPath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields: toFsFields(data) }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore POST ${collectionPath} failed (${res.status}): ${errText}`);
  }
  const raw = (await res.json()) as { name: string; fields?: Record<string, FsValue> };
  const id = raw.name.split("/").pop() || "";
  return { id, data: fromFsFields(raw.fields || {}) };
}

async function fsPatchDoc(
  accessToken: string,
  projectId: string,
  docPath: string,
  data: Record<string, unknown>
): Promise<void> {
  const params = new URLSearchParams();
  for (const key of Object.keys(data)) {
    if (data[key] !== undefined) {
      params.append("updateMask.fieldPaths", key);
    }
  }
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${docPath}?${params.toString()}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields: toFsFields(data) }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore PATCH ${docPath} failed (${res.status}): ${errText}`);
  }
}

async function fsQueryEq(
  accessToken: string,
  projectId: string,
  collectionId: string,
  field: string,
  value: string,
  limit = 1
): Promise<FsDoc[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: "EQUAL",
            value: { stringValue: value },
          },
        },
        limit,
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore query ${collectionId} failed (${res.status}): ${errText}`);
  }
  const rows = (await res.json()) as Array<{ document?: { name: string; fields?: Record<string, FsValue> } }>;
  const docs: FsDoc[] = [];
  for (const row of rows) {
    if (row.document) {
      const id = row.document.name.split("/").pop() || "";
      docs.push({ id, data: fromFsFields(row.document.fields || {}) });
    }
  }
  return docs;
}

// JPesa XML & Payload helpers
function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizePhoneForJpesa(rawMobile: string, countryCode = "256"): string | null {
  const digits = String(rawMobile || "").replace(/\D/g, "");
  const cc = String(countryCode || "256").replace(/\D/g, "") || "256";
  if (!digits) return null;

  let subscriber = digits;
  if (subscriber.startsWith(cc) && subscriber.length === cc.length + 9) {
    subscriber = subscriber.slice(cc.length);
  } else if (subscriber.startsWith("0") && subscriber.length === 10) {
    subscriber = subscriber.slice(1);
  }
  if (subscriber.length !== 9 || !/^[73]\d{8}$/.test(subscriber)) return null;
  return `${cc}${subscriber}`;
}

function buildJpesaCreditXml(params: {
  apiKey: string;
  mobile: string;
  amount: number;
  tx: string;
  description: string;
  callbackUrl: string;
}): string {
  return [
    "<g7bill>",
    `<_key_>${escapeXml(params.apiKey)}</_key_>`,
    "<cmd>account</cmd>",
    "<action>credit</action>",
    "<pt>mm</pt>",
    `<mobile>${escapeXml(params.mobile)}</mobile>`,
    `<amount>${Math.round(params.amount)}</amount>`,
    `<tx>${escapeXml(params.tx)}</tx>`,
    `<description>${escapeXml(params.description)}</description>`,
    `<callback>${escapeXml(params.callbackUrl)}</callback>`,
    "</g7bill>",
  ].join("");
}

function buildJpesaStatusXml(params: { apiKey: string; tid?: string; tx?: string }): string {
  return [
    "<g7bill>",
    `<_key_>${escapeXml(params.apiKey)}</_key_>`,
    "<cmd>account</cmd>",
    "<action>status</action>",
    params.tid ? `<tid>${escapeXml(params.tid)}</tid>` : "",
    params.tx ? `<tx>${escapeXml(params.tx)}</tx>` : "",
    "</g7bill>",
  ].join("");
}

function extractXmlTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = xml.match(re);
  return m ? m[1].trim() : "";
}

interface ParsedJpesaPayload {
  tx: string;
  tid: string;
  status: string;
  amount: number | null;
  message: string;
  raw: string;
}

function parseJpesaPayload(rawBody: string, searchParams?: URLSearchParams): ParsedJpesaPayload {
  const trimmed = String(rawBody || "").trim();
  let jsonBody: Record<string, unknown> = {};
  if (trimmed.startsWith("{")) {
    try {
      jsonBody = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      jsonBody = {};
    }
  }
  const formParams =
    trimmed && !trimmed.startsWith("<") && !trimmed.startsWith("{") && trimmed.includes("=")
      ? new URLSearchParams(trimmed)
      : null;

  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const fromQuery = searchParams?.get(k)?.trim();
      if (fromQuery) return fromQuery;
      const fromForm = formParams?.get(k)?.trim();
      if (fromForm) return fromForm;
      const fromJson = jsonBody[k];
      if (fromJson !== undefined && fromJson !== null && String(fromJson).trim()) {
        return String(fromJson).trim();
      }
      if (trimmed.includes("<")) {
        const fromXml = extractXmlTag(trimmed, k);
        if (fromXml) return fromXml;
      }
    }
    return "";
  };

  const amountRaw = pick("amount", "amt");
  const amountNum = amountRaw ? Number(amountRaw.replace(/,/g, "")) : NaN;

  return {
    tx: pick("tx", "merchant_tx", "ref"),
    tid: pick("tid", "transaction_id", "id"),
    status: pick("status", "api_status", "state").toLowerCase(),
    amount: Number.isFinite(amountNum) ? amountNum : null,
    message: pick("message", "msg", "status_message", "error", "reason"),
    raw: trimmed,
  };
}

function isJpesaErrorMessage(status: string, message: string): boolean {
  const s = status.toLowerCase();
  const m = message.toLowerCase();
  return (
    s === "error" ||
    s === "failed" ||
    s === "fail" ||
    m.includes("e000115") ||
    m.includes("not permitted") ||
    m.includes("invalid key") ||
    m.includes("insufficient") ||
    m.includes("not allowed") ||
    m.includes("error")
  );
}

function classifyJpesaTerminalStatus(
  status: string,
  message: string
): "completed" | "failed" | "pending" {
  const s = status.toLowerCase();
  const m = message.toLowerCase();
  if (s === "completed" || s === "complete" || s === "success" || s === "successful" || s === "paid") {
    return "completed";
  }
  if (
    s === "failed" ||
    s === "fail" ||
    s === "cancelled" ||
    s === "canceled" ||
    s === "rejected" ||
    s === "expired" ||
    m.includes("cancelled") ||
    m.includes("failed")
  ) {
    return "failed";
  }
  return "pending";
}

function decodeChunkedBody(raw: string): string {
  let out = "";
  let pos = 0;
  while (pos < raw.length) {
    const lineEnd = raw.indexOf("\r\n", pos);
    if (lineEnd === -1) break;
    const sizeHex = raw.slice(pos, lineEnd).split(";")[0].trim();
    const size = parseInt(sizeHex, 16);
    if (!Number.isFinite(size) || size <= 0) break;
    const start = lineEnd + 2;
    out += raw.slice(start, start + size);
    pos = start + size + 2;
  }
  return out || raw;
}

async function readUntilHeaderEnd(
  reader: ReadableStreamDefaultReader<Uint8Array>
): Promise<{ headerText: string; remainder: Uint8Array }> {
  const decoder = new TextDecoder();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (value && value.length > 0) {
      chunks.push(value);
      totalLen += value.length;
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const text = decoder.decode(merged);
      const idx = text.indexOf("\r\n\r\n");
      if (idx !== -1) {
        const headerBytesLen = new TextEncoder().encode(text.slice(0, idx + 4)).length;
        return {
          headerText: text.slice(0, idx),
          remainder: merged.slice(headerBytesLen),
        };
      }
    }
    if (done) {
      throw new Error("Proxy closed connection before completing HTTP headers.");
    }
  }
}

async function postJpesaXmlViaProxy(
  apiUrl: string,
  xmlPayload: string,
  rawProxyUrl: string
): Promise<string> {
  const proxy = new URL(rawProxyUrl);
  const target = new URL(apiUrl);
  const proxyPort = Number(proxy.port || (proxy.protocol === "https:" ? 443 : 80));
  const targetPort = Number(target.port || (target.protocol === "https:" ? 443 : 80));
  const targetHostPort = `${target.hostname}:${targetPort}`;

  const socket = connect(
    { hostname: proxy.hostname, port: proxyPort },
    { secureTransport: target.protocol === "https:" ? "starttls" : "off", allowHalfOpen: false }
  );

  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();

  const authHeaders: string[] = [];
  if (proxy.username || proxy.password) {
    const creds = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
    authHeaders.push(`Proxy-Authorization: Basic ${btoa(creds)}`);
  }

  const connectReq = [
    `CONNECT ${targetHostPort} HTTP/1.1`,
    `Host: ${targetHostPort}`,
    ...authHeaders,
    "Proxy-Connection: keep-alive",
    "",
    "",
  ].join("\r\n");

  await writer.write(new TextEncoder().encode(connectReq));
  const connectResp = await readUntilHeaderEnd(reader);
  const statusLine = connectResp.headerText.split("\r\n")[0] || "";
  if (!statusLine.includes("200")) {
    await socket.close().catch(() => undefined);
    throw new Error(`Static proxy CONNECT failed: ${statusLine}`);
  }

  reader.releaseLock();
  writer.releaseLock();

  const activeSocket = target.protocol === "https:" ? socket.startTls() : socket;
  const tlsWriter = activeSocket.writable.getWriter();
  const tlsReader = activeSocket.readable.getReader();

  const bodyBytes = new TextEncoder().encode(xmlPayload);
  const pathWithQuery = `${target.pathname || "/"}${target.search || ""}`;
  const httpPost = [
    `POST ${pathWithQuery} HTTP/1.1`,
    `Host: ${target.host}`,
    "Content-Type: text/xml; charset=utf-8",
    `Content-Length: ${bodyBytes.length}`,
    "Connection: close",
    "",
    "",
  ].join("\r\n");

  await tlsWriter.write(new TextEncoder().encode(httpPost));
  await tlsWriter.write(bodyBytes);
  await tlsWriter.close().catch(() => undefined);

  const allChunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await tlsReader.read();
    if (value && value.length > 0) {
      allChunks.push(value);
      total += value.length;
    }
    if (done) break;
  }
  await activeSocket.close().catch(() => undefined);

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of allChunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  const fullText = new TextDecoder().decode(merged);
  const splitIdx = fullText.indexOf("\r\n\r\n");
  if (splitIdx === -1) return fullText;

  const respHeaders = fullText.slice(0, splitIdx).toLowerCase();
  const respBody = fullText.slice(splitIdx + 4);
  if (respHeaders.includes("transfer-encoding: chunked")) {
    return decodeChunkedBody(respBody);
  }
  return respBody;
}

async function postJpesaXml(apiUrl: string, xmlPayload: string, env?: Env): Promise<string> {
  const proxyUrl = env?.FIXIE_URL?.trim() || env?.JPESA_PROXY_URL?.trim() || "";
  if (proxyUrl) {
    return await postJpesaXmlViaProxy(apiUrl, xmlPayload, proxyUrl);
  }
  const res = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8" },
    body: xmlPayload,
  });
  return await res.text();
}

async function applySubscriptionPayment(params: {
  accessToken: string;
  projectId: string;
  paymentDoc: FsDoc;
  providerTid?: string;
  statusMessage?: string;
}): Promise<{ alreadyApplied: boolean; nextExpiry: string }> {
  const { accessToken, projectId, paymentDoc, providerTid, statusMessage } = params;
  const existingApplied = paymentDoc.data.appliedAt as string | undefined;
  const orgId = String(paymentDoc.data.orgId || "");
  if (existingApplied) {
    const orgDoc = await fsGetDoc(accessToken, projectId, `organizations/${orgId}`);
    return {
      alreadyApplied: true,
      nextExpiry: String(orgDoc?.data.subscriptionExpiresAt || ""),
    };
  }

  const orgDoc = await fsGetDoc(accessToken, projectId, `organizations/${orgId}`);
  if (!orgDoc) {
    throw new Error(`Organization ${orgId} not found.`);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existingExpiryMs = Date.parse(String(orgDoc.data.subscriptionExpiresAt || ""));
  const baseMs = Number.isFinite(existingExpiryMs) && existingExpiryMs > nowMs ? existingExpiryMs : nowMs;
  const durationDays = Math.max(1, Math.round(Number(paymentDoc.data.durationDays || 30)));
  const nextExpiry = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();

  const planCode = String(paymentDoc.data.planCode || orgDoc.data.subscriptionPlan || "monthly");
  const mappedPlan =
    planCode === "quarterly" || planCode === "annual" || planCode === "monthly"
      ? planCode
      : String(orgDoc.data.subscriptionPlan || "monthly");

  await fsPatchDoc(accessToken, projectId, `organizations/${orgId}`, {
    subscriptionStatus: "active",
    isActive: true,
    subscriptionPlan: mappedPlan,
    subscriptionExpiresAt: nextExpiry,
    subscriptionLastRenewedAt: nowIso,
    updatedAt: nowIso,
  });

  await fsPatchDoc(accessToken, projectId, `subscriptionPayments/${paymentDoc.id}`, {
    status: "completed",
    providerTid: providerTid || (paymentDoc.data.providerTid as string) || null,
    statusMessage: statusMessage || "Payment confirmed via Mobile Money.",
    appliedAt: nowIso,
    updatedAt: nowIso,
  });

  return { alreadyApplied: false, nextExpiry };
}

async function handleInitiate(request: Request, env: Env): Promise<Response> {
  const projectId = env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const saJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || "";
  const jpesaApiKey = env.JPESA_API_KEY?.trim() || "";
  const jpesaApiUrl = env.JPESA_API_URL?.trim() || DEFAULT_JPESA_URL;

  if (!saJson) {
    return json({ error: "Server missing FIREBASE_SERVICE_ACCOUNT_JSON secret." }, 503);
  }
  if (!jpesaApiKey) {
    return json({ error: "Mobile Money payments are not yet configured (missing API key secret)." }, 503);
  }

  const caller = await verifyFirebaseIdToken(request.headers.get("Authorization"), projectId);
  if (!caller) {
    return json({ error: "Unauthorized: Valid Firebase user session required." }, 401);
  }

  const accessToken = await getGoogleAccessToken(saJson);
  const userDoc = await fsGetDoc(accessToken, projectId, `users/${caller.uid}`);
  if (!userDoc) {
    return json({ error: "User profile not found." }, 403);
  }

  const role = String(userDoc.data.role || "user");
  if (role !== "admin" && role !== "super_admin") {
    return json(
      { error: "Forbidden: Only an Organization Admin or Super Admin may initiate license payments." },
      403
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    orgId?: string;
    planCode?: string;
    mobile?: string;
  };
  const requestedOrgId = String(body.orgId || "").trim();
  const userOrgId = String(userDoc.data.orgId || "fisk-buwembo");
  const targetOrgId = role === "super_admin" && requestedOrgId ? requestedOrgId : userOrgId;
  const planCode = String(body.planCode || "monthly").trim();
  const rawMobile = String(body.mobile || "").trim();

  const orgDoc = await fsGetDoc(accessToken, projectId, `organizations/${targetOrgId}`);
  if (!orgDoc) {
    return json({ error: "Organization workspace record not found." }, 404);
  }

  const normalizedMobile = normalizePhoneForJpesa(
    rawMobile,
    String(orgDoc.data.phoneCountryCode || "256")
  );
  if (!normalizedMobile) {
    return json(
      { error: "Enter a valid Mobile Money number (e.g. 0772123456 or 256772123456)." },
      400
    );
  }

  const planDoc = await fsGetDoc(accessToken, projectId, `subscriptionPlans/${planCode}`);
  const fallbackPlan = DEFAULT_PLANS[planCode];
  if (!planDoc && !fallbackPlan) {
    return json({ error: `Subscription plan "${planCode}" is invalid or inactive.` }, 400);
  }

  const planName = String(planDoc?.data.name || fallbackPlan?.name || planCode);
  const durationDays = Math.max(
    1,
    Math.round(Number(planDoc?.data.durationDays ?? fallbackPlan?.durationDays ?? 30))
  );
  const planCurrency =
    String(planDoc?.data.currency || fallbackPlan?.currency || "UGX").toUpperCase() === "USD"
      ? "USD"
      : "UGX";
  let amount = Number(planDoc?.data.amount ?? fallbackPlan?.amount ?? 150000);

  const feeOverride = Number(orgDoc.data.monthlyFeeOverride || 0);
  if (Number.isFinite(feeOverride) && feeOverride > 0) {
    const months = Math.max(1, Math.round(durationDays / 30));
    amount = feeOverride * months;
  }

  const usdRate = Number(env.JPESA_USD_TO_UGX_RATE || 3700) || 3700;
  const gatewayAmount = planCurrency === "USD" ? Math.round(amount * usdRate) : Math.round(amount);

  const nowIso = new Date().toISOString();
  const merchantTx = `PA-${Date.now()}-${randomHex(3).toUpperCase()}`;
  const callbackToken = randomHex(16);

  const paymentDoc = await fsCreateDoc(accessToken, projectId, "subscriptionPayments", {
    orgId: targetOrgId,
    orgName: String(orgDoc.data.name || targetOrgId),
    initiatedByUid: caller.uid,
    initiatedByName: String(userDoc.data.username || caller.email || "Admin"),
    initiatedByEmail: String(userDoc.data.email || caller.email || ""),
    planCode,
    planName,
    durationDays,
    amount,
    currency: planCurrency,
    gatewayAmount,
    gatewayCurrency: "UGX",
    provider: "jpesa",
    payerMobile: normalizedMobile,
    merchantTx,
    providerTid: null,
    callbackToken,
    status: "pending",
    statusMessage: "Prompt sent to Mobile Money handset.",
    appliedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const origin = new URL(request.url).origin;
  const callbackUrl = `${origin}/api/jpesa/webhook?tx=${encodeURIComponent(merchantTx)}&token=${encodeURIComponent(callbackToken)}`;
  const xmlPayload = buildJpesaCreditXml({
    apiKey: jpesaApiKey,
    mobile: normalizedMobile,
    amount: gatewayAmount,
    tx: merchantTx,
    description: `${String(orgDoc.data.name || targetOrgId)} - ${planName}`,
    callbackUrl,
  });

  const rawResponse = await postJpesaXml(jpesaApiUrl, xmlPayload, env);
  const parsed = parseJpesaPayload(rawResponse);

  if (isJpesaErrorMessage(parsed.status, parsed.message)) {
    const failMsg = parsed.message || "Payment gateway rejected the Mobile Money prompt.";
    await fsPatchDoc(accessToken, projectId, `subscriptionPayments/${paymentDoc.id}`, {
      status: "failed",
      providerTid: parsed.tid || null,
      statusMessage: failMsg,
      updatedAt: new Date().toISOString(),
    });
    return json({ error: failMsg }, 400);
  }

  await fsPatchDoc(accessToken, projectId, `subscriptionPayments/${paymentDoc.id}`, {
    providerTid: parsed.tid || null,
    statusMessage: parsed.message || "Check your phone to enter your Mobile Money PIN.",
    updatedAt: new Date().toISOString(),
  });

  return json({
    paymentId: paymentDoc.id,
    merchantTx,
    status: "pending",
    amount,
    currency: planCurrency,
    gatewayAmount,
    gatewayCurrency: "UGX",
    message: parsed.message || "Check your phone to enter your Mobile Money PIN.",
  });
}

async function handleWebhook(request: Request, env: Env): Promise<Response> {
  const projectId = env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const saJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || "";
  if (!saJson) return textResponse("Server misconfigured", 500);

  const url = new URL(request.url);
  const rawBody = request.method === "GET" ? "" : await request.text();
  const parsed = parseJpesaPayload(rawBody, url.searchParams);
  const token = url.searchParams.get("token")?.trim() || "";

  if (!parsed.tx && !parsed.tid) {
    return textResponse("Missing transaction reference", 400);
  }

  const accessToken = await getGoogleAccessToken(saJson);
  const matches = parsed.tx
    ? await fsQueryEq(accessToken, projectId, "subscriptionPayments", "merchantTx", parsed.tx, 1)
    : await fsQueryEq(accessToken, projectId, "subscriptionPayments", "providerTid", parsed.tid, 1);

  const paymentDoc = matches[0];
  if (!paymentDoc) {
    return textResponse("Unknown transaction", 404);
  }

  const expectedToken = String(paymentDoc.data.callbackToken || "");
  if (!expectedToken || !token || !constantTimeEqual(expectedToken, token)) {
    return textResponse("Unauthorized callback", 401);
  }

  if (paymentDoc.data.appliedAt) {
    return textResponse("OK", 200);
  }

  let terminal = classifyJpesaTerminalStatus(parsed.status, parsed.message);
  let finalTid = parsed.tid || String(paymentDoc.data.providerTid || "");
  let finalMsg = parsed.message || "";

  if (
    env.JPESA_VERIFY_STATUS_ENDPOINT === "true" &&
    env.JPESA_API_KEY?.trim() &&
    terminal === "completed"
  ) {
    const statusXml = buildJpesaStatusXml({
      apiKey: env.JPESA_API_KEY.trim(),
      tid: finalTid || undefined,
      tx: String(paymentDoc.data.merchantTx || ""),
    });
    const verifyRaw = await postJpesaXml(env.JPESA_API_URL?.trim() || DEFAULT_JPESA_URL, statusXml, env);
    const verified = parseJpesaPayload(verifyRaw);
    terminal = classifyJpesaTerminalStatus(verified.status, verified.message);
    if (verified.tid) finalTid = verified.tid;
    if (verified.message) finalMsg = verified.message;
  }

  if (terminal === "completed") {
    await applySubscriptionPayment({
      accessToken,
      projectId,
      paymentDoc,
      providerTid: finalTid,
      statusMessage: finalMsg || "Payment confirmed via Mobile Money.",
    });
  } else if (terminal === "failed") {
    await fsPatchDoc(accessToken, projectId, `subscriptionPayments/${paymentDoc.id}`, {
      status: "failed",
      providerTid: finalTid || null,
      statusMessage: finalMsg || "Mobile Money payment was cancelled or failed.",
      updatedAt: new Date().toISOString(),
    });
  }

  return textResponse("OK", 200);
}

async function handleCheckStatus(request: Request, env: Env): Promise<Response> {
  const projectId = env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const saJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || "";
  if (!saJson) {
    return json({ error: "Server missing FIREBASE_SERVICE_ACCOUNT_JSON secret." }, 503);
  }

  const caller = await verifyFirebaseIdToken(request.headers.get("Authorization"), projectId);
  if (!caller) {
    return json({ error: "Unauthorized" }, 401);
  }

  const accessToken = await getGoogleAccessToken(saJson);
  const userDoc = await fsGetDoc(accessToken, projectId, `users/${caller.uid}`);
  const role = String(userDoc?.data.role || "user");
  if (!userDoc || (role !== "admin" && role !== "super_admin")) {
    return json({ error: "Forbidden" }, 403);
  }

  const body = (await request.json().catch(() => ({}))) as { paymentId?: string; orgId?: string };
  const paymentId = String(body.paymentId || "").trim();
  if (!paymentId) {
    return json({ error: "paymentId is required." }, 400);
  }

  let paymentDoc = await fsGetDoc(accessToken, projectId, `subscriptionPayments/${paymentId}`);
  if (!paymentDoc) {
    return json({ error: "Payment record not found." }, 404);
  }

  const userOrgId = String(userDoc.data.orgId || "fisk-buwembo");
  if (role !== "super_admin" && String(paymentDoc.data.orgId || "") !== userOrgId) {
    return json({ error: "Forbidden" }, 403);
  }

  // Fallback poll against JPesa status endpoint if still pending
  if (
    paymentDoc.data.status === "pending" &&
    !paymentDoc.data.appliedAt &&
    env.JPESA_API_KEY?.trim()
  ) {
    const statusXml = buildJpesaStatusXml({
      apiKey: env.JPESA_API_KEY.trim(),
      tid: String(paymentDoc.data.providerTid || "") || undefined,
      tx: String(paymentDoc.data.merchantTx || ""),
    });
    const raw = await postJpesaXml(env.JPESA_API_URL?.trim() || DEFAULT_JPESA_URL, statusXml, env);
    const parsed = parseJpesaPayload(raw);
    const terminal = classifyJpesaTerminalStatus(parsed.status, parsed.message);

    if (terminal === "completed") {
      await applySubscriptionPayment({
        accessToken,
        projectId,
        paymentDoc,
        providerTid: parsed.tid || String(paymentDoc.data.providerTid || ""),
        statusMessage: parsed.message || "Payment confirmed via Mobile Money.",
      });
      paymentDoc = (await fsGetDoc(accessToken, projectId, `subscriptionPayments/${paymentId}`)) || paymentDoc;
    } else if (terminal === "failed") {
      await fsPatchDoc(accessToken, projectId, `subscriptionPayments/${paymentId}`, {
        status: "failed",
        providerTid: parsed.tid || (paymentDoc.data.providerTid as string) || null,
        statusMessage: parsed.message || "Mobile Money payment was cancelled or failed.",
        updatedAt: new Date().toISOString(),
      });
      paymentDoc = (await fsGetDoc(accessToken, projectId, `subscriptionPayments/${paymentId}`)) || paymentDoc;
    }
  }

  const orgDoc = await fsGetDoc(
    accessToken,
    projectId,
    `organizations/${String(paymentDoc.data.orgId || "")}`
  );
  const { callbackToken: _omit, ...safePayment } = paymentDoc.data;

  return json({
    payment: { id: paymentDoc.id, ...safePayment },
    subscriptionStatus: orgDoc?.data.subscriptionStatus,
    subscriptionExpiresAt: orgDoc?.data.subscriptionExpiresAt,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/jpesa/initiate" && request.method === "POST") {
        return await handleInitiate(request, env);
      }
      if (url.pathname === "/api/jpesa/webhook" && (request.method === "GET" || request.method === "POST")) {
        return await handleWebhook(request, env);
      }
      if (url.pathname === "/api/jpesa/check-status" && request.method === "POST") {
        return await handleCheckStatus(request, env);
      }
    } catch (err) {
      console.error("[worker] API error:", err);
      const message = err instanceof Error ? err.message : "Internal billing server error.";
      return json({ error: message }, 500);
    }

    return env.ASSETS.fetch(request);
  },
};
