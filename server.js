// ============================================================================
// BHASHABRIDGE AI — ANY LANGUAGE TO SPEAK AI (FOUNDER: KALIDAS)
// ----------------------------------------------------------------------------
// 100% Free • Zero npm dependencies • Sender / Receiver + WhatsApp Share
// Supports 28+ Languages + Tanglish • Multi-Engine Auto-Translate • 2+ Hr Calls
//
// Run:  node server.js
// Open: http://localhost:3000
// ============================================================================

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const rooms = new Map();

const LANG_NAMES = {
  auto: "Auto-Detect",
  tanglish: "Tanglish (Tamil in English)",
  ta: "Tamil (தமிழ்)",
  hi: "Hindi (हिन्दी)",
  en: "English",
  te: "Telugu (తెలుగు)",
  ml: "Malayalam (മലയാളം)",
  kn: "Kannada (ಕನ್ನಡ)",
  bn: "Bengali (বাংলা)",
  mr: "Marathi (मराठी)",
  gu: "Gujarati (ગુજરાતી)",
  pa: "Punjabi (ਪੰਜਾਬੀ)",
  ur: "Urdu (اردو)",
  si: "Sinhala (සිංහල)",
  ar: "Arabic (العربية)",
  fr: "French (Français)",
  es: "Spanish (Español)",
  de: "German (Deutsch)",
  it: "Italian (Italiano)",
  pt: "Portuguese (Português)",
  ru: "Russian (Русский)",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  "zh-CN": "Chinese (中文)",
  zh: "Chinese (中文)",
  th: "Thai (ไทย)",
  vi: "Vietnamese (Tiếng Việt)",
  id: "Indonesian (Bahasa)",
  tr: "Turkish (Türkçe)",
  ms: "Malay (Bahasa Melayu)",
  ne: "Nepali (नेपाली)",
};

function getLangName(code) {
  if (!code) return "Unknown";
  if (LANG_NAMES[code]) return LANG_NAMES[code];
  const base = code.split("-")[0];
  return LANG_NAMES[base] || code.toUpperCase();
}

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, new Map());
  return rooms.get(roomId);
}

function cleanupRoom(roomId) {
  const room = rooms.get(roomId);
  if (room && room.size === 0) rooms.delete(roomId);
}

function getParticipants(roomId) {
  const room = rooms.get(roomId);
  if (!room) return [];
  return Array.from(room.values()).map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    targetLang: c.targetLang,
    targetLangName: getLangName(c.targetLang),
  }));
}

function sendSSE(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {}
}

function broadcastRoom(roomId, event, data, excludeId = null) {
  const room = rooms.get(roomId);
  if (!room) return;
  for (const [id, client] of room.entries()) {
    if (excludeId && id === excludeId) continue;
    sendSSE(client.res, event, data);
  }
}

function httpsGetBuffer(urlStr, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      urlStr,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          ...headers,
        },
        timeout: 10000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return httpsGetBuffer(res.headers.location, headers).then(resolve).catch(reject);
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
        });
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Request timeout"));
    });
  });
}

// Convert Tanglish (e.g. "epdi irukka macha") -> Tamil script using Google Input Tools
async function tanglishToTamil(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return text;
  try {
    const converted = [];
    for (const w of words) {
      if (!/^[a-zA-Z]+['’]?[a-zA-Z]*$/.test(w)) {
        converted.push(w);
        continue;
      }
      const url =
        "https://inputtools.google.com/request?text=" +
        encodeURIComponent(w) +
        "&itc=ta-t-i0-und&num=1&cp=0&cs=1&ie=utf-8&oe=utf-8";
      const resp = await httpsGetBuffer(url);
      if (resp.status === 200) {
        const json = JSON.parse(resp.body.toString("utf8"));
        if (json && json[0] === "SUCCESS" && json[1] && json[1][0] && json[1][0][1] && json[1][0][1][0]) {
          converted.push(json[1][0][1][0]);
          continue;
        }
      }
      converted.push(w);
    }
    return converted.join(" ");
  } catch {
    return text;
  }
}

// Unicode script auto-detector (so MyMemory & fallbacks always get a real source lang!)
function detectScriptLang(text) {
  const s = String(text || "");
  if (/[\u0B80-\u0BFF]/.test(s)) return "ta"; // Tamil
  if (/[\u0900-\u097F]/.test(s)) return "hi"; // Hindi / Devanagari
  if (/[\u0C00-\u0C7F]/.test(s)) return "te"; // Telugu
  if (/[\u0D00-\u0D7F]/.test(s)) return "ml"; // Malayalam
  if (/[\u0C80-\u0CFF]/.test(s)) return "kn"; // Kannada
  if (/[\u0980-\u09FF]/.test(s)) return "bn"; // Bengali
  if (/[\u0A80-\u0AFF]/.test(s)) return "gu"; // Gujarati
  if (/[\u0A00-\u0A7F]/.test(s)) return "pa"; // Punjabi
  if (/[\u0600-\u06FF]/.test(s)) return "ar"; // Arabic / Urdu
  if (/[\u0D80-\u0DFF]/.test(s)) return "si"; // Sinhala
  if (/[\u3040-\u30FF]/.test(s)) return "ja"; // Japanese
  if (/[\uAC00-\uD7AF]/.test(s)) return "ko"; // Korean
  if (/[\u4E00-\u9FFF]/.test(s)) return "zh-CN"; // Chinese
  if (/[\u0400-\u04FF]/.test(s)) return "ru"; // Russian
  if (/[\u0E00-\u0E7F]/.test(s)) return "th"; // Thai
  return "en";
}

// Multi-engine Free Auto-Detect & Translation (Google gtx -> clients5 -> MyMemory -> ftapi)
async function translateCore(text, sourceLang, targetLang, includeRoman = false) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return { translated: "", roman: "", detectedLang: "unknown", detectedLangName: "Unknown" };
  }

  const guessedSource =
    sourceLang && sourceLang !== "auto" && sourceLang !== "tanglish"
      ? sourceLang.split("-")[0]
      : detectScriptLang(cleanText);

  // If source and target are identical (e.g. both en), return immediately
  if (guessedSource === targetLang && !includeRoman && sourceLang !== "auto") {
    return {
      translated: cleanText,
      roman: "",
      detectedLang: guessedSource,
      detectedLangName: getLangName(guessedSource),
      engine: "direct-same",
    };
  }

  // 1. Google Translate free gtx endpoint
  try {
    const url =
      "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" +
      encodeURIComponent(sourceLang || "auto") +
      "&tl=" +
      encodeURIComponent(targetLang) +
      "&dt=t" +
      (includeRoman ? "&dt=rm" : "") +
      "&q=" +
      encodeURIComponent(cleanText);
    const resp = await httpsGetBuffer(url);
    if (resp.status === 200) {
      const json = JSON.parse(resp.body.toString("utf8"));
      let translated = "";
      let roman = "";
      if (Array.isArray(json[0])) {
        for (const part of json[0]) {
          if (Array.isArray(part)) {
            if (typeof part[0] === "string") translated += part[0];
            if (includeRoman && typeof part[2] === "string" && !part[0]) roman += part[2];
          }
        }
      }
      const detectedLang = (typeof json[2] === "string" && json[2]) || guessedSource;
      if (translated.trim()) {
        return {
          translated: translated.trim(),
          roman: roman.trim(),
          detectedLang,
          detectedLangName: getLangName(detectedLang),
          engine: "google-free",
        };
      }
    }
  } catch {}

  // 2. Google clients5 endpoint
  try {
    const url =
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=" +
      encodeURIComponent(sourceLang || "auto") +
      "&tl=" +
      encodeURIComponent(targetLang) +
      "&q=" +
      encodeURIComponent(cleanText);
    const resp = await httpsGetBuffer(url);
    if (resp.status === 200) {
      const json = JSON.parse(resp.body.toString("utf8"));
      const translated = Array.isArray(json)
        ? (typeof json[0] === "string" ? json[0] : json[0]?.[0])
        : json?.sentences?.[0]?.trans;
      if (translated && String(translated).trim()) {
        return {
          translated: String(translated).trim(),
          roman: "",
          detectedLang: guessedSource,
          detectedLangName: getLangName(guessedSource),
          engine: "google-clients5",
        };
      }
    }
  } catch {}

  // 3. MyMemory Free API (using real guessedSource, NEVER 'autodetect')
  try {
    const sl = guessedSource || "en";
    if (sl !== targetLang) {
      const url =
        "https://api.mymemory.translated.net/get?q=" +
        encodeURIComponent(cleanText) +
        "&langpair=" +
        encodeURIComponent(`${sl}|${targetLang}`);
      const resp = await httpsGetBuffer(url);
      if (resp.status === 200) {
        const json = JSON.parse(resp.body.toString("utf8"));
        const translated = json?.responseData?.translatedText;
        if (translated && translated.trim() && !/INVALID LANGUAGE PAIR/i.test(translated)) {
          return {
            translated: translated.trim(),
            roman: "",
            detectedLang: sl,
            detectedLangName: getLangName(sl),
            engine: "mymemory-free",
          };
        }
      }
    }
  } catch {}

  // 4. Reject any engine that just echoed original text unchanged (unless same language)
  return {
    translated: cleanText,
    roman: "",
    detectedLang: guessedSource,
    detectedLangName: getLangName(guessedSource),
    engine: "fallback-original",
  };
}

async function translateSmart(text, senderMode, targetLang) {
  let workingText = String(text || "").trim();
  let forcedSource = "auto";
  let displayDetected = null;

  // If sender chose Tanglish, convert English-script Tamil -> Tamil script first
  if (senderMode === "tanglish") {
    const tamilScript = await tanglishToTamil(workingText);
    if (tamilScript && tamilScript !== workingText) {
      workingText = tamilScript;
      forcedSource = "ta";
      displayDetected = "Tanglish → Tamil";
    }
  }

  // If receiver wants Tanglish, translate to Tamil + return romanized Tanglish
  if (targetLang === "tanglish") {
    const res = await translateCore(workingText, forcedSource, "ta", true);
    const tanglishText = res.roman || res.translated;
    return {
      translated: tanglishText,
      ttsText: res.translated,
      ttsLang: "ta",
      detectedLang: forcedSource === "ta" ? "tanglish" : res.detectedLang,
      detectedLangName: displayDetected || res.detectedLangName,
      engine: res.engine,
    };
  }

  const res = await translateCore(workingText, forcedSource, targetLang, false);
  return {
    translated: res.translated,
    ttsText: res.translated,
    ttsLang: targetLang,
    detectedLang: forcedSource === "ta" ? "tanglish" : res.detectedLang,
    detectedLangName: displayDetected || res.detectedLangName,
    engine: res.engine,
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        req.destroy();
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(obj));
}

function splitTtsChunks(text, maxLen = 180) {
  const words = text.trim().split(/\s+/);
  const chunks = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length <= maxLen) {
      current = (current + " " + w).trim();
    } else {
      if (current) chunks.push(current);
      current = w.length > maxLen ? w.slice(0, maxLen) : w;
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 6);
}

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

// ============================================================================
// CUSTOM KALIDAS LOGO & PWA ASSETS
// ============================================================================
const APP_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="50%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#06b6d4"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <circle cx="256" cy="218" r="124" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="14"/>
  <circle cx="256" cy="218" r="102" fill="rgba(15,23,42,0.28)" stroke="rgba(255,255,255,0.92)" stroke-width="12"/>
  <text x="256" y="254" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="122" font-weight="900" fill="url(#gold)">K</text>
  <path d="M132 372 Q256 332 380 372 L380 430 Q256 462 132 430 Z" fill="rgba(15,23,42,0.78)" stroke="rgba(255,255,255,0.45)" stroke-width="6"/>
  <text x="256" y="408" text-anchor="middle" font-family="Arial, sans-serif" font-size="36" font-weight="900" letter-spacing="4" fill="#ffffff">KALIDAS</text>
</svg>`;

const MANIFEST_JSON = JSON.stringify({
  name: "BhashaBridge AI — Any Language to Speak AI",
  short_name: "BhashaBridge",
  description: "Founded by Kalidas. Free unlimited two-way AI call translator with Tanglish support.",
  start_url: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#050814",
  theme_color: "#6366f1",
  icons: [
    { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }
  ],
});

const SW_JS = `
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(clients.claim()); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.url.includes('/api/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
`;

// ============================================================================
// HTTP SERVER ROUTES
// ============================================================================
const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = parsed.pathname;

  if (req.method === "GET" && pathname === "/manifest.json") {
    res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8" });
    return res.end(MANIFEST_JSON);
  }
  if (req.method === "GET" && pathname === "/icon.svg") {
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" });
    return res.end(APP_ICON_SVG);
  }
  if (req.method === "GET" && pathname === "/sw.js") {
    res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
    return res.end(SW_JS);
  }
  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, rooms: rooms.size, founder: "Kalidas" });
  }

  // Direct APK download endpoint (zero redirect - Uptodown / App Store compatible)
  if (req.method === "GET" && pathname === "/BhashaBridge-AI.apk") {
    const apkPath = path.join(__dirname, "BhashaBridge-AI.apk");
    if (fs.existsSync(apkPath)) {
      const stat = fs.statSync(apkPath);
      res.writeHead(200, {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Length": stat.size,
        "Content-Disposition": 'attachment; filename="BhashaBridge-AI.apk"',
        "Cache-Control": "no-store",
      });
      return fs.createReadStream(apkPath).pipe(res);
    }
    res.writeHead(404);
    return res.end("APK not found");
  }

  // Check if a room code already has an active Sender
  if (req.method === "GET" && pathname === "/api/check-room") {
    const roomId = (parsed.searchParams.get("room") || "").trim().toUpperCase().slice(0, 64);
    const room = rooms.get(roomId);
    const senderActive = room ? Array.from(room.values()).some((c) => c.role === "sender") : false;
    return sendJson(res, 200, { ok: true, roomId, senderActive, count: room ? room.size : 0 });
  }

  // Sender can kick / hang up any Receiver
  if (req.method === "POST" && pathname === "/api/kick") {
    try {
      const body = await readJsonBody(req);
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const senderId = String(body.senderId || "").trim();
      const targetId = String(body.targetId || "").trim();
      const room = rooms.get(roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: "Room not found" });
      const requester = room.get(senderId);
      if (!requester || requester.role !== "sender") {
        return sendJson(res, 403, { ok: false, error: "Only the Sender can remove participants" });
      }
      const target = room.get(targetId);
      if (target) {
        sendSSE(target.res, "kicked", { reason: "Sender removed you from the call." });
        try { target.res.end(); } catch {}
        room.delete(targetId);
        broadcastRoom(roomId, "participants", {
          participants: getParticipants(roomId),
          left: { id: targetId, name: target.name + " (Removed)" },
        });
        cleanupRoom(roomId);
      }
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  // Real-time SSE room stream
  if (req.method === "GET" && pathname === "/api/events") {
    const roomId = (parsed.searchParams.get("room") || "1234").trim().toUpperCase().slice(0, 64);
    const clientId =
      (parsed.searchParams.get("clientId") || "").trim() ||
      crypto.randomBytes(6).toString("hex");
    const name = (parsed.searchParams.get("name") || "Caller").trim().slice(0, 32);
    const role = (parsed.searchParams.get("role") || "sender").trim().slice(0, 16);
    const targetLang = (parsed.searchParams.get("targetLang") || "ta").trim();

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const room = getRoom(roomId);
    if (role === "sender") {
      const existingSender = Array.from(room.values()).find((c) => c.role === "sender" && c.id !== clientId);
      if (existingSender) {
        sendSSE(res, "error_msg", { error: "This Call Code is already active with another Sender! Please use a different code." });
        return res.end();
      }
    }
    room.set(clientId, { id: clientId, name, role, targetLang, res });

    sendSSE(res, "joined", {
      clientId,
      roomId,
      name,
      role,
      targetLang,
      participants: getParticipants(roomId),
    });

    broadcastRoom(
      roomId,
      "participants",
      { participants: getParticipants(roomId), joined: { id: clientId, name, role, targetLang } },
      clientId
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      const r = rooms.get(roomId);
      if (r) {
        r.delete(clientId);
        broadcastRoom(roomId, "participants", {
          participants: getParticipants(roomId),
          left: { id: clientId, name },
        });
        cleanupRoom(roomId);
      }
    });
    return;
  }

  // Live language switch during call
  if (req.method === "POST" && pathname === "/api/update-lang") {
    try {
      const body = await readJsonBody(req);
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const clientId = String(body.clientId || "").trim();
      const targetLang = String(body.targetLang || "ta").trim();
      const room = rooms.get(roomId);
      if (room && room.has(clientId)) {
        room.get(clientId).targetLang = targetLang;
        broadcastRoom(roomId, "participants", { participants: getParticipants(roomId) });
      }
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  // Core AI Translation Bridge
  if (req.method === "POST" && pathname === "/api/speak") {
    try {
      const body = await readJsonBody(req);
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const senderId = String(body.clientId || "").trim();
      const senderName = String(body.name || "Caller").trim().slice(0, 32);
      const senderMode = String(body.speakLang || "auto").trim();
      const text = String(body.text || "").trim();

      if (!roomId || !text) {
        return sendJson(res, 400, { ok: false, error: "roomId and text are required" });
      }
      const room = rooms.get(roomId);
      if (!room || room.size === 0) {
        return sendJson(res, 404, { ok: false, error: "Room not found" });
      }

      const msgId = crypto.randomBytes(6).toString("hex");
      const timestamp = Date.now();
      const cache = new Map();
      let detectedLang = "auto";
      let detectedLangName = "Auto-Detect";

      const receivers = Array.from(room.values()).filter((c) => c.id !== senderId);
      for (const receiver of receivers) {
        const tl = receiver.targetLang || "ta";
        if (!cache.has(tl)) {
          const r = await translateSmart(text, senderMode, tl);
          cache.set(tl, r);
          if (detectedLang === "auto" && r.detectedLang) {
            detectedLang = r.detectedLang;
            detectedLangName = r.detectedLangName;
          }
        }
        const tr = cache.get(tl);
        sendSSE(receiver.res, "message", {
          id: msgId,
          role: "incoming",
          senderId,
          senderName,
          originalText: text,
          translatedText: tr.translated,
          ttsText: tr.ttsText,
          ttsLang: tr.ttsLang,
          detectedLang: tr.detectedLang,
          detectedLangName: tr.detectedLangName,
          targetLang: tl,
          targetLangName: getLangName(tl),
          engine: tr.engine,
          timestamp,
        });
      }

      let selfResult = null;
      const senderClient = room.get(senderId);
      if (receivers.length === 0 && senderClient) {
        selfResult = await translateSmart(text, senderMode, senderClient.targetLang || "en");
        detectedLang = selfResult.detectedLang;
        detectedLangName = selfResult.detectedLangName;
      }

      if (senderClient) {
        sendSSE(senderClient.res, "message", {
          id: msgId,
          role: "outgoing",
          senderId,
          senderName,
          originalText: text,
          translatedText: selfResult ? selfResult.translated : null,
          ttsText: selfResult ? selfResult.ttsText : null,
          ttsLang: selfResult ? selfResult.ttsLang : null,
          detectedLang,
          detectedLangName,
          targetLang: selfResult ? senderClient.targetLang : null,
          targetLangName: selfResult ? getLangName(senderClient.targetLang) : null,
          deliveredCount: receivers.length,
          timestamp,
        });
      }

      return sendJson(res, 200, { ok: true, msgId, detectedLang, detectedLangName, deliveredCount: receivers.length });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message });
    }
  }

  // Optional WebRTC signaling
  if (req.method === "POST" && pathname === "/api/signal") {
    try {
      const body = await readJsonBody(req);
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const senderId = String(body.clientId || "").trim();
      const targetId = body.targetId ? String(body.targetId).trim() : null;
      const room = rooms.get(roomId);
      if (!room) return sendJson(res, 404, { ok: false, error: "Room not found" });
      if (targetId && room.has(targetId)) {
        sendSSE(room.get(targetId).res, "signal", { from: senderId, signal: body.signal });
      } else {
        broadcastRoom(roomId, "signal", { from: senderId, signal: body.signal }, senderId);
      }
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  // Free TTS Voice Proxy
  if (req.method === "GET" && pathname === "/api/tts") {
    const text = (parsed.searchParams.get("text") || "").trim();
    const lang = (parsed.searchParams.get("lang") || "en").trim();
    if (!text) {
      res.writeHead(400);
      return res.end("Missing text");
    }
    try {
      const chunks = splitTtsChunks(text, 180);
      const audioParts = [];
      for (const chunk of chunks) {
        const ttsUrl =
          "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" +
          encodeURIComponent(lang) +
          "&q=" +
          encodeURIComponent(chunk);
        const resp = await httpsGetBuffer(ttsUrl, { Referer: "https://translate.google.com/" });
        if (resp.status === 200 && resp.body.length > 0) audioParts.push(resp.body);
      }
      if (audioParts.length > 0) {
        const merged = Buffer.concat(audioParts);
        res.writeHead(200, {
          "Content-Type": "audio/mpeg",
          "Content-Length": merged.length,
          "Cache-Control": "no-store",
        });
        return res.end(merged);
      }
      res.writeHead(502);
      return res.end("TTS unavailable");
    } catch {
      res.writeHead(502);
      return res.end("TTS error");
    }
  }

  // Serve UI for /, /index.html, or direct room URLs like /9876543210
  const cleanPath = pathname.replace(/^\/+|\/+$/g, "");
  const isDirectRoomPath =
    cleanPath &&
    cleanPath !== "index.html" &&
    !cleanPath.startsWith("api/") &&
    !cleanPath.includes(".");
  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html" || isDirectRoomPath)) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML_PAGE);
  }

  res.writeHead(404);
  res.end("Not found");
});

// ============================================================================
// 4-PAGE MOBILE APP UI (SPLASH + SENDER + RECEIVER + LIVE CALL)
// ============================================================================
const HTML_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<meta name="theme-color" content="#6366f1" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<link rel="manifest" href="/manifest.json" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<title>BhashaBridge AI — Any Language to Speak AI</title>
<style>
  :root {
    --bg: #050814;
    --card: rgba(15, 23, 42, 0.92);
    --card-2: rgba(24, 34, 61, 0.95);
    --border: rgba(129, 140, 248, 0.24);
    --text: #f8fafc;
    --muted: #94a3b8;
    --primary: #6366f1;
    --green: #10b981;
    --red: #ef4444;
    --amber: #f59e0b;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Tamil", "Noto Sans Devanagari", sans-serif;
    background:
      radial-gradient(circle at 15% 10%, rgba(99,102,241,0.3) 0%, transparent 45%),
      radial-gradient(circle at 85% 20%, rgba(6,182,212,0.22) 0%, transparent 42%),
      linear-gradient(180deg, #070b19 0%, #03050d 100%);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    justify-content: center;
  }

  /* SPLASH SCREEN (Auto-hides after 3s via JS + CSS fallback) */
  .splash {
    position: fixed; inset: 0; z-index: 9999;
    background: radial-gradient(circle at center, #1e1b4b 0%, #050814 72%);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 12px; text-align: center; padding: 24px;
    transition: opacity 0.55s ease, visibility 0.55s ease;
    animation: splashAutoHide 0.5s ease 3s forwards;
  }
  .splash.fade-out { opacity: 0; visibility: hidden; pointer-events: none; }
  @keyframes splashAutoHide {
    0% { opacity: 1; visibility: visible; }
    99% { opacity: 0; visibility: visible; }
    100% { opacity: 0; visibility: hidden; pointer-events: none; display: none; }
  }
  .splash-logo {
    width: 102px; height: 102px; border-radius: 28px;
    box-shadow: 0 0 50px rgba(99,102,241,0.7), 0 0 85px rgba(6,182,212,0.35);
    animation: popIn 0.75s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .splash-title {
    font-size: 2rem; font-weight: 900; letter-spacing: -0.4px;
    background: linear-gradient(90deg, #fff, #a5b4fc, #67e8f9);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .splash-sub { font-size: 0.9rem; color: #cbd5e1; font-weight: 700; letter-spacing: 0.9px; text-transform: uppercase; }
  .splash-founder {
    margin-top: 8px; padding: 8px 20px; border-radius: 999px;
    background: linear-gradient(135deg, rgba(99,102,241,0.28), rgba(6,182,212,0.22));
    border: 1px solid rgba(165,180,252,0.5);
    font-size: 0.85rem; font-weight: 900; color: #fef08a; letter-spacing: 1px;
  }
  @keyframes popIn { 0% { transform: scale(0.65); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }

  .phone-shell {
    width: 100%; max-width: 520px; min-height: 100vh;
    display: flex; flex-direction: column; padding: 14px 14px 18px; gap: 14px;
  }
  .topbar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 12px; border-radius: 18px;
    background: var(--card); border: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 11px; }
  .app-icon { width: 44px; height: 44px; border-radius: 13px; overflow: hidden; flex-shrink: 0; box-shadow: 0 6px 20px rgba(99,102,241,0.45); }
  .brand h1 { font-size: 1.08rem; font-weight: 900; }
  .brand p { font-size: 0.7rem; color: #67e8f9; font-weight: 700; }
  .founder-tag {
    font-size: 0.66rem; padding: 4px 10px; border-radius: 999px;
    background: linear-gradient(135deg, rgba(99,102,241,0.28), rgba(6,182,212,0.22));
    border: 1px solid rgba(129,140,248,0.45); color: #fef08a; font-weight: 800;
  }
  .install-btn {
    border: 1px solid rgba(99,102,241,0.5); background: rgba(99,102,241,0.2);
    color: #c7d2fe; font-size: 0.72rem; font-weight: 700;
    padding: 6px 10px; border-radius: 999px; cursor: pointer;
  }
  .hidden { display: none !important; }

  .hero { text-align: center; padding: 14px 8px 4px; }
  .hero-pill {
    display: inline-block; font-size: 0.7rem; font-weight: 800; letter-spacing: 0.9px;
    text-transform: uppercase; padding: 5px 12px; border-radius: 999px;
    background: rgba(6,182,212,0.16); border: 1px solid rgba(6,182,212,0.38);
    color: #67e8f9; margin-bottom: 10px;
  }
  .hero h2 {
    font-size: 1.56rem; font-weight: 900; line-height: 1.22;
    background: linear-gradient(90deg, #fff, #c7d2fe);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .hero p { font-size: 0.84rem; color: var(--muted); margin-top: 8px; line-height: 1.45; }

  .role-grid { display: flex; flex-direction: column; gap: 14px; margin-top: 6px; }
  .role-card {
    background: linear-gradient(145deg, var(--card), var(--card-2));
    border: 1px solid var(--border); border-radius: 22px;
    padding: 20px; display: flex; align-items: center; gap: 16px;
    cursor: pointer; text-align: left; color: var(--text);
    transition: transform 0.12s ease, border-color 0.2s ease;
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
  }
  .role-card:active { transform: scale(0.98); }
  .role-badge { width: 58px; height: 58px; border-radius: 18px; flex-shrink: 0; display: grid; place-items: center; font-size: 27px; }
  .sender .role-badge { background: linear-gradient(135deg, #6366f1, #3b82f6); }
  .receiver .role-badge { background: linear-gradient(135deg, #10b981, #06b6d4); }
  .role-card h3 { font-size: 1.15rem; font-weight: 900; }
  .role-card p { font-size: 0.8rem; color: var(--muted); margin-top: 4px; line-height: 1.38; }
  .arrow { margin-left: auto; font-size: 1.4rem; color: #a5b4fc; }

  .panel {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 22px; padding: 18px; display: flex; flex-direction: column; gap: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  }
  .panel-head { display: flex; align-items: center; gap: 10px; }
  .back-btn { width: 36px; height: 36px; border-radius: 11px; border: 1px solid var(--border); background: var(--card-2); color: var(--text); font-size: 1.05rem; cursor: pointer; }
  .panel-head h2 { font-size: 1.15rem; font-weight: 800; }
  label { display: block; font-size: 0.76rem; color: var(--muted); font-weight: 700; margin-bottom: 6px; }
  input, select {
    width: 100%; padding: 12px 13px; border-radius: 13px;
    border: 1px solid rgba(148,163,184,0.24);
    background: #091022; color: var(--text); font-size: 0.95rem; outline: none;
  }
  input:focus, select:focus { border-color: var(--primary); }

  .link-box { background: #091022; border: 1px dashed rgba(99,102,241,0.6); border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
  .code-big { font-size: 1.32rem; font-weight: 900; letter-spacing: 1.5px; color: #a5b4fc; text-align: center; word-break: break-all; }
  .link-preview { font-size: 0.73rem; color: var(--muted); word-break: break-all; text-align: center; }

  .btn {
    width: 100%; border: none; border-radius: 14px; padding: 13px 16px;
    font-size: 0.95rem; font-weight: 800; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    color: white; transition: transform 0.1s ease;
  }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: linear-gradient(135deg, #6366f1, #4f46e5); }
  .btn-green { background: linear-gradient(135deg, #10b981, #059669); }
  .btn-wa { background: linear-gradient(135deg, #22c55e, #16a34a); }
  .btn-dark { background: var(--card-2); border: 1px solid var(--border); color: var(--text); }
  .btn-red { background: linear-gradient(135deg, #ef4444, #dc2626); }
  .btn-row { display: flex; gap: 10px; }

  .call-top {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 12px; border-radius: 15px;
    background: linear-gradient(90deg, rgba(99,102,241,0.18), rgba(6,182,212,0.16));
    border: 1px solid rgba(99,102,241,0.35); gap: 8px;
  }
  .status-line { display: flex; align-items: center; gap: 8px; font-size: 0.84rem; font-weight: 700; }
  .pulse { width: 10px; height: 10px; border-radius: 50%; background: var(--green); animation: pulse 1.4s infinite; }
  .pulse.idle { background: var(--muted); animation: none; }
  .pulse.speaking { background: var(--amber); }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(16,185,129,0.7); } 70% { box-shadow: 0 0 0 9px rgba(16,185,129,0); } 100% { box-shadow: 0 0 0 0 rgba(16,185,129,0); } }

  .roster { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip { font-size: 0.72rem; padding: 5px 9px; border-radius: 999px; background: var(--card-2); border: 1px solid var(--border); color: #e2e8f0; }
  .chip.me { border-color: rgba(99,102,241,0.55); color: #c7d2fe; }

  .feed { height: 280px; overflow-y: auto; display: flex; flex-direction: column; gap: 9px; padding: 10px; border-radius: 14px; background: #070b18; border: 1px solid rgba(148,163,184,0.12); }
  .msg { max-width: 88%; padding: 9px 12px; border-radius: 14px; display: flex; flex-direction: column; gap: 4px; font-size: 0.94rem; line-height: 1.4; }
  .msg.in { align-self: flex-start; background: #1e293b; border-bottom-left-radius: 4px; }
  .msg.out { align-self: flex-end; background: #312e81; border-bottom-right-radius: 4px; }
  .meta { font-size: 0.69rem; color: var(--muted); display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .badge { font-size: 0.65rem; padding: 2px 6px; border-radius: 999px; background: rgba(6,182,212,0.16); color: #67e8f9; border: 1px solid rgba(6,182,212,0.35); font-weight: 700; }
  .orig { font-size: 0.77rem; color: #cbd5e1; opacity: 0.82; border-top: 1px dashed rgba(148,163,184,0.24); padding-top: 3px; }
  .interim { font-size: 0.8rem; color: #93c5fd; min-height: 18px; font-style: italic; padding: 0 4px; }

  .mic-fab {
    width: 100%; border-radius: 16px; padding: 15px; font-size: 1rem; font-weight: 800;
    border: none; cursor: pointer; color: white;
    background: linear-gradient(135deg, #6366f1, #06b6d4);
    box-shadow: 0 8px 24px rgba(99,102,241,0.45);
  }
  .mic-fab.on { background: linear-gradient(135deg, #ef4444, #dc2626); }
  .lang-mini { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .lang-mini select { padding: 9px 10px; font-size: 0.82rem; }
  .chk-row { display: flex; justify-content: space-between; font-size: 0.76rem; color: #cbd5e1; gap: 8px; flex-wrap: wrap; }
  .chk-row label { display: inline-flex; align-items: center; gap: 5px; margin: 0; font-weight: 500; cursor: pointer; }
  .chk-row input { width: 15px; height: 15px; }

  .footer { margin-top: auto; text-align: center; padding: 10px 8px 4px; font-size: 0.76rem; color: var(--muted); }
  .footer b { color: #fef08a; font-weight: 900; letter-spacing: 0.6px; }
</style>
</head>
<body>

<div id="splashScreen" class="splash">
  <img src="/icon.svg" alt="Kalidas Logo" class="splash-logo" />
  <div class="splash-title">BhashaBridge AI</div>
  <div class="splash-sub">Any Language to Speak AI</div>
  <div class="splash-founder">FOUNDER: KALIDAS</div>
</div>

<div class="phone-shell">
  <div class="topbar">
    <div class="brand">
      <div class="app-icon"><img src="/icon.svg" alt="Logo" style="width:100%;height:100%;display:block;" /></div>
      <div>
        <h1>BhashaBridge AI</h1>
        <p>Any Language to Speak AI</p>
      </div>
    </div>
    <div style="display:flex; gap:6px; align-items:center;">
      <span class="founder-tag">Founder: Kalidas</span>
      <button id="installBtn" class="install-btn hidden" onclick="installPWA()">📲 Install</button>
    </div>
  </div>

  <!-- PAGE 1: HOME -->
  <div id="homeScreen">
    <div class="hero">
      <span class="hero-pill">🌐 Any Language to Speak AI</span>
      <h2>Speak Your Language.<br/>Hear Theirs Live.</h2>
      <p>Tamil ⇄ Tanglish ⇄ Hindi ⇄ English ⇄ Any Language.<br/>Unlimited 2+ Hr Live AI Voice Bridge.</p>
    </div>

    <div class="role-grid">
      <button class="role-card sender" onclick="openSender()">
        <div class="role-badge">📤</div>
        <div>
          <h3>SENDER</h3>
          <p>Create any-digit call code &amp; share on WhatsApp. Speak in your language!</p>
        </div>
        <span class="arrow">›</span>
      </button>

      <button class="role-card receiver" onclick="openReceiver()">
        <div class="role-badge">📥</div>
        <div>
          <h3>RECEIVER</h3>
          <p>Paste WhatsApp link or any-digit code, pick your language &amp; talk live!</p>
        </div>
        <span class="arrow">›</span>
      </button>
    </div>
  </div>

  <!-- PAGE 2: SENDER -->
  <div id="senderScreen" class="panel hidden">
    <div class="panel-head">
      <button class="back-btn" onclick="goHome()">←</button>
      <h2>📤 Sender Setup</h2>
    </div>

    <div>
      <label>Your Name</label>
      <input id="senderName" type="text" placeholder="e.g. Kalidas" />
    </div>

    <div>
      <label>My Language (Speak &amp; Hear)</label>
      <select id="senderLang"></select>
    </div>

    <div>
      <label>Display Mode</label>
      <select id="senderMode">
        <option value="voice_text" selected>🔊+💬 Voice + Text (Recommended)</option>
        <option value="voice_only">🔊 Voice Only</option>
      </select>
    </div>

    <div>
      <label>Call Code (Enter ANY digits / length you want!)</label>
      <input id="senderCustomCode" type="text" placeholder="e.g. 9876543210" oninput="onCustomCodeInput()" />
    </div>

    <div class="link-box">
      <div class="code-big" id="senderRoomCode">10000001</div>
      <div class="link-preview" id="senderLinkPreview"></div>
      <div class="btn-row">
        <button class="btn btn-wa" onclick="shareWhatsApp()">💬 WhatsApp</button>
        <button class="btn btn-dark" style="width:auto; padding:12px 13px;" onclick="copySenderCode()">🔢 Copy Code</button>
        <button class="btn btn-dark" style="width:auto; padding:12px 13px;" onclick="copySenderLink()">🔗 Copy URL</button>
      </div>
    </div>

    <button class="btn btn-primary" onclick="startAsSender()">📞 Start Live AI Call</button>
    <button class="btn btn-dark" style="padding:9px; font-size:0.8rem;" onclick="regenerateRoom()">🔄 Generate New 8-Digit Code</button>
  </div>

  <!-- PAGE 3: RECEIVER -->
  <div id="receiverScreen" class="panel hidden">
    <div class="panel-head">
      <button class="back-btn" onclick="goHome()">←</button>
      <h2>📥 Receiver Setup</h2>
    </div>

    <div>
      <label>Paste WhatsApp Link OR Any-Digit Call Code</label>
      <input id="receiverInput" type="text" placeholder="Paste link or any call code..." />
    </div>

    <div>
      <label>Your Name</label>
      <input id="receiverName" type="text" placeholder="e.g. Rahul" />
    </div>

    <div>
      <label>My Language (Speak &amp; Hear)</label>
      <select id="receiverLang"></select>
    </div>

    <div>
      <label>Display Mode</label>
      <select id="receiverMode">
        <option value="voice_text" selected>🔊+💬 Voice + Text (Recommended)</option>
        <option value="voice_only">🔊 Voice Only</option>
      </select>
    </div>

    <button class="btn btn-green" onclick="startAsReceiver()">🔗 Join Live Call</button>
  </div>

  <!-- PAGE 4: ACTIVE LIVE CALL -->
  <div id="callScreen" class="panel hidden">
    <div class="call-top">
      <div class="status-line">
        <div id="aiPulse" class="pulse idle"></div>
        <span id="aiStatus">Ready</span>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <span class="chip" id="roomBadge" style="max-width:110px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Room</span>
        <button class="btn btn-wa" style="width:auto; padding:6px 10px; font-size:0.74rem; border-radius:10px;" onclick="shareWhatsApp()">WhatsApp</button>
        <button class="btn btn-red" style="width:auto; padding:6px 10px; font-size:0.74rem; border-radius:10px;" onclick="leaveCall()">End</button>
      </div>
    </div>

    <div class="lang-mini">
      <div>
        <label>I Speak In</label>
        <select id="liveSpeakLang" onchange="onLiveSpeakChange()"></select>
      </div>
      <div>
        <label>I Hear In</label>
        <select id="liveTargetLang" onchange="onLiveTargetChange()"></select>
      </div>
    </div>

    <div class="roster" id="rosterBox"></div>
    <div id="waitingBanner" class="hidden" style="background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.45); color:#fde68a; border-radius:12px; padding:9px 12px; font-size:0.78rem; text-align:center;">
      ⏳ <b>Waiting for the other person to join code <span id="waitRoomCode"></span>...</b> Share on WhatsApp!
    </div>
    <div class="feed" id="feed"></div>
    <div class="interim" id="interimText"></div>

    <button id="micBtn" class="mic-fab" onclick="toggleMic()">🎤 Tap to Start Speaking</button>

    <div class="chk-row">
      <label><input type="checkbox" id="autoSpeakChk" checked /> AI Auto-Voice</label>
      <label><input type="checkbox" id="pauseMicOnSpeak" checked /> Pause Mic While Speaking</label>
      <label style="color:#a5b4fc;" onclick="toggleDisplayMode()">👁 <span id="modeLbl">Mode: Voice + Text</span></label>
    </div>
    <div class="btn-row">
      <button id="recBtn" type="button" class="btn btn-dark" style="padding:9px; font-size:0.8rem;" onclick="toggleRecording()">⏺ Record Audio</button>
      <button type="button" class="btn btn-dark" style="padding:9px; font-size:0.8rem;" onclick="downloadTranscript()">📄 Save Transcript</button>
    </div>

    <form class="btn-row" onsubmit="sendTyped(event)">
      <input id="typeInput" type="text" placeholder="Type in Tamil, Tanglish, Hindi, English..." />
      <button class="btn btn-green" style="width:auto; padding:0 18px;" type="submit">Send</button>
    </form>
  </div>

  <div class="footer">
    Any Language to Speak AI • Founded by <b>KALIDAS</b>
  </div>
</div>

<audio id="remoteAudio" autoplay playsinline></audio>

<script>
  const LANGS = [
    ["ta", "ta-IN", "Tamil (தமிழ்)"],
    ["tanglish", "tanglish", "Tanglish (Tamil in English)"],
    ["hi", "hi-IN", "Hindi (हिन्दी)"],
    ["en", "en-IN", "English (India)"],
    ["te", "te-IN", "Telugu (తెలుగు)"],
    ["ml", "ml-IN", "Malayalam (മലയാളം)"],
    ["kn", "kn-IN", "Kannada (ಕನ್ನಡ)"],
    ["bn", "bn-IN", "Bengali (বাংলা)"],
    ["mr", "mr-IN", "Marathi (मराठी)"],
    ["gu", "gu-IN", "Gujarati (ગુજરાતી)"],
    ["pa", "pa-IN", "Punjabi (ਪੰਜਾਬੀ)"],
    ["ur", "ur-PK", "Urdu (اردو)"],
    ["si", "si-LK", "Sinhala (සිංහල)"],
    ["ar", "ar-SA", "Arabic (العربية)"],
    ["fr", "fr-FR", "French (Français)"],
    ["es", "es-ES", "Spanish (Español)"],
    ["de", "de-DE", "German (Deutsch)"],
    ["it", "it-IT", "Italian (Italiano)"],
    ["pt", "pt-BR", "Portuguese (Português)"],
    ["ru", "ru-RU", "Russian (Русский)"],
    ["ja", "ja-JP", "Japanese (日本語)"],
    ["ko", "ko-KR", "Korean (한국어)"],
    ["zh-CN", "zh-CN", "Chinese (中文)"],
    ["th", "th-TH", "Thai (ไทย)"],
    ["vi", "vi-VN", "Vietnamese (Tiếng Việt)"],
    ["id", "id-ID", "Indonesian (Bahasa)"],
    ["tr", "tr-TR", "Turkish (Türkçe)"],
    ["ms", "ms-MY", "Malay (Bahasa Melayu)"],
    ["ne", "ne-NP", "Nepali (नेपाली)"]
  ];

  function fillLangSelect(id, useSpeechCode, defaultVal) {
    const sel = document.getElementById(id);
    sel.innerHTML = "";
    for (const [tl, sl, label] of LANGS) {
      const opt = document.createElement("option");
      opt.value = useSpeechCode ? sl : tl;
      opt.textContent = label;
      if (opt.value === defaultVal) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  fillLangSelect("senderLang", false, "ta");
  fillLangSelect("receiverLang", false, "hi");
  fillLangSelect("liveSpeakLang", true, "ta-IN");
  fillLangSelect("liveTargetLang", false, "ta");

  function targetToSpeech(tl) {
    const found = LANGS.find(([t]) => t === tl);
    return found ? found[1] : "en-IN";
  }

  let deferredPrompt = null;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.getElementById("installBtn").classList.remove("hidden");
  });
  async function installPWA() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    document.getElementById("installBtn").classList.add("hidden");
  }

  setTimeout(function () {
    var sp = document.getElementById("splashScreen");
    if (sp) {
      sp.classList.add("fade-out");
      setTimeout(function () { sp.style.display = "none"; }, 600);
    }
  }, 3000);

  let state = {
    roomId: "",
    clientId: "",
    name: "",
    role: "sender",
    speakLang: "ta-IN",
    targetLang: "ta",
    es: null,
    recognition: null,
    micOn: false,
    aiSpeaking: false,
    ttsQueue: [],
    ttsPlaying: false,
    rawAudioOn: false,
    pc: null,
    localStream: null,
    wakeLock: null,
    audioUnlocked: false,
    displayMode: "voice_text",
    mediaRecorder: null,
    recChunks: [],
    recording: false,
    transcriptLog: [],
    speechBuffer: "",
    speechTimer: null,
  };

  function flushSpeechBuffer() {
    if (state.speechTimer) {
      clearTimeout(state.speechTimer);
      state.speechTimer = null;
    }
    const text = (state.speechBuffer || "").trim();
    state.speechBuffer = "";
    const el = document.getElementById("interimText");
    if (el) el.textContent = "";
    if (text) sendSpokenText(text);
  }

  function unlockAudio() {
    if (state.audioUnlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const ctx = new AC();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }
      state.audioUnlocked = true;
    } catch {}
  }

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator && !state.wakeLock) {
        state.wakeLock = await navigator.wakeLock.request("screen");
        state.wakeLock.addEventListener("release", () => { state.wakeLock = null; });
      }
    } catch {}
  }

  function releaseWakeLock() {
    try {
      if (state.wakeLock) { state.wakeLock.release(); state.wakeLock = null; }
    } catch {}
  }

  function showOnly(id) {
    for (const s of ["homeScreen", "senderScreen", "receiverScreen", "callScreen"]) {
      document.getElementById(s).classList.toggle("hidden", s !== id);
    }
  }

  function goHome() { showOnly("homeScreen"); }

  function regenerateRoom() {
    state.roomId = String(Math.floor(10000000 + Math.random() * 90000000));
    document.getElementById("senderCustomCode").value = state.roomId;
    document.getElementById("senderRoomCode").textContent = state.roomId;
    document.getElementById("senderLinkPreview").textContent = getShareUrl();
  }

  function onCustomCodeInput() {
    const val = document.getElementById("senderCustomCode").value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 64);
    state.roomId = val || "10000001";
    document.getElementById("senderRoomCode").textContent = state.roomId;
    document.getElementById("senderLinkPreview").textContent = getShareUrl();
  }

  function getShareUrl() {
    return location.origin + "/?room=" + encodeURIComponent(state.roomId);
  }

  function openSender() {
    if (!document.getElementById("senderName").value) document.getElementById("senderName").value = "Kalidas";
    regenerateRoom();
    showOnly("senderScreen");
  }

  function openReceiver() {
    if (!document.getElementById("receiverName").value) document.getElementById("receiverName").value = "Receiver";
    showOnly("receiverScreen");
  }

  function shareWhatsApp() {
    const url = getShareUrl();
    const text = "Join my Live AI Translated Call on BhashaBridge AI!\\nRoom Code: " + state.roomId + "\\nOpen link: " + url;
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
  }

  function copySenderCode() {
    navigator.clipboard?.writeText(state.roomId).then(
      () => alert("Call Code copied: " + state.roomId),
      () => prompt("Copy Call Code:", state.roomId)
    );
  }

  function copySenderLink() {
    const url = getShareUrl();
    navigator.clipboard?.writeText(url).then(
      () => alert("Direct Call URL copied!\\n" + url),
      () => prompt("Copy this URL:", url)
    );
  }

  function extractRoomCode(input) {
    const raw = (input || "").trim();
    if (!raw) return "";
    try {
      const u = new URL(raw);
      const r = u.searchParams.get("room");
      if (r) return r.trim().toUpperCase().slice(0, 64);
      const seg = u.pathname.replace(/^[/]+|[/]+$/g, "").split("/").pop();
      if (seg && seg !== "index.html") return seg.toUpperCase().slice(0, 64);
    } catch {}
    const m = raw.match(/room=([A-Za-z0-9_-]+)/i);
    if (m) return m[1].toUpperCase().slice(0, 64);
    return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 64);
  }

  async function startAsSender() {
    const name = document.getElementById("senderName").value.trim() || "Kalidas";
    const lang = document.getElementById("senderLang").value;
    const mode = document.getElementById("senderMode").value;
    try {
      const chk = await fetch("/api/check-room?room=" + encodeURIComponent(state.roomId)).then((r) => r.json());
      if (chk && chk.senderActive) {
        alert("Call Code " + state.roomId + " is already in use by another Sender! Generating a new code...");
        regenerateRoom();
        return;
      }
    } catch {}
    state.displayMode = mode;
    joinRoom({ roomId: state.roomId, name, role: "sender", targetLang: lang });
  }

  function startAsReceiver() {
    const roomId = extractRoomCode(document.getElementById("receiverInput").value);
    if (!roomId) { alert("Please paste the WhatsApp link or Call Code!"); return; }
    const name = document.getElementById("receiverName").value.trim() || "Receiver";
    const lang = document.getElementById("receiverLang").value;
    state.displayMode = document.getElementById("receiverMode").value;
    joinRoom({ roomId, name, role: "receiver", targetLang: lang });
  }

  const urlParams = new URLSearchParams(location.search);
  const pathSeg = location.pathname.replace(/^[/]+|[/]+$/g, "").split("/").pop();
  const invitedRoom = urlParams.get("room") || (pathSeg && pathSeg !== "index.html" ? pathSeg : "");
  if (invitedRoom) {
    document.getElementById("receiverInput").value = invitedRoom.toUpperCase().slice(0, 64);
    openReceiver();
  }

  function setAiState(text, mode = "idle") {
    document.getElementById("aiStatus").textContent = text;
    document.getElementById("aiPulse").className = "pulse" + (mode === "idle" ? " idle" : mode === "speaking" ? " speaking" : "");
  }

  function joinRoom({ roomId, name, role, targetLang }) {
    unlockAudio();
    state.roomId = roomId;
    state.name = name;
    state.role = role;
    state.targetLang = targetLang;
    state.speakLang = targetToSpeech(targetLang);
    state.clientId = "c_" + Math.random().toString(36).slice(2, 10);

    document.getElementById("liveSpeakLang").value = state.speakLang;
    document.getElementById("liveTargetLang").value = state.targetLang;
    document.getElementById("roomBadge").textContent = roomId;
    document.getElementById("modeLbl").textContent = state.displayMode === "voice_only" ? "Mode: Voice Only" : "Mode: Voice + Text";
    state.transcriptLog = [];

    const es = new EventSource(
      "/api/events?room=" + encodeURIComponent(roomId) +
      "&clientId=" + encodeURIComponent(state.clientId) +
      "&name=" + encodeURIComponent(name) +
      "&role=" + encodeURIComponent(role) +
      "&targetLang=" + encodeURIComponent(targetLang)
    );
    state.es = es;

    es.addEventListener("joined", (e) => {
      const d = JSON.parse(e.data);
      showOnly("callScreen");
      requestWakeLock();
      setAiState("Connected • Tap Mic", "idle");
      renderRoster(d.participants);
      addNote("Connected to " + roomId + ". Tap mic or type below!");
    });

    es.addEventListener("participants", (e) => {
      const d = JSON.parse(e.data);
      renderRoster(d.participants);
      if (d.joined) addNote(d.joined.name + " joined the call.");
      if (d.left) addNote(d.left.name + " left the call.");
    });

    es.addEventListener("message", async (e) => {
      const msg = JSON.parse(e.data);
      // Upgrade to Google Neural Translate directly from the user's phone whenever cloud server fell back to MyMemory/original
      const needsClientTr =
        msg.originalText &&
        msg.targetLang &&
        msg.engine !== "google-free" &&
        msg.engine !== "direct-same";
      if (needsClientTr) {
        const tl = msg.targetLang === "tanglish" ? "ta" : msg.targetLang;
        let translated = "";
        try {
          const r = await fetch(
            "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" +
              encodeURIComponent(tl) +
              "&dt=t&q=" +
              encodeURIComponent(msg.originalText)
          );
          if (r.ok) {
            const j = await r.json();
            translated = Array.isArray(j[0]) ? j[0].map((p) => (p && p[0] ? p[0] : "")).join("").trim() : "";
            if (typeof j[2] === "string" && j[2]) msg.detectedLangName = j[2].toUpperCase();
          }
        } catch {}
        if (!translated || translated === msg.originalText.trim()) {
          try {
            const sl = /[\u0B80-\u0BFF]/.test(msg.originalText) ? "ta" : /[\u0900-\u097F]/.test(msg.originalText) ? "hi" : "en";
            if (sl !== tl) {
              const r2 = await fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(msg.originalText) + "&langpair=" + encodeURIComponent(sl + "|" + tl));
              if (r2.ok) {
                const j2 = await r2.json();
                const t2 = j2 && j2.responseData && j2.responseData.translatedText;
                if (t2 && t2.trim()) translated = t2.trim();
              }
            }
          } catch {}
        }
        if (translated) {
          msg.translatedText = translated;
          msg.ttsText = translated;
          msg.ttsLang = tl;
        }
      }
      renderMessage(msg);
      const voiceText = msg.ttsText || msg.translatedText;
      const voiceLang = msg.ttsLang || msg.targetLang;
      if (msg.role === "incoming" && document.getElementById("autoSpeakChk").checked) {
        enqueueTTS(voiceText, voiceLang);
      }
      if (msg.role === "outgoing" && msg.translatedText && document.getElementById("autoSpeakChk").checked) {
        enqueueTTS(voiceText, voiceLang);
      }
    });

    es.addEventListener("error_msg", (e) => {
      const d = JSON.parse(e.data);
      alert(d.error || "Cannot join room.");
      leaveCall();
    });

    es.addEventListener("kicked", (e) => {
      const d = JSON.parse(e.data);
      alert(d.reason || "You were removed from the call by the Sender.");
      leaveCall();
    });

    es.addEventListener("signal", (e) => handleWebRTCSignal(JSON.parse(e.data)));
    es.onerror = () => setAiState("Reconnecting...", "idle");
  }

  function toggleDisplayMode() {
    state.displayMode = state.displayMode === "voice_only" ? "voice_text" : "voice_only";
    document.getElementById("modeLbl").textContent = state.displayMode === "voice_only" ? "Mode: Voice Only" : "Mode: Voice + Text";
    addNote(state.displayMode === "voice_only" ? "Switched to Voice-Only mode (AI speaks without text clutter)." : "Switched to Voice + Text mode.");
  }

  async function kickParticipant(targetId, targetName) {
    if (!confirm("Hang up / remove " + targetName + " from this call?")) return;
    await fetch("/api/kick", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: state.roomId, senderId: state.clientId, targetId }),
    });
  }

  async function toggleRecording() {
    const btn = document.getElementById("recBtn");
    if (state.recording && state.mediaRecorder) {
      state.mediaRecorder.stop();
      state.recording = false;
      btn.textContent = "⏺ Record Audio";
      btn.style.background = "";
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.recChunks = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) state.recChunks.push(ev.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(state.recChunks, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "BhashaBridge-" + state.roomId + "-" + Date.now() + ".webm";
        a.click();
        addNote("Recording saved!");
      };
      mr.start();
      state.mediaRecorder = mr;
      state.recording = true;
      btn.textContent = "⏹ Stop & Save Recording";
      btn.style.background = "#dc2626";
      addNote("Recording started...");
    } catch (e) {
      alert("Microphone recording permission denied or unavailable: " + e.message);
    }
  }

  function downloadTranscript() {
    if (!state.transcriptLog.length) {
      alert("No conversation messages yet to save.");
      return;
    }
    const text = "BhashaBridge AI — Call Transcript (Room: " + state.roomId + ")\\nFounded by Kalidas\\n\\n" + state.transcriptLog.join("\\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "BhashaBridge-Transcript-" + state.roomId + ".txt";
    a.click();
  }

  function leaveCall() {
    stopMic();
    stopRawAudio();
    releaseWakeLock();
    if (state.es) { state.es.close(); state.es = null; }
    state.ttsQueue = [];
    document.getElementById("feed").innerHTML = "";
    goHome();
  }

  function renderRoster(list) {
    const box = document.getElementById("rosterBox");
    box.innerHTML = "";
    const count = (list || []).length;
    for (const p of list || []) {
      const el = document.createElement("div");
      el.className = "chip" + (p.id === state.clientId ? " me" : "");
      const lbl = document.createElement("span");
      lbl.textContent = (p.id === state.clientId ? "You" : p.name) + " (" + p.role + "): " + p.targetLangName;
      el.appendChild(lbl);
      if (state.role === "sender" && p.id !== state.clientId) {
        const kick = document.createElement("button");
        kick.type = "button";
        kick.textContent = " ✕";
        kick.title = "Hang up / Kick " + p.name;
        kick.style.cssText = "margin-left:6px; border:none; background:#ef4444; color:#fff; border-radius:999px; padding:1px 6px; font-size:0.68rem; font-weight:800; cursor:pointer;";
        kick.onclick = () => kickParticipant(p.id, p.name);
        el.appendChild(kick);
      }
      box.appendChild(el);
    }
    const banner = document.getElementById("waitingBanner");
    if (banner) {
      document.getElementById("waitRoomCode").textContent = state.roomId;
      banner.classList.toggle("hidden", count >= 2);
    }
  }

  function addNote(text) {
    const feed = document.getElementById("feed");
    const el = document.createElement("div");
    el.style.cssText = "text-align:center; font-size:0.72rem; color:#94a3b8; padding:4px 0;";
    el.textContent = text;
    feed.appendChild(el);
    feed.scrollTop = feed.scrollHeight;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  }

  function renderMessage(msg) {
    const who = msg.role === "incoming" ? msg.senderName : "You";
    const mainText = msg.role === "incoming" ? msg.translatedText : msg.originalText;
    state.transcriptLog.push("[" + who + "] " + mainText + (msg.originalText && msg.originalText !== mainText ? " (Orig: " + msg.originalText + ")" : ""));

    if (state.displayMode === "voice_only") {
      addNote("🔊 " + who + " spoke (" + (msg.detectedLangName || "Auto") + " → AI Voice)");
      return;
    }

    const feed = document.getElementById("feed");
    const div = document.createElement("div");
    div.className = "msg " + (msg.role === "incoming" ? "in" : "out");

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.innerHTML = "<b>" + escapeHtml(who) + "</b>";

    if (msg.detectedLangName) {
      const b = document.createElement("span");
      b.className = "badge";
      b.textContent = msg.role === "incoming"
        ? msg.detectedLangName + " → " + msg.targetLangName
        : "Detected: " + msg.detectedLangName;
      meta.appendChild(b);
    }

    const main = document.createElement("div");
    main.textContent = msg.role === "incoming" ? msg.translatedText : msg.originalText;
    div.appendChild(meta);
    div.appendChild(main);

    if (msg.role === "incoming" && msg.originalText && msg.originalText !== msg.translatedText) {
      const o = document.createElement("div");
      o.className = "orig";
      o.textContent = "Original: " + msg.originalText;
      div.appendChild(o);
    } else if (msg.role === "outgoing" && msg.translatedText) {
      const o = document.createElement("div");
      o.className = "orig";
      o.textContent = "AI (" + msg.targetLangName + "): " + msg.translatedText;
      div.appendChild(o);
    }

    if (msg.role === "incoming" && msg.translatedText) {
      const replay = document.createElement("button");
      replay.type = "button";
      replay.style.cssText = "align-self:flex-start; margin-top:4px; border:1px solid rgba(99,102,241,0.45); background:rgba(99,102,241,0.18); color:#c7d2fe; border-radius:999px; padding:3px 10px; font-size:0.72rem; cursor:pointer;";
      replay.textContent = "🔊 Play Voice";
      replay.onclick = () => { unlockAudio(); enqueueTTS(msg.ttsText || msg.translatedText, msg.ttsLang || msg.targetLang); };
      div.appendChild(replay);
    }

    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  function onLiveSpeakChange() {
    state.speakLang = document.getElementById("liveSpeakLang").value;
    if (state.micOn) { stopMic(); setTimeout(startMic, 150); }
  }

  async function onLiveTargetChange() {
    state.targetLang = document.getElementById("liveTargetLang").value;
    await fetch("/api/update-lang", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: state.roomId, clientId: state.clientId, targetLang: state.targetLang }),
    });
  }

  async function sendSpokenText(text) {
    const clean = text.trim();
    if (!clean) return;
    setAiState("Translating...", "active");
    try {
      await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: state.roomId,
          clientId: state.clientId,
          name: state.name,
          speakLang: state.speakLang,
          text: clean,
        }),
      });
    } catch {
      addNote("Network error sending message.");
    }
    if (!state.aiSpeaking) setAiState(state.micOn ? "Listening Live..." : "Connected • Tap Mic", state.micOn ? "active" : "idle");
  }

  function sendTyped(e) {
    e.preventDefault();
    const inp = document.getElementById("typeInput");
    if (!inp.value.trim()) return;
    sendSpokenText(inp.value);
    inp.value = "";
  }

  function toggleMic() {
    if (state.micOn) stopMic();
    else startMic();
  }

  function startMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      alert("Speech Recognition requires Google Chrome/Edge (or type below).");
      return;
    }
    const rec = new SR();
    rec.lang = state.speakLang === "tanglish" ? "ta-IN" : state.speakLang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = () => {
      state.micOn = true;
      rec._seenFinal = new Set();
      const btn = document.getElementById("micBtn");
      btn.textContent = "⏹ Listening... (Tap to Mute)";
      btn.classList.add("on");
      setAiState("Listening Live...", "active");
    };

    rec.onresult = (event) => {
      if (!rec._seenFinal) rec._seenFinal = new Set();
      let interim = "";
      const now = Date.now();
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) {
          if (rec._seenFinal.has(i)) continue;
          rec._seenFinal.add(i);
          const chunk = (r[0].transcript || "").trim();
          if (!chunk) continue;
          // Deduplicate Android Web Speech API repeated final chunks
          if (state.lastMicChunk === chunk.toLowerCase() && (now - (state.lastMicChunkAt || 0)) < 3500) {
            continue;
          }
          state.lastMicChunk = chunk.toLowerCase();
          state.lastMicChunkAt = now;

          if (state.displayMode === "voice_only") {
            document.getElementById("interimText").textContent = "";
            sendSpokenText(chunk);
          } else {
            const bufLower = (state.speechBuffer || "").toLowerCase();
            if (!bufLower.endsWith(chunk.toLowerCase())) {
              state.speechBuffer = (state.speechBuffer ? state.speechBuffer + " " + chunk : chunk).trim();
            }
          }
        } else {
          interim += r[0].transcript;
        }
      }
      if (state.displayMode === "voice_only") {
        if (interim) document.getElementById("interimText").textContent = "🎙 Live Call: " + interim;
      } else {
        const preview = [state.speechBuffer, interim.trim()].filter(Boolean).join(" ");
        if (preview) {
          document.getElementById("interimText").textContent = "🎙 Waiting 5s pause to send: " + preview;
          if (state.speechTimer) clearTimeout(state.speechTimer);
          state.speechTimer = setTimeout(flushSpeechBuffer, 5000);
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === "not-allowed") {
        addNote("Mic permission denied. Please allow microphone.");
        stopMic();
      } else if (e.error === "aborted" || e.error === "audio-capture") {
        addNote("Mic conflict (" + e.error + "): On one PC, only 1 tab can hold the mic — type in the 2nd tab or use 2 phones.");
      }
    };

    rec.onend = () => {
      if (state.micOn && !(state.aiSpeaking && document.getElementById("pauseMicOnSpeak").checked)) {
        try { rec.start(); } catch {}
      }
    };

    state.recognition = rec;
    try { rec.start(); } catch {}
  }

  function stopMic() {
    state.micOn = false;
    flushSpeechBuffer();
    const btn = document.getElementById("micBtn");
    btn.textContent = "🎤 Tap to Start Speaking";
    btn.classList.remove("on");
    document.getElementById("interimText").textContent = "";
    if (state.recognition) {
      try { state.recognition.onend = null; state.recognition.stop(); } catch {}
      state.recognition = null;
    }
    if (!state.aiSpeaking) setAiState("Connected • Tap Mic", "idle");
  }

  function enqueueTTS(text, lang) {
    if (!text) return;
    state.ttsQueue.push({ text, lang });
    if (!state.ttsPlaying) processTTSQueue();
  }

  async function processTTSQueue() {
    if (state.ttsQueue.length === 0) {
      state.ttsPlaying = false;
      state.aiSpeaking = false;
      if (state.micOn && document.getElementById("pauseMicOnSpeak").checked && state.recognition) {
        try { state.recognition.start(); } catch {}
      }
      setAiState(state.micOn ? "Listening Live..." : "Connected • Tap Mic", state.micOn ? "active" : "idle");
      return;
    }
    state.ttsPlaying = true;
    state.aiSpeaking = true;
    setAiState("AI Speaking...", "speaking");
    if (state.micOn && document.getElementById("pauseMicOnSpeak").checked && state.recognition) {
      try { state.recognition.stop(); } catch {}
    }
    const item = state.ttsQueue.shift();
    const ok = await playServerTTS(item.text, item.lang);
    if (!ok) await playBrowserTTS(item.text, item.lang);
    processTTSQueue();
  }

  function playServerTTS(text, lang) {
    return new Promise((resolve) => {
      const a = new Audio("/api/tts?lang=" + encodeURIComponent(lang) + "&text=" + encodeURIComponent(text));
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      a.onended = () => fin(true);
      a.onerror = () => fin(false);
      a.play().catch(() => fin(false));
      setTimeout(() => fin(false), 18000);
    });
  }

  function playBrowserTTS(text, lang) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.onend = resolve;
      u.onerror = resolve;
      speechSynthesis.speak(u);
    });
  }

  async function sendSignal(signal) {
    await fetch("/api/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: state.roomId, clientId: state.clientId, signal }),
    });
  }

  function createPeerConnection() {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pc.onicecandidate = (e) => { if (e.candidate) sendSignal({ type: "candidate", candidate: e.candidate }); };
    pc.ontrack = (e) => { document.getElementById("remoteAudio").srcObject = e.streams[0]; };
    state.pc = pc;
    return pc;
  }

  async function toggleRawAudio() {
    if (state.rawAudioOn) return stopRawAudio();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.localStream = s;
      const pc = createPeerConnection();
      s.getTracks().forEach((t) => pc.addTrack(t, s));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal({ type: "offer", sdp: offer });
      state.rawAudioOn = true;
      document.getElementById("rawLbl").textContent = "Raw Voice: ON";
    } catch (e) {
      addNote("WebRTC error: " + e.message);
    }
  }

  function stopRawAudio() {
    state.rawAudioOn = false;
    document.getElementById("rawLbl").textContent = "Raw Voice: OFF";
    if (state.localStream) { state.localStream.getTracks().forEach((t) => t.stop()); state.localStream = null; }
    if (state.pc) { state.pc.close(); state.pc = null; }
  }

  async function handleWebRTCSignal({ signal }) {
    try {
      if (signal.type === "offer") {
        const pc = state.pc || createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        if (!state.localStream) {
          try {
            state.localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            state.localStream.getTracks().forEach((t) => pc.addTrack(t, state.localStream));
            state.rawAudioOn = true;
            document.getElementById("rawLbl").textContent = "Raw Voice: ON";
          } catch {}
        }
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        await sendSignal({ type: "answer", sdp: ans });
      } else if (signal.type === "answer" && state.pc) {
        await state.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      } else if (signal.type === "candidate" && state.pc) {
        await state.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    } catch {}
  }
</script>
</body>
</html>`;

server.listen(PORT, "0.0.0.0", () => {
  console.log("");
  console.log("====================================================");
  console.log("  BHASHABRIDGE AI — ANY LANGUAGE TO SPEAK AI");
  console.log("  FOUNDER: KALIDAS");
  console.log("====================================================");
  console.log(`  Local:   http://localhost:${PORT}`);
  for (const ip of getLocalIPs()) console.log(`  Network: http://${ip}:${PORT}`);
  console.log("====================================================");
  console.log("");
});
