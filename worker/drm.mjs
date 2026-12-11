// edge-tts Sec-MS-GEC v2 的 JS 移植(用于 Cloudflare Worker)
// 参考: github.com/rany2/edge-tts (drm.py), 语义等价实现
const u32 = (x) => x >>> 0;
const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
const sigma0 = (x) => rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
const sigma1 = (x) => rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10);
const rol16 = (v) => u32((v << 16) | (v >>> 16));

const K = [
  0x428A2F98,0x71374491,0xB5C0FBCF,0xE9B5DBA5,0x3956C25B,0x59F111F1,0x923F82A4,0xAB1C5ED5,
  0xD807AA98,0x12835B01,0x243185BE,0x550C7DC3,0x72BE5D74,0x80DEB1FE,0x9BDC06A7,0xC19BF174,
  0xE49B69C1,0xEFBE4786,0x0FC19DC6,0x240CA1CC,0x2DE92C6F,0x4A7484AA,0x5CB0A9DC,0x76F988DA,
  0x983E5152,0xA831C66D,0xB00327C8,0xBF597FC7,0xC6E00BF3,0xD5A79147,0x06CA6351,0x14292967,
  0x27B70A85,0x2E1B2138,0x4D2C6DFC,0x53380D13,0x650A7354,0x766A0ABB,0x81C2C92E,0x92722C85,
  0xA2BFE8A1,0xA81A664B,0xC24B8B70,0xC76C51A3,0xD192E819,0xD6990624,0xF40E3585,0x106AA070,
  0x19A4C116,0x1E376C08,0x2748774C,0x34B0BCB5,0x391C0CB3,0x4ED8AA4A,0x5B9CCA4F,0x682E6FF3,
  0x748F82EE,0x78A5636F,0x84C87814,0x8CC70208,0x90BEFFFA,0xA4506CEB,0xBEF9A3F7,0xC67178F2,
];
const K_BLOCK = K.slice();
K_BLOCK[14] = 0xC9DC06A7;

const INITIAL = [0x6A09E667,0xBB67AE85,0x3C6EF372,0xA54FF53A,0x510E527F,0x9B05688C,0x1F83D9AB,0x5BE0CD19];
const STATE = [0xFD9FBEA2,0x91243CE7,0xBE499094,0xCD2E1E0A,0x6C006F49,0x04BD35AB,0xFEB0A7E4,0x03EFFBD2];
const SCHEDULE = [0xEB24BF9E,0x1558691F,0xA0C09EE2,0x0CFA32BA,0xA622EE8C,0xD1DD9491,0xC0DD25A0,0xF9E70AB6,0xF0C31573,0x7058CE4E,0x7188E606,0x00E5AB33,0xD258B060,0x72766564];
const SIGMA1_ADJ = 0x000B92C0;
const SIGMA0_ADJ = 0x059C0B80;
const ADJUSTMENT = 0xC9DC06A7;

function rounds(state, words, k, firstRound) {
  let [a, b, c, d, e, f, g, h] = state.map(u32);
  for (let i = firstRound; i < 64; i++) {
    const t1 = u32(h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + (g ^ (e & (f ^ g))) + k[i] + words[i]);
    const t2 = u32((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) | (c & (a | b))));
    h = g; g = f; f = e; e = u32(d + t1); d = c; c = b; b = a; a = u32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

function expand(words, first) {
  for (let i = first; i < 64; i++) {
    words[i] = u32(sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16]);
  }
}

function sha256Init(data7) {
  const words = new Array(30).fill(0);
  words[14] = (data7[0] << 16) | (data7[1] << 8) | data7[2];
  words[15] = u32((data7[3] << 24) | (data7[4] << 16) | (data7[5] << 8) | data7[6]);
  for (let i = 16; i < 30; i++) {
    let value = SCHEDULE[i - 16];
    if (i - 2 >= 14) value += i === 16 ? (sigma1(words[i - 2]) ^ SIGMA1_ADJ) : sigma1(words[i - 2]);
    if (i - 7 >= 14) value += words[i - 7];
    if (i - 15 >= 14) value += i === 29 ? (sigma0(words[i - 15]) ^ SIGMA0_ADJ) : sigma0(words[i - 15]);
    words[i] = u32(value);
  }
  words[30] = u32(sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + ADJUSTMENT - K[14]);
  expand(words, 31);
  const working = rounds(STATE, words, K_BLOCK, 14);
  return INITIAL.map((x, i) => u32(x + working[i]));
}

function sha256Digest(data) {
  const length = 57 + data.length;
  const pad = new Uint8Array(data.length - 7 + 1 + ((55 - length) % 64 + 64) % 64 + 8);
  pad.set(data.subarray(7), 0);
  pad[data.length - 7] = 0x80;
  const view = new DataView(pad.buffer);
  view.setBigUint64(pad.length - 8, BigInt(length) * 8n);
  let state = sha256Init(data.subarray(0, 7));
  for (let off = 0; off < pad.length; off += 64) {
    const words = new Array(64);
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(off + i * 4);
    expand(words, 16);
    const working = rounds(state, words, K, 0);
    state = state.map((x, i) => u32(x + working[i]));
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  state.forEach((x, i) => ov.setUint32(i * 4, x));
  return out;
}

function cs64Digest(data, digest) {
  const dv = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  let keyA = dv.getUint32(0, true) | 1;
  let keyB = dv.getUint32(4, true) | 1;
  const factors = [u32(Math.imul(keyA, 0x82893933)), u32(Math.imul(keyB, 0x82893933))];
  const COEF = [
    [0xE82E91B1,0xB32700D0],[0x44DE24C6,0x88DFF51D],[0x3BEB65BC,0x29514038],[0xC89C5933,0xB328CBDF],
    [0x8D1EC211,0xD405B4D5],[0x314EF5D5,0x26E55F3C],[0xE92491B1,0x607801C6],[0xF0A5B9D5,0x82B2C1FB],
    [0x06064CF3,0xFA51A3DA],[0xDA79FA60,0x207CC464],[0xBED20560,0x3C3C74F3],[0x89F9C9F8,0xD2D14B61],
    [0x35FA38C6,0xBB04A2C1],[0xCB49E3C6,0xC5626167],
  ];
  const terms = COEF.map(([c], i) => u32(Math.imul(c, factors[i % 2])));
  const offsets = COEF.map(([, o]) => o);
  const raw = new Uint8Array(data.length + 1);
  raw.set(data, 1);
  const paddedLen = Math.ceil(raw.length / 4) * 4;
  const words = [];
  const rv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const tmp = new Uint8Array(paddedLen);
  tmp.set(raw);
  const tv = new DataView(tmp.buffer);
  for (let i = 0; i < paddedLen / 4; i++) words.push(tv.getUint32(i * 4, true));
  if (words.length % 2) words.push(0);
  for (let i = 0; i < words.length; i++) {
    let term = u32(Math.imul(words[i], i % 2 === 0 ? keyA : keyB));
    let offset = u32(Math.imul(rol16(words[i]), i % 2 === 0 ? 0xEF0569FB : 0xC31713DB));
    if (i === 0) {
      term = u32(term + Math.imul(0xF2F90B1A, factors[0]));
      offset = u32(offset + 0x0B1A0000);
    }
    terms.push(term);
    offsets.push(offset);
  }
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16(u32(offsets[i] + x));
    let q = u32(Math.imul(t, 0x76F50F34));
    swapAcc = u32(swapAcc + Math.imul(rol16(q), 0xC3EFEA97) + q);
    t = rol16(u32(offsets[i + 1] + y));
    q = u32(Math.imul(t, 0x1881CE3C));
    swapLast = u32(Math.imul(rol16(q), 0x35BD1EC9) + q);
    swapAcc = u32(swapAcc + swapLast);
    state = u32(Math.imul(state, keyA) + x);
    state = u32(Math.imul(rol16(state), 0xCF98B111));
    state = u32(Math.imul(rol16(state), 0x87085B9F));
    state = u32(Math.imul(rol16(state), 0x12CEB96D));
    state = u32(Math.imul(rol16(state), 0x257E1D83));
    acc = u32(acc + state);
    let t2 = u32(Math.imul(state, keyB) + y);
    t2 = u32(Math.imul(rol16(t2), 0xA27416F5));
    t2 = u32(Math.imul(rol16(t2), 0xD38396FF));
    state = u32(Math.imul(rol16(u32(Math.imul(rol16(t2), 0x7C932B89))), 0xBFA49F69));
    acc = u32(acc + state);
  }
  const lo = u32(swapLast ^ state), hi = u32(swapAcc ^ acc);
  const out = new Uint8Array(8);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, lo, true);
  ov.setUint32(4, hi, true);
  return out;
}

const hexUpper = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

const TCT = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";

// 生成 Sec-MS-GEC v2 token(unixTimestamp 可选, 用于测试)
function secMsGec(unixTimestamp) {
  const unix = unixTimestamp === undefined ? Date.now() / 1000 : unixTimestamp;
  const ticks = BigInt(Math.floor((unix + 11644473600) / 300)) * 300n * 10000000n;
  const str = ticks.toString() + TCT;
  const data = new TextEncoder().encode(str);
  const digest = sha256Digest(data);
  const cs64 = hexUpper(cs64Digest(data, digest));
  return cs64 + "-" + hexUpper(digest);
}

export { secMsGec };

// ---- 自测: 与 Python 参考值对照 ----
const refs = {
  "1733900000": "DB11022C41E3245B-CF2B6E2D8977EC105FE8A16E69154A879D1A3E66EBA57FC0ED70AC9A2B09ED9C",
  "1733900300": "DD63D1836815C7B3-AC7B6B369FB8D58DDCD77F3CEBD189BB73123834E786EDC97BF2A7059D04D89B",
  "1733900601": "E1819A353602B19B-09882C8423DFD6C37F36CB5FF9A6213737060F783888DEBB4F66CDC37A25F7C0",
};
let pass = 0;
for (const [ts, want] of Object.entries(refs)) {
  const got = secMsGec(Number(ts));
  const ok = got === want;
  if (ok) pass++;
  console.log(`${ok ? "✅" : "❌"} ${ts}: ${got}${ok ? "" : "\n   期望: " + want}`);
}
console.log(pass === 3 ? "\nDRM 移植全部通过" : "\n存在差异, 需修正");
