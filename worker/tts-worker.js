// ============================================================
// 自然语音 Worker (Cloudflare Workers, 免费)
// 微软 Edge 神经网络语音(edge-tts 协议), 音色真人级。
// 部署: workers.cloudflare.com → 创建 Worker → 粘贴本文件 → 部署,
//       记下地址(如 https://tts-xxx.workers.dev)
// 使用: 网页「语感单词」设置里填该地址即可; 也可直接:
//       GET /tts?text=こんにちは&lang=ja  → 返回 mp3
//       GET /tts?text=hello&lang=en&voice=en-US-JennyNeural
// ============================================================

const TRUSTED_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const DEFAULT_VOICE = {
  ja: "ja-JP-NanamiNeural",
  en: "en-US-AriaNeural",
};

function cors() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };
}

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function synth(text, voice) {
  return new Promise((resolve, reject) => {
    const connId = crypto.randomUUID().replaceAll("-", "");
    let ws;
    try {
      ws = new WebSocket(`wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_TOKEN}&ConnectionId=${connId}`);
    } catch (e) {
      reject(new Error("WebSocket 不可用: " + e.message));
      return;
    }
    const chunks = [];
    let done = false;
    const timer = setTimeout(() => {
      if (!done) { done = true; try { ws.close(); } catch { /* */ } reject(new Error("合成超时")); }
    }, 15000);

    ws.addEventListener("open", () => {
      try {
        const config = JSON.stringify({
          context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false }, outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } },
        });
        ws.send(`X-Timestamp:${new Date()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n${config}`);
        const lang = voice.startsWith("ja") ? "ja-JP" : "en-US";
        const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'>${escapeXml(text)}</voice></speak>`;
        ws.send(`X-RequestId:${crypto.randomUUID().replaceAll("-", "")}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date()}Z\r\nPath:ssml\r\n\r\n${ssml}`);
      } catch (e) {
        if (!done) { done = true; clearTimeout(timer); reject(new Error("发送失败: " + e.message)); }
      }
    });

    ws.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("turn.end") && !done) {
          done = true;
          clearTimeout(timer);
          let total = 0;
          for (const c of chunks) total += c.length;
          const out = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) { out.set(c, off); off += c.length; }
          try { ws.close(); } catch { /* */ }
          resolve(out);
        }
        return;
      }
      const u8 = new Uint8Array(event.data);
      const sep = new TextEncoder().encode("Path:audio\r\n");
      let idx = -1;
      for (let i = 0; i + sep.length <= u8.length; i++) {
        let m = true;
        for (let j = 0; j < sep.length; j++) if (u8[i + j] !== sep[j]) { m = false; break; }
        if (m) { idx = i; break; }
      }
      if (idx >= 0) chunks.push(u8.slice(idx + sep.length));
    });

    ws.addEventListener("error", () => {
      if (!done) { done = true; clearTimeout(timer); reject(new Error("连接错误")); }
    });
    ws.addEventListener("close", () => {
      if (!done) { done = true; clearTimeout(timer); reject(new Error("提前断开")); }
    });
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const headers = cors();
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (!url.pathname.endsWith("/tts")) return Response.json({ ok: true, usage: "GET /tts?text=...&lang=ja|en&voice=..." }, { headers });

    const text = (url.searchParams.get("text") || "").slice(0, 300);
    const lang = url.searchParams.get("lang") === "ja" ? "ja" : "en";
    const voice = (url.searchParams.get("voice") || DEFAULT_VOICE[lang]).slice(0, 80);
    if (!text) return Response.json({ error: "缺少 text" }, { status: 400, headers });

    const cacheUrl = "https://tts-cache.local/" + encodeURIComponent(voice + "|" + text);
    const hit = await caches.default.match(cacheUrl);
    if (hit) {
      const r = new Response(hit.body, hit);
      r.headers.set("Access-Control-Allow-Origin", "*");
      return r;
    }
    try {
      const audio = await synth(text, voice);
      const resp = new Response(audio, {
        headers: Object.assign({}, headers, {
          "Content-Type": "audio/mpeg",
          "Content-Length": String(audio.length),
          "Cache-Control": "public, max-age=604800",
        }),
      });
      await caches.default.put(cacheUrl, resp.clone());
      return resp;
    } catch (e) {
      return Response.json({ error: String((e && e.message) || e) }, { status: 502, headers });
    }
  },
};
