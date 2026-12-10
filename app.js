/* 语感单词 · 听句跟读训练(纯前端, 进度存本地) */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const LS_KEY = "yugan-v1";
const DEF = { settings: { dailyNew: 20, increment: 25, threshold: 100, intervals: "1,3,7,15,30", autoPlay: true, voice: {}, ttsUrl: "" }, words: {}, custom: [], days: {} };
function loadP() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    return {
      settings: Object.assign({}, DEF.settings, raw.settings || {}, { voice: Object.assign({}, DEF.settings.voice, (raw.settings || {}).voice || {}) }),
      words: raw.words || {},
      custom: raw.custom || [],
      days: raw.days || {},
    };
  } catch { return JSON.parse(JSON.stringify(DEF)); }
}
let P = loadP();
const save = () => localStorage.setItem(LS_KEY, JSON.stringify(P));
const intervals = () => String(P.settings.intervals || "1,3,7,15,30").split(",").map((x) => parseInt(x, 10) || 1).filter((x) => x > 0);

const state = { view: "home", bookId: "", book: null, queue: [], qi: 0, books: [], searchIdx: null, voices: [] };

/* ---------- TTS 与提示音 ---------- */
function loadVoices() { state.voices = speechSynthesis.getVoices(); }
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function rankVoices(lang) {
  const want = lang === "ja" ? "ja" : "en";
  const list = state.voices.filter((v) => (v.lang || "").toLowerCase().startsWith(want));
  const score = (v) => {
    let s = 0;
    const n = (v.name || "").toLowerCase();
    if (/natural|online|neural/.test(n)) s += 100;
    if (/microsoft|google|apple/.test(n)) s += 30;
    if (lang === "ja") {
      if (/nanami|keita|kyoko|haruka|ayumi|ichiro|日本語|日語/.test(n)) s += 50;
      if (/kyoko|nanami/.test(n)) s += 20;
    } else {
      if (/aria|jenny|samantha|guy|neural|natural/.test(n)) s += 50;
      if (/aria|jenny/.test(n)) s += 20;
    }
    if (v.default) s += 5;
    return s;
  };
  return list.sort((a, b) => score(b) - score(a));
}
function pickVoice(lang) {
  const saved = (P.settings.voice || {})[lang];
  if (saved && state.voices.some((v) => v.name === saved)) return state.voices.find((v) => v.name === saved);
  return rankVoices(lang)[0] || null;
}
function speak(text, lang) {
  return new Promise((resolve) => {
    const ttsUrl = (P.settings.ttsUrl || "").replace(/\/$/, "");
    if (ttsUrl) {
      fetch(`${ttsUrl}/tts?text=${encodeURIComponent(text)}&lang=${lang === "ja" ? "ja" : "en"}`, { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error("http " + r.status);
          const blob = await r.blob();
          const a = new Audio(URL.createObjectURL(blob));
          a.onended = () => { beep(); resolve(); };
          a.onerror = () => { beep(); resolve(); };
          a.play().catch(() => { beep(); resolve(); });
        })
        .catch(() => speakLocal(text, lang, resolve));
      return;
    }
    speakLocal(text, lang, resolve);
  });
}
function speakLocal(text, lang, resolve) {
  if (!("speechSynthesis" in window)) { beep(); resolve(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(lang);
  if (v) u.voice = v;
  u.lang = v ? v.lang : lang === "ja" ? "ja-JP" : "en-US";
  u.rate = lang === "ja" ? 0.92 : 1;
  u.onend = () => { beep(); resolve(); };
  u.onerror = () => { beep(); resolve(); };
  speechSynthesis.speak(u);
}
function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = beep._ctx || (beep._ctx = new Ctx());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = 880;
    g.gain.setValueAtTime(0.25, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.2);
  } catch { /* 忽略 */ }
}

/* ---------- 工具 ---------- */
async function fetchBooks() {
  if (state.books.length) return;
  state.books = await fetch("books/index.json", { cache: "no-store" }).then((r) => r.json()).catch(() => []);
}
const getBook = async (id) => {
  if (state.book && state.book.id === id) return state.book;
  const b = await fetch(`books/${id}.json`, { cache: "no-store" }).then((r) => r.json());
  return b;
};
function findEntry(book, w) {
  return (book.words || []).find((x) => x.w === w) || null;
}
function bookStats(id) {
  let started = 0, mastered = 0, due = 0;
  for (const [k, v] of Object.entries(P.words)) {
    if (!k.startsWith(id + ":")) continue;
    started++;
    if (v.m >= P.settings.threshold) {
      mastered++;
      if (v.due && v.due <= todayStr()) due++;
    }
  }
  return { started, mastered, due };
}
function streak() {
  let n = 0;
  for (let i = 0; ; i++) {
    if (P.days[addDays(-i)]) n++;
    else if (i > 0) break;
    else if (!P.days[todayStr()]) break;
  }
  return n;
}
const totalMastered = () => Object.values(P.words).filter((v) => v.m >= P.settings.threshold).length;

function weekStrip() {
  const days = [];
  let max = 1;
  for (let i = 6; i >= 0; i--) {
    const d = addDays(-i);
    const n = P.days[d] || 0;
    if (n > max) max = n;
    days.push({ d, n });
  }
  return `<div class="week-strip">${days.map(({ d, n }) => `
    <div class="wday">
      <div class="wbar"><i style="height:${Math.max(5, Math.round((n / max) * 100))}%" class="${n ? "on" : ""}"></i></div>
      <span>${d.slice(5)}</span>
    </div>`).join("")}</div>`;
}

/* ---------- 学习队列 ---------- */
function buildQueue() {
  const id = state.bookId;
  const reviews = [], inProg = [], fresh = [];
  const all = state.book.words || [];
  const byW = new Map(all.map((x) => [x.w, x]));
  for (const [k, v] of Object.entries(P.words)) {
    if (!k.startsWith(id + ":")) continue;
    const w = k.slice(id.length + 1);
    if (v.m >= P.settings.threshold) {
      if (v.due && v.due <= todayStr()) reviews.push({ k, w, entry: byW.get(w), rec: v });
    } else if (v.m > 0) {
      inProg.push({ k, w, entry: byW.get(w), rec: v });
    }
  }
  reviews.sort((a, b) => String(a.rec?.due || "").localeCompare(String(b.rec?.due || "")));
  inProg.sort((a, b) => (b.rec.m || 0) - (a.rec.m || 0));
  const known = new Set([...reviews.map((r) => r.w), ...inProg.map((r) => r.w)]);
  let budget = Math.max(1, P.settings.dailyNew - inProg.length);
  for (const x of all) {
    if (known.has(x.w)) continue;
    fresh.push({ k: id + ":" + x.w, w: x.w, entry: x });
    if (fresh.length >= budget) break;
  }
  state.queue = [...reviews, ...inProg, ...fresh];
  state.qi = 0;
}

/* ---------- 渲染 ---------- */
const main = $("#main");
function render() {
  if (state.view === "home") renderHome();
  else if (state.view === "learn") renderLearn();
  else if (state.view === "search") renderSearch();
  else if (state.view === "settings") renderSettings();
  $("#backBtn").classList.toggle("hidden", state.view === "home");
}

function renderHome() {
  const today = P.days[todayStr()] || 0;
  const books = [
    { id: "custom", name: "我的生词本", lang: "mixed", count: P.custom.length, icon: "📒" },
    ...state.books.map((b) => ({ id: b.id, name: b.name, lang: b.lang, count: b.count, icon: b.lang === "ja" ? "🎌" : "🇬🇧" })),
  ];
  const cards = books.map((b) => {
    const st = b.id === "custom" ? { started: P.custom.length, mastered: 0, due: 0 } : bookStats(b.id);
    const pct = b.count ? Math.min(100, Math.round((st.mastered / b.count) * 100)) : 0;
    return `<div class="book-card" data-book="${b.id}">
      <div class="book-ico">${b.icon}</div>
      <div class="book-info">
        <b>${esc(b.name)}</b>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="meta">${esc(b.count)} 词 · 掌握 ${st.mastered}${st.due ? ` · <span style="color:var(--gold)">待复习 ${st.due}</span>` : ""}</div>
      </div>
    </div>`;
  }).join("");
  main.innerHTML = `
    <div class="hero">
      <h1>语感单词</h1>
      <div class="sub">听一句 → 跟读一遍 → 熟练度累积。<br />不背词义, 让大脑用「听+说」自然记住单词。</div>
    </div>
    <div class="stat-row">
      <div class="stat"><b>${today}</b><span>今日跟读</span></div>
      <div class="stat"><b>${streak()}</b><span>连续天数</span></div>
      <div class="stat"><b>${totalMastered()}</b><span>已掌握</span></div>
    </div>
    ${weekStrip()}
    <div class="section-title">词书</div>
    ${cards}
    <div class="action-row">
      <button class="action-btn" data-nav="search">🔍 搜索生词</button>
      <button class="action-btn" data-nav="settings">⚙️ 设置</button>
    </div>
    <p class="footer-note">进度仅保存在当前浏览器, 请定期在设置里导出备份。<br />词表来自开源项目 qwerty-learner, 例句由 AI 生成, 发音为系统 TTS。</p>`;
}

function renderLearn() {
  if (state.qi >= state.queue.length) {
    main.innerHTML = `<div class="done-screen">
      <div class="big">🎉</div>
      <h2>今天的任务完成</h2>
      <p>今日跟读 ${P.days[todayStr()] || 0} 次。<br />复习词会在到期日自动出现, 明天见。</p>
      <button class="play-btn" data-nav="home" style="margin:22px auto 0">返回首页</button>
    </div>`;
    return;
  }
  const item = state.queue[state.qi];
  const entry = item.entry || findEntry(state.book, item.w);
  const lang = state.book.lang === "mixed" ? entry?.lang || "en" : state.book.lang;
  const sen = entry?.sentences?.[0];
  const senText = sen?.s || entry?.w || "";
  const rec = P.words[item.k] || { m: 0 };
  const isReview = rec.m >= P.settings.threshold;
  const total = state.queue.length;
  main.innerHTML = `
    <div class="learn-wrap">
      <div>
        <div class="learn-progress">
          <span>${state.qi + 1} / ${total}${isReview ? " · 复习" : " · 新词"}</span>
          <span>今日 ${P.days[todayStr()] || 0} 次</span>
        </div>
        <div class="learn-progress" style="margin-top:-8px"><div class="bar" style="flex:1"><i style="width:${Math.round((state.qi / total) * 100)}%"></i></div></div>
        <div class="word-card">
          <div class="word-big">${esc(lang === "ja" ? entry?.notation || entry?.w : entry?.w)} <button class="mini-play" data-act="playWord" title="单词发音">🔊</button></div>
          <div class="word-sub">${esc(lang === "ja" ? entry?.w : entry?.phonetic || "")}</div>
          <div class="word-mean">${esc((entry?.meanings || []).join(" "))}</div>
        </div>
        <div class="sen-card">
          <div class="sen-lang">${esc(senText)}</div>
          ${sen?.kana ? `<div class="sen-kana">${esc(sen.kana)}</div>` : ""}
          <details class="sen-trans"><summary>查看翻译</summary><div class="sen-zh">${esc(sen?.t || "")}</div></details>
          <button class="play-btn" data-act="play">🔊 听例句</button>
          <button class="mic-btn" data-act="record" id="micBtn">🎙️ 跟读录音(自查)</button>
        </div>
        <div class="mastery-line">
          <span>熟练度</span>
          <div class="bar"><i style="width:${rec.m || 0}%"></i></div>
          <span>${rec.m || 0}%</span>
        </div>
      </div>
      <div class="learn-actions">
        <button class="btn-ghost" data-act="forget">😕 没记住</button>
        <button class="btn-main" data-act="next">跟读完成 +${P.settings.increment}%</button>
      </div>
    </div>`;
  if (P.settings.autoPlay) setTimeout(() => playCurrent(), 350);
}

function renderSearch() {
  main.innerHTML = `
    <div class="section-title" style="margin-top:14px">搜索词库(全部词书) · 或添加生词</div>
    <div class="search-box">
      <input id="searchInput" type="search" placeholder="输入英文或日文单词…" autocomplete="off" />
    </div>
    <div id="searchResults"></div>
    <div class="section-title">手动添加生词</div>
    <div class="settings-card">
      <div class="form-row"><input id="addWord" placeholder="单词(如 serendipity / 出会い)" /></div>
      <div class="form-row"><input id="addSub" placeholder="音标 或 假名/罗马字(可选)" /></div>
      <div class="form-row"><input id="addMean" placeholder="中文释义, 用分号分隔多个" /></div>
      <div class="form-row"><textarea id="addSen" placeholder="例句(可选, 固定用于跟读)"></textarea></div>
      <div class="form-row"><input id="addSenT" placeholder="例句翻译(可选)" /></div>
      <div class="form-row" style="gap:10px">
        <select id="addLang" style="flex:1;background:var(--bg-soft);border:1px solid var(--border);color:var(--text);border-radius:13px;padding:12px">
          <option value="en">英语</option><option value="ja">日语</option>
        </select>
        <button class="btn-main" style="flex:1;padding:12px" data-act="addWord">＋ 加入生词本</button>
      </div>
      <p class="hint">也可点 🔑 配置本机 DeepSeek key 后用 AI 查词:在输入框输入单词后点「🤖 AI 查词」。</p>
      <div class="form-row" style="margin-top:8px">
        <button class="btn-ghost" style="padding:12px" data-act="aiLookup">🤖 AI 查词</button>
        <button class="btn-ghost" style="padding:12px" data-act="aiKey">🔑 key</button>
      </div>
    </div>
    <button class="play-btn" data-nav="home" style="margin:10px auto 0">返回</button>`;
  const inp = $("#searchInput");
  inp.addEventListener("input", async () => {
    const q = inp.value.trim().toLowerCase();
    const box = $("#searchResults");
    if (!q) { box.innerHTML = ""; return; }
    if (!state.searchIdx) {
      try { state.searchIdx = await fetch("search.json", { cache: "no-store" }).then((r) => r.json()); }
      catch { state.searchIdx = {}; }
    }
    const hits = Object.entries(state.searchIdx)
      .filter(([w]) => w.includes(q))
      .sort((a, b) => a[0].length - b[0].length)
      .slice(0, 25);
    box.innerHTML = hits.length
      ? hits.map(([w, v]) => `<div class="result-item" data-lookup="${esc(v.k || w)}" data-books="${esc((v.b || []).join(","))}">
          <b>${esc(v.d || w)}</b><div class="m">${esc(v.m || "")}</div><div class="tags">${esc((v.b || []).join(" · "))}</div>
        </div>`).join("")
      : '<div class="result-item" style="color:var(--text-faint)">词库中没有, 试试 🤖 AI 查词或手动添加。</div>';
  });
}

function renderSettings() {
  const s = P.settings;
  main.innerHTML = `
    <div class="section-title" style="margin-top:14px">训练设置</div>
    <div class="settings-card">
      <label>每日新词数 <input type="number" id="stDailyNew" min="1" max="200" value="${s.dailyNew}" /></label>
      <label>每次跟读熟练度增量(%) <input type="number" id="stIncrement" min="1" max="100" value="${s.increment}" /></label>
      <label>掌握阈值(%) <input type="number" id="stThreshold" min="50" max="100" value="${s.threshold}" /></label>
      <label>复习间隔(天, 逗号分隔) <input type="text" id="stIntervals" value="${esc(s.intervals)}" style="width:130px" /></label>
      <label>进入新词自动播放例句 <input type="checkbox" id="stAutoPlay" ${s.autoPlay !== false ? "checked" : ""} /></label>
      <label style="display:block">自然语音代理地址(微软神经网络音色, 可选) <input type="text" id="stTtsUrl" value="${esc(s.ttsUrl || "")}" placeholder="https://xxx.workers.dev" style="width:60%;background:var(--bg-soft);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px" /></label>
      <label style="display:block">英语音色 <select id="stVoiceEn" style="flex:1;background:var(--bg-soft);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px;max-width:60%"></select></label>
      <label style="display:block">日语音色 <select id="stVoiceJa" style="flex:1;background:var(--bg-soft);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px;max-width:60%"></select></label>
      <p class="hint">提示: Windows/Edge 上带「Natural/Online」的音色、安卓「Google 日本語」、iOS「Kyoko」都是真人级;若列表为空, 返回再进一次设置即可。</p>
      <p class="hint">跟读后熟练度按增量累加, 达到阈值视为掌握, 按间隔进入复习;复习时「没记住」会降级重来。例句固定, 每次听到的都是同一句。</p>
      <button class="btn-main" data-act="saveSettings" style="width:100%;padding:13px;margin-top:6px">保存设置</button>
    </div>
    <div class="section-title">词书进度</div>
    <div class="settings-card">
      ${[{ id: "custom", name: "我的生词本" }, ...state.books].map((b) => {
        const st = bookStats(b.id);
        return `<label>${esc(b.name)} <span style="color:var(--text-faint);font-size:11.5px">学习中 ${st.started} · 待复习 ${st.due}</span> <button class="btn-ghost" data-act="resetBook" data-bid="${esc(b.id)}" style="padding:8px 12px">重置</button></label>`;
      }).join("")}
      <p class="hint" style="margin-top:8px">重置只清除该词书的学习进度(词书内容不变)。</p>
    </div>
    <div class="section-title">数据</div>
    <div class="settings-card">
      <button class="btn-ghost" data-act="export" style="width:100%;margin-bottom:8px">⬇️ 导出进度备份</button>
      <label style="justify-content:center"><input type="file" id="importFile" accept=".json" style="display:none" /><button class="btn-ghost" data-act="import" style="width:100%">⬆️ 导入备份</button></label>
      <button class="btn-ghost" data-act="reset" style="width:100%;color:#f87171">🗑 清空全部进度</button>
      <p class="hint" style="margin-top:10px">所有数据只保存在当前浏览器, 不会上传、不跨设备同步。换设备请导出/导入。</p>
    </div>
    <button class="play-btn" data-nav="home" style="margin:10px auto 0">返回</button>`;
  const imp = $("#importFile");
  if (imp) imp.addEventListener("change", onImport);
  if ("speechSynthesis" in window) loadVoices();
  const voiceOpts = (lang, cur) => {
    const voices = rankVoices(lang);
    if (!voices.length) return `<option value="">音色载入中…</option>`;
    return voices.map((v) => `<option value="${esc(v.name)}" ${v.name === cur ? "selected" : ""}>${esc(v.name)}</option>`).join("");
  };
  const vEn = $("#stVoiceEn"), vJa = $("#stVoiceJa");
  if (vEn) vEn.innerHTML = voiceOpts("en", (P.settings.voice || {}).en || "");
  if (vJa) vJa.innerHTML = voiceOpts("ja", (P.settings.voice || {}).ja || "");
}

function onImport(e) {
  const f = e.target.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const j = JSON.parse(String(rd.result));
      if (!j.settings || !j.words) throw new Error("格式不对");
      P = { settings: Object.assign({}, DEF.settings, j.settings), words: j.words, custom: j.custom || [], days: j.days || {} };
      save();
      alert("导入成功 ✓");
      render();
    } catch (err) { alert("导入失败: " + err.message); }
  };
  rd.readAsText(f);
  e.target.value = "";
}

/* ---------- 事件 ---------- */
$("#backBtn").addEventListener("click", () => {
  if (state.view !== "home") { state.view = "home"; render(); }
});
$("#settingsBtn").addEventListener("click", () => { state.view = "settings"; render(); });

main.addEventListener("click", async (e) => {
  const bookEl = e.target.closest("[data-book]");
  if (bookEl) {
    const id = bookEl.dataset.book;
    state.bookId = id;
    state.book = id === "custom"
      ? { id: "custom", name: "我的生词本", lang: "mixed", words: P.custom }
      : await getBook(id);
    buildQueue();
    state.view = "learn";
    render();
    return;
  }
  const nav = e.target.closest("[data-nav]");
  if (nav) { state.view = nav.dataset.nav; render(); return; }
  const act = e.target.closest("[data-act]");
  if (!act) return;
  switch (act.dataset.act) {
    case "play": {
      await playCurrent();
      break;
    }
    case "playWord": {
      const item = state.queue[state.qi];
      const entry = item.entry || findEntry(state.book, item.w);
      const lang = state.book.lang === "mixed" ? entry?.lang || "en" : state.book.lang;
      await speak(entry?.w || "", lang);
      break;
    }
    case "record": {
      await toggleRecord();
      break;
    }
    case "next": nextWord(true); break;
    case "forget": nextWord(false); break;
    case "addWord": addCustom(); break;
    case "aiLookup": aiLookup(); break;
    case "aiKey": aiKey(); break;
    case "saveSettings": saveSettings(); break;
    case "export": exportData(); break;
    case "import": $("#importFile").click(); break;
    case "reset": { if (confirm("确定清空全部学习进度?此操作不可撤销。")) { P = JSON.parse(JSON.stringify(DEF)); save(); render(); } break; }
    case "resetBook": {
      const bid = act.dataset.bid;
      if (bid && confirm(`确定重置「${bid === "custom" ? "我的生词本" : bid}」的学习进度?`)) {
        for (const k of Object.keys(P.words)) if (k.startsWith(bid + ":")) delete P.words[k];
        if (bid === "custom") { P.custom = []; P.words = {}; }
        save();
        render();
      }
      break;
    }
  }
});

main.addEventListener("click", async (e) => {
  const lk = e.target.closest("[data-lookup]");
  if (!lk) return;
  const w = lk.dataset.lookup;
  const books = (lk.dataset.books || "").split(",").filter(Boolean);
  const bid = books[0];
  if (!bid) return;
  try {
    const b = await getBook(bid);
    const entry = findEntry(b, w);
    if (entry) openDetail(w, entry, bid, b.lang);
  } catch { /* 忽略 */ }
});

function nextWord(remembered) {
  if (nextWord.busy) return;
  nextWord.busy = true;
  setTimeout(() => { nextWord.busy = false; }, 250);
  if (rec) { try { rec.mr.stop(); } catch { /* 忽略 */ } rec = null; }
  const item = state.queue[state.qi];
  const wrec = P.words[item.k] || { m: 0, stage: 0, due: "", started: todayStr(), count: 0 };
  wrec.count = (wrec.count || 0) + 1;
  const ivs = intervals();
  if (!remembered) {
    wrec.m = Math.max(0, wrec.m - P.settings.increment);
    if (wrec.m >= P.settings.threshold) { wrec.stage = 0; wrec.due = addDays(1); }
    else wrec.due = "";
  } else {
    wrec.m = Math.min(100, wrec.m + P.settings.increment);
    if (wrec.m >= P.settings.threshold) {
      const stage = Math.min(wrec.stage || 0, ivs.length - 1);
      wrec.due = addDays(ivs[stage]);
      wrec.stage = stage + 1;
    } else wrec.due = "";
  }
  P.words[item.k] = wrec;
  P.days[todayStr()] = (P.days[todayStr()] || 0) + 1;
  save();
  state.qi++;
  render();
}

function addCustom() {
  const w = $("#addWord").value.trim();
  if (!w) { alert("请先输入单词"); return; }
  const entry = {
    w,
    lang: $("#addLang").value,
    meanings: $("#addMean").value.split(/[;；]/).map((x) => x.trim()).filter(Boolean),
    sentences: [],
  };
  if ($("#addSub").value.trim()) entry[entry.lang === "ja" ? "notation" : "phonetic"] = $("#addSub").value.trim();
  const sen = $("#addSen").value.trim();
  if (sen) {
    const o = { s: sen, t: $("#addSenT").value.trim() };
    entry.sentences.push(o);
  }
  if (!P.custom.some((x) => x.w === w && x.lang === entry.lang)) {
    P.custom.push(entry);
    save();
  }
  alert("已加入生词本 ✓");
  $("#addWord").value = $("#addSub").value = $("#addMean").value = $("#addSen").value = $("#addSenT").value = "";
}

async function aiLookup() {
  const w = $("#addWord").value.trim();
  if (!w) { alert("先在「单词」框输入要查的词"); return; }
  const key = localStorage.getItem("yugan-dskey") || "";
  if (!key) { aiKey(); return; }
  const lang = $("#addLang").value;
  const isJa = lang === "ja";
  const sys = isJa
    ? "你是日语词典助手。输出严格 JSON: {\"w\":\"罗马字\",\"notation\":\"假名/汉字\",\"meanings\":[\"中文释义\"],\"sentence\":{\"s\":\"一句简短自然的日语例句\",\"kana\":\"平假名\",\"t\":\"中文翻译\"}}"
    : "你是英语词典助手。输出严格 JSON: {\"w\":\"单词\",\"phonetic\":\"音标\",\"meanings\":[\"中文释义\"],\"sentence\":{\"s\":\"一句简短自然的英语例句\",\"t\":\"中文翻译\"}}";
  try {
    const r = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model: "deepseek-chat", messages: [{ role: "system", content: sys }, { role: "user", content: "查询单词: " + w }], response_format: { type: "json_object" }, max_tokens: 600 }),
    });
    const j = await r.json();
    const d = JSON.parse((j.choices?.[0]?.message?.content || "{}").replace(/```(?:json)?/g, "").trim());
    $("#addWord").value = d.w || w;
    $("#addSub").value = (isJa ? d.notation : d.phonetic) || "";
    $("#addMean").value = (d.meanings || []).join(";");
    $("#addSen").value = d.sentence?.s || "";
    $("#addSenT").value = d.sentence?.t || "";
    alert("AI 已查词并填入表单, 检查后点「加入生词本」");
  } catch (e) { alert("AI 查词失败: " + e.message); }
}

function aiKey() {
  const cur = localStorage.getItem("yugan-dskey") || "";
  const v = prompt("粘贴你的 DeepSeek API key(sk- 开头, 仅存本机浏览器, 用于 AI 查词):", cur);
  if (v === null) return;
  if (v.trim()) localStorage.setItem("yugan-dskey", v.trim());
  else localStorage.removeItem("yugan-dskey");
}

function saveSettings() {
  P.settings.dailyNew = Math.max(1, parseInt($("#stDailyNew").value, 10) || 20);
  P.settings.increment = Math.max(1, Math.min(100, parseInt($("#stIncrement").value, 10) || 25));
  P.settings.threshold = Math.max(50, Math.min(100, parseInt($("#stThreshold").value, 10) || 100));
  P.settings.intervals = $("#stIntervals").value.trim() || "1,3,7,15,30";
  P.settings.autoPlay = !!$("#stAutoPlay").checked;
  P.settings.ttsUrl = ($("#stTtsUrl")?.value || "").trim();
  P.settings.voice = P.settings.voice || {};
  P.settings.voice.en = $("#stVoiceEn")?.value || "";
  P.settings.voice.ja = $("#stVoiceJa")?.value || "";
  save();
  alert("已保存 ✓");
}

function exportData() {
  const blob = new Blob([JSON.stringify(P, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `yugan-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- 单词详情 ---------- */
const detailModal = $("#detailModal");
function openDetail(w, entry, bookId, lang) {
  $("#detailTitle").textContent = w;
  const sen = entry?.sentences?.[0];
  $("#detailBody").innerHTML = `
    <p style="color:var(--text-soft)">${esc(lang === "ja" ? entry?.notation || "" : entry?.phonetic || "")}</p>
    <p>${esc((entry?.meanings || []).join(" "))}</p>
    ${sen ? `<div class="sentence"><b>${esc(sen.s)}</b>${sen.kana ? `<div style="color:var(--text-faint);font-size:13px;margin-top:4px">${esc(sen.kana)}</div>` : ""}<div style="color:var(--text-faint);margin-top:6px">${esc(sen.t)}</div></div>` : '<p style="color:var(--text-faint)">暂无例句</p>'}
    <button class="play-btn" style="margin:10px 0" data-detail-play>🔊 听例句</button>
    <button class="btn-main" style="width:100%" data-detail-add>＋ 加入我的生词本</button>`;
  detailModal.classList.remove("hidden");
  detailModal.dataset.w = w;
  detailModal.dataset.bookId = bookId;
  detailModal.dataset.lang = lang;
  const pb = $("#detailBody [data-detail-play]");
  pb.addEventListener("click", async () => { await speak(sen?.s || w, lang); });
  const ab = $("#detailBody [data-detail-add]");
  ab.addEventListener("click", () => {
    if (P.custom.some((x) => x.w === w)) { alert("已在生词本中"); return; }
    const ne = { w, lang, meanings: entry?.meanings || [], sentences: entry?.sentences || [] };
    if (entry?.notation) ne.notation = entry.notation;
    if (entry?.phonetic) ne.phonetic = entry.phonetic;
    P.custom.push(ne);
    save();
    alert("已加入生词本 ✓");
  });
}
$("#detailClose").addEventListener("click", () => detailModal.classList.add("hidden"));
detailModal.addEventListener("click", (e) => { if (e.target === detailModal) detailModal.classList.add("hidden"); });

let rec = null;
async function toggleRecord() {
  const btn = $("#micBtn");
  if (!btn) return;
  if (rec) {
    try { rec.mr.stop(); } catch { /* 忽略 */ }
    rec = null;
    btn.textContent = "🎙️ 跟读录音(自查)";
    btn.classList.remove("rec");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream);
    const chunks = [];
    mr.ondataavailable = (e) => chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
      const a = new Audio(URL.createObjectURL(blob));
      a.play().catch(() => {});
      btn.textContent = "🎙️ 跟读录音(自查)";
      btn.classList.remove("rec");
    };
    mr.start();
    rec = { mr };
    btn.textContent = "⏹ 停止并回放";
    btn.classList.add("rec");
  } catch {
    alert("无法使用麦克风(权限被拒绝或当前环境不支持)。");
  }
}

async function playCurrent() {
  const item = state.queue[state.qi];
  if (!item) return;
  const entry = item.entry || findEntry(state.book, item.w);
  const lang = state.book.lang === "mixed" ? entry?.lang || "en" : state.book.lang;
  const sen = entry?.sentences?.[0];
  await speak(sen?.s || entry?.w || "", lang);
}

/* 键盘快捷键(学习页): 空格/回车=跟读完成, F=没记住, R=重听 */
document.addEventListener("keydown", (e) => {
  if (state.view !== "learn") return;
  if (["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); nextWord(true); }
  else if (e.code === "KeyF") nextWord(false);
  else if (e.code === "KeyR" || e.code === "KeyP") playCurrent();
});

/* ---------- 启动 ---------- */
(async () => {
  await fetchBooks();
  render();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
