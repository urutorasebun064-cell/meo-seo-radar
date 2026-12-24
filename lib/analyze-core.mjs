import * as cheerio from "cheerio";

const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
  "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県",
  "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県",
  "奈良県", "和歌山県", "鳥取県", "島根県", "岡山県", "広島県", "山口県",
  "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県",
  "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
];

const PLACEHOLDER = /未能自动定位|未能识别|未识别店铺|页面未写明|页面未标注/;

export const NAIL = {
  id: "NailSalon",
  label: "美甲沙龙 (NailSalon)",
  schema: "NailSalon",
  keyword: "ネイル",
  ja: "ネイルサロン",
  nearbyTypes: ["beauty_salon"],
};

const CATEGORIES = [
  NAIL,
  { id: "HairSalon", label: "美发沙龙 (HairSalon)", schema: "HairSalon", keyword: "美容室", ja: "ヘアサロン", nearbyTypes: ["beauty_salon"], re: /美容室|ヘアサロン|理容室|床屋/ },
  { id: "BeautySalon", label: "美容沙龙 (BeautySalon)", schema: "BeautySalon", keyword: "エステ", ja: "エステ", nearbyTypes: ["beauty_salon"], re: /エステ|脱毛サロン|アイラッシュ|まつげ/ },
  { id: "Cafe", label: "咖啡店 (Cafe)", schema: "Cafe", keyword: "カフェ", ja: "カフェ", nearbyTypes: ["cafe"], re: /カフェ|コーヒー|喫茶/ },
  { id: "Restaurant", label: "餐饮 (Restaurant)", schema: "Restaurant", keyword: "レストラン", ja: "レストラン", nearbyTypes: ["restaurant"], re: /レストラン|中華料理|中华料理|居酒屋|ラーメン|寿司|焼肉|餐饮/ },
];

const LOCAL = {
  id: "LocalBusiness",
  label: "本地生活服务",
  schema: "LocalBusiness",
  keyword: "",
  ja: "店舗",
  nearbyTypes: ["store"],
};

export function stripMarkup(value) {
  return String(value ?? "")
    .replace(/\*\*/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function usable(value) {
  const v = stripMarkup(value);
  if (!v || PLACEHOLDER.test(v)) return "";
  return v;
}

function flattenLd(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    node.forEach((item) => flattenLd(item, out));
    return out;
  }
  out.push(node);
  if (node["@graph"]) flattenLd(node["@graph"], out);
  return out;
}

function readJsonLd($) {
  const nodes = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      flattenLd(JSON.parse(raw), nodes);
    } catch {
      /* ignore broken blocks */
    }
  });
  return nodes;
}

function addressFromLd(nodes) {
  const found = [];
  for (const node of nodes) {
    const address = node.address;
    if (!address) continue;
    if (typeof address === "string") found.push(address);
    else if (typeof address === "object") {
      const joined = [address.addressRegion, address.addressLocality, address.streetAddress].filter(Boolean).join("");
      if (joined) found.push(joined);
      if (address.streetAddress) found.push(String(address.streetAddress));
    }
  }
  return pickRichAddress(found);
}

function streetScore(value) {
  const text = String(value || "");
  let score = text.length;
  if (/[0-9０-９]/.test(text)) score += 50;
  if (/丁目|番地|号/.test(text)) score += 20;
  return score;
}

export function findAddress(text) {
  if (!text) return "";
  const compact = String(text).replace(/\s+/g, "");
  const house = "(?:[0-9０-９]+丁目)?[0-9０-９]+(?:(?:[-－−‐‒–—ー]|番地|番|の)[0-9０-９]+)?(?:号|番地)?";
  const found = [];
  const push = (addr) => {
    const clean = String(addr || "").replace(/(ネイル|サロン|美容|中華|中华|料理|マグネット|ワンカラー).*$/, "");
    if (clean.length >= 4) found.push(clean);
  };
  for (const pref of PREFECTURES) {
    let from = 0;
    while (from < compact.length) {
      const idx = compact.indexOf(pref, from);
      if (idx === -1) break;
      const rest = compact.slice(idx + pref.length);
      const m = rest.match(new RegExp(`^([\\u4e00-\\u9fff]{1,8}[市区町村郡])([\\u4e00-\\u9fffヶケ々]{0,12})?(${house})?`));
      if (m?.[1]) push(`${pref}${m[1]}${m[2] || ""}${m[3] || ""}`);
      from = idx + pref.length;
    }
  }
  const cityRe = new RegExp(`[\\u4e00-\\u9fff]{1,8}[市区町村][\\u4e00-\\u9fffヶケ々]{1,12}(?:${house})?`, "g");
  for (const match of compact.matchAll(cityRe)) push(match[0]);
  found.sort((a, b) => streetScore(b) - streetScore(a));
  return found[0] || "";
}

function pickRichAddress(parts) {
  const found = parts.map((part) => findAddress(part)).filter(Boolean);
  if (!found.length) return "";
  found.sort((a, b) => streetScore(b) - streetScore(a));
  const top = found[0];
  if (PREFECTURES.some((pref) => top.startsWith(pref))) return top;
  const prefItem = found.find((item) => PREFECTURES.some((pref) => item.startsWith(pref)));
  if (!prefItem) return top;
  const prefName = PREFECTURES.find((pref) => prefItem.startsWith(pref));
  const after = prefItem.slice(prefName.length);
  const locality = (after.match(/^[\u4e00-\u9fff]{1,8}[市区町村郡]/) || [""])[0];
  const town = after.slice(locality.length).replace(/[0-9０-９丁目番地号\-－−‐‒–—ー].*$/, "");
  if (town && top.includes(town)) return `${prefName}${locality}${top.slice(top.indexOf(town))}`;
  if (locality && top.startsWith(locality)) return `${prefName}${top}`;
  return streetScore(prefItem) >= streetScore(top) ? prefItem : top;
}

export function findStation(text) {
  if (!text) return "";
  const near = String(text).match(/(?:最寄り駅|最寄駅|最寄り|最寄)(?:は|：|:)?\s*([^\s、。|｜,，/]{1,18}駅)/);
  if (near) return near[1].replace(/^(?:は|が)/, "");
  const matches = [...String(text).matchAll(/[A-Za-z0-9ぁ-んァ-ヶ一-龯・ー]{1,18}駅/g)].map((m) => m[0]);
  for (const raw of matches) {
    const name = raw.replace(/^(?:最寄り|各駅|地下鉄|JR)+/, "");
    if (name.length >= 2 && name.length <= 14 && name !== "駅" && !/^(最寄り駅|各駅)$/.test(name)) return name;
  }
  return "";
}

const ORG = {
  id: "Organization",
  label: "企业/机构 (Organization)",
  schema: "Organization",
  keyword: "",
  ja: "企業",
  nearbyTypes: ["point_of_interest"],
};

const LODGING = {
  id: "LodgingBusiness",
  label: "住宿 (LodgingBusiness)",
  schema: "LodgingBusiness",
  keyword: "民宿",
  ja: "宿泊",
  nearbyTypes: ["lodging"],
};

function categoryFromType(schemaType) {
  const type = String(schemaType || "");
  if (!type) return null;
  if (/NailSalon/i.test(type)) return NAIL;
  for (const rule of CATEGORIES) {
    if (rule.schema && type.toLowerCase() === String(rule.schema).toLowerCase()) return rule;
  }
  if (/LodgingBusiness|Hotel|BedAndBreakfast|Hostel/i.test(type)) return LODGING;
  if (/Organization|Corporation/i.test(type)) return ORG;
  if (/LocalBusiness|ProfessionalService|Store/i.test(type)) return LOCAL;
  return null;
}

export function detectCategory({ name = "", title = "", h1 = "", meta = "", hero = "", body = "", schemaType = "" }) {
  const primary = [name, title, h1, meta, hero].join("\n");
  if (/nail|ネイル|美甲/i.test(primary)) return NAIL;
  let best = null;
  let bestScore = 0;
  for (const rule of CATEGORIES) {
    if (!rule.re) continue;
    const score = rule.re.test(primary) ? 5 : 0;
    if (score > bestScore) {
      best = rule;
      bestScore = score;
    }
  }
  if (best && bestScore >= 5) return best;
  const fromSchema = categoryFromType(schemaType);
  if (fromSchema) return fromSchema;
  if (/nail|ネイル|美甲/i.test(body)) return NAIL;
  for (const rule of CATEGORIES) {
    if (!rule.re || rule.id === "Restaurant") continue;
    if (rule.re.test(String(body).slice(0, 600))) return rule;
  }
  return LOCAL;
}

export function extractSellingPoints(...texts) {
  const text = texts.filter(Boolean).join("\n");
  const found = [];
  const patterns = [
    /ワンカラー\s*[0-9０-９]{0,3}[,，]?[0-9０-９]{0,4}\s*円?[〜～~]*/g,
    /マグネットネイル/g,
    /ジェルネイル/g,
    /フットネイル/g,
    /[0-9０-９]{1,3}[,，][0-9０-９]{3}\s*円[〜～~]*/g,
    /[0-9０-９]{3,5}\s*円[〜～~]/g,
  ];
  const push = (phrase) => {
    const clean = phrase.replace(/\s+/g, "");
    if (clean.length < 2) return;
    const idx = found.findIndex((item) => item.includes(clean) || clean.includes(item));
    if (idx === -1) found.push(clean);
    else if (clean.length > found[idx].length) found[idx] = clean;
  };
  for (const re of patterns) {
    for (const match of text.matchAll(re)) push(match[0]);
  }
  return found;
}

function tokensPresent(text, tokens) {
  const src = text || "";
  const out = [];
  for (const token of tokens) {
    if (!token || out.includes(token)) continue;
    if (src.includes(token)) out.push(token);
  }
  return out;
}

function ensureTokens(text, tokens) {
  let out = usable(text);
  for (const token of tokens) {
    if (token && !out.includes(token)) out = out ? `${out}｜${token}` : token;
  }
  return out.replace(/｜{2,}/g, "｜").replace(/^[｜\s]+|[｜\s]+$/g, "");
}

export function shortLocation(address) {
  const addr = usable(address);
  if (!addr) return "";
  for (const pref of PREFECTURES) {
    if (addr.startsWith(pref)) return addr.slice(pref.length);
  }
  return addr;
}

const HOUSE_TAIL = /(?:[0-9０-９]+丁目)?[0-9０-９]+(?:(?:[-－−‐‒–—ー]|番地|番|の)[0-9０-９]+)?(?:号|番地)?$/;
const CONVERSION = /予約|プライベート|隠れ家|24\s*時間|完全予約|個室|クーポン|当日|円|ワンカラー|マグネット|ジェル|フット/;

export function titleArea(address) {
  return usable(address).replace(HOUSE_TAIL, "").replace(/[丁目番地号\-－−‐‒–—ー]+$/, "");
}

function textHasPlace(value, address) {
  const text = String(value || "");
  if (!text.trim()) return false;
  if (/[都道府県市区町村]/.test(text)) return true;
  const area = titleArea(address);
  if (area && text.replace(/\s+/g, "").includes(area.replace(/\s+/g, ""))) return true;
  const parts = splitAddressParts(address || "");
  if (parts.addressLocality && text.includes(parts.addressLocality)) return true;
  const town = String(parts.streetAddress || "").replace(/[0-9０-９].*$/, "");
  return town.length >= 2 && text.includes(town);
}

function hasShopName(title, name) {
  const shop = usable(name);
  if (!shop) return true;
  return String(title || "").includes(shop);
}

function hasCategoryWord(title, category) {
  const text = String(title || "");
  if (!category || category.schema === "LocalBusiness") return true;
  if (category.schema === "NailSalon") return /ネイル|nail|美甲/i.test(text);
  return [category.ja, category.keyword].filter(Boolean).some((word) => text.includes(word));
}

function hasConversion(title, sellingPoints) {
  const text = String(title || "");
  if (CONVERSION.test(text)) return true;
  return (sellingPoints || []).some((point) => point && text.includes(point));
}

function titleReady(title, { name, address, category, sellingPoints }) {
  if (!usable(title)) return false;
  return hasShopName(title, name) && textHasPlace(title, address) && hasCategoryWord(title, category) && hasConversion(title, sellingPoints);
}

export function rewriteCopy({ title, meta, name, address, station, category, sellingPoints }) {
  const addr = usable(address);
  const area = titleArea(addr);
  const loc = shortLocation(area);
  const shop = usable(name);
  const stop = usable(station);
  const keepsMeta = tokensPresent(meta, [area, loc, stop, ...sellingPoints]);
  const service = category?.schema === "NailSalon" ? "ネイルサロン" : category?.schema === "LocalBusiness" ? "" : category?.ja || "";

  let afterTitle = "";
  if (!usable(title)) {
    afterTitle = [shop, area, service, sellingPoints[0] || ""].filter(Boolean).join("｜");
  } else if (titleReady(title, { name: shop, address: addr, category, sellingPoints })) {
    afterTitle = title.trim();
  } else {
    afterTitle = title.trim();
    if (!textHasPlace(afterTitle, addr) && area) afterTitle = `${afterTitle}｜${area}`;
    if (service && !hasCategoryWord(afterTitle, category)) afterTitle = `${afterTitle}｜${service}`;
    if (!hasConversion(afterTitle, sellingPoints) && sellingPoints[0]) afterTitle = `${afterTitle}｜${sellingPoints[0]}`;
    if (!afterTitle.includes(title.trim())) afterTitle = title.trim();
  }
  if (!afterTitle || PLACEHOLDER.test(afterTitle)) afterTitle = (title || shop || "").trim();

  let afterMeta = usable(meta);
  if (!afterMeta) {
    afterMeta = [shop, area, stop, ...sellingPoints].filter(Boolean).join("。");
  }
  afterMeta = ensureTokens(afterMeta, keepsMeta);
  if (!afterMeta || PLACEHOLDER.test(afterMeta)) {
    afterMeta = usable(meta) || [shop, area, stop, ...sellingPoints].filter(Boolean).join("。");
  }

  return {
    beforeTitle: title || "",
    afterTitle,
    beforeMeta: meta || "无",
    afterMeta,
  };
}

function guessName(title, h1) {
  const parts = String(title || "")
    .split(/[|｜\-–—]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const brand = parts.find((part) => part.length <= 40 && !/[県市区町村]/.test(part) && !/円/.test(part));
  return usable(brand) || usable(h1) || usable(parts[0]) || "未识别店铺";
}

function existingBusinessType(nodes) {
  for (const node of nodes) {
    const type = node["@type"];
    const list = Array.isArray(type) ? type : type ? [type] : [];
    const hit = list.find((item) => /Salon|Restaurant|Cafe|Store|LocalBusiness|Nail/i.test(String(item)));
    if (hit) return String(hit);
  }
  return "";
}

function postalAddress(address) {
  const parts = splitAddressParts(address);
  if (!parts.addressRegion && !parts.addressLocality && !parts.streetAddress) return undefined;
  const out = { "@type": "PostalAddress", addressCountry: "JP" };
  if (parts.addressRegion) out.addressRegion = parts.addressRegion;
  if (parts.addressLocality) out.addressLocality = parts.addressLocality;
  if (parts.streetAddress) out.streetAddress = parts.streetAddress;
  return out;
}

function buildSuggestions({ title, meta, h1, name, address, station, category, sellingPoints, pageUrl, hasCanonical, existingType, jsonLdMode }) {
  const area = titleArea(address);
  const rewrites = rewriteCopy({ title, meta, name, address, station, category, sellingPoints });
  const placeOk = textHasPlace(title, address);
  const ready = titleReady(title, { name, address, category, sellingPoints });
  const items = [];

  const titleSame = (rewrites.afterTitle || "").trim() === (title || "").trim();
  let titleReason = "原文已有地区和卖点，保持不动。";
  if (!title) titleReason = "这个子页面没有 Title。";
  else if (ready || (placeOk && titleSame)) titleReason = "Title 已包含店名、地区、品类和预约/卖点，保持原文。";
  else if (!placeOk && area) titleReason = `Title 里没有地区，只补「${area}」，不写门牌号，原有词语保留。`;
  else if (!hasConversion(title, sellingPoints) && sellingPoints.length) titleReason = `补上「${sellingPoints[0]}」，原有卖点全部保留。`;
  else if (!hasCategoryWord(title, category)) titleReason = `补上品类词「${category.ja}」，原句不删。`;
  items.push({
    field: "Title",
    action: titleSame ? "保留" : "修改",
    before: title || "",
    after: titleSame ? title || "" : rewrites.afterTitle,
    reason: titleReason,
  });

  const metaSame = (rewrites.afterMeta || "").trim() === (meta || "").trim();
  let metaReason = "Meta 保持原文，不覆盖已有内容。";
  if (!metaSame && !meta) metaReason = "这个子页面没有 Meta Description。";
  else if (!metaSame && !textHasPlace(meta, address) && area) metaReason = `Meta 里没有地区，补上「${area}」，不写门牌号，原句不删。`;
  else if (!metaSame && !hasConversion(meta, sellingPoints) && sellingPoints.length) metaReason = `Meta 里没有价格卖点，补上「${sellingPoints.join("、")}」。`;
  items.push({
    field: "Meta",
    action: !meta || !metaSame ? "修改" : "保留",
    before: meta || "",
    after: metaSame ? meta || rewrites.afterMeta : rewrites.afterMeta,
    reason: metaSame ? metaReason : metaReason,
  });

  if (!h1) {
    items.push({
      field: "H1",
      action: "修改",
      before: "",
      after: [name, area, category.ja].filter(Boolean).join(" "),
      reason: "页面没有 H1，用店名、地区和品类补一条。",
    });
  }

  if (!hasCanonical && pageUrl) {
    items.push({
      field: "Canonical",
      action: "修改",
      before: "",
      after: `<link rel="canonical" href="${pageUrl}">`,
      reason: "子页面没有 canonical。加上本页地址，避免和其他店页互相抢排名。",
    });
  }

  items.push({
    field: "JSON-LD",
    action: jsonLdMode === "merge" ? "合并" : "新增",
    before: jsonLdMode === "merge" ? `页面已有 @type ${existingType || category.schema}` : "页面里没有商家 JSON-LD",
    after: "",
    reason: jsonLdMode === "merge"
      ? "保留线上已有字段，只补缺失项。下面是合并后的完整脚本，不要用精简版盖掉原字段。"
      : "页面没有 JSON-LD。下面是完整骨架，未抓到的字段用占位符保留，不要删掉这些键。",
  });

  return items;
}

export function buildJsonLd({ name, address, station, url, schema, telephone }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": schema || "LocalBusiness",
    name: usable(name) || undefined,
    url: url || undefined,
  };
  if (usable(address)) ld.address = postalAddress(address);
  if (usable(station)) ld.areaServed = station;
  if (usable(telephone)) ld.telephone = telephone;
  return ld;
}

function isFilled(value) {
  if (value == null) return false;
  if (typeof value === "string") return Boolean(value.trim());
  if (Array.isArray(value)) return value.some(isFilled);
  if (typeof value === "object") return Boolean(value.url || value["@id"] || value.contentUrl || value.streetAddress || value.addressRegion);
  return true;
}

function summarize(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.length > 90 ? `${value.slice(0, 90)}…` : value;
  if (Array.isArray(value)) return value.map(summarize).filter(Boolean).join("、");
  if (typeof value === "object") return value.url || value.contentUrl || value.streetAddress || JSON.stringify(value).slice(0, 90);
  return String(value);
}

function absolutize(src, pageUrl) {
  if (!src) return "";
  try {
    return new URL(src, pageUrl || undefined).href;
  } catch {
    return src;
  }
}

function halfWidthDigits(value) {
  return String(value || "").replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0));
}

export function splitAddressParts(address) {
  const addr = usable(address);
  const empty = { addressRegion: "", addressLocality: "", streetAddress: "" };
  if (!addr) return empty;
  let region = "";
  let rest = addr;
  for (const pref of PREFECTURES) {
    if (addr.startsWith(pref)) {
      region = pref;
      rest = addr.slice(pref.length);
      break;
    }
  }
  const split = rest.match(/^([\u4e00-\u9fff]{1,8}[市区町村郡])(.*)$/);
  return {
    addressRegion: region,
    addressLocality: split ? split[1] : "",
    streetAddress: (split ? split[2] : rest).trim(),
  };
}

function isFakePostal(value) {
  const normalized = halfWidthDigits(String(value || ""))
    .replace(/[‐−－]/g, "-")
    .replace(/^(\d{3})(\d{4})$/, "$1-$2")
    .trim();
  if (!/^\d{3}-\d{4}$/.test(normalized)) return false;
  if (/^(\d)\1{2}-\1{4}$/.test(normalized)) return true;
  return normalized === "123-4567" || normalized === "012-3456";
}

function isFakePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 8) return false;
  if (/^(\d)\1+$/.test(digits)) return true;
  return ["1234567890", "12345678901", "0123456789", "09012345678", "0312345678"].includes(digits);
}

function findPostal(text) {
  const source = String(text || "");
  const match = source.match(/(?:〒|郵便番号|邮政编码|邮编)\s*[:：]?\s*([0-9０-９]{3})\s*[-‐−－]?\s*([0-9０-９]{4})/);
  if (!match) return "";
  const code = `${halfWidthDigits(match[1])}-${halfWidthDigits(match[2])}`;
  return isFakePostal(code) ? "" : code;
}

function findTelephone($, text) {
  const href = $('a[href^="tel:"]').first().attr("href") || "";
  if (href) return decodeURIComponent(href.replace(/^tel:/i, "")).trim();
  const labeled = String(text || "").match(/(?:電話|TEL|Tel)[:：\s]*([0-9０-９]{2,4}[-‐−－][0-9０-９]{1,4}[-‐−－][0-9０-９]{3,4})/);
  if (labeled) return halfWidthDigits(labeled[1]);
  const plain = String(text || "").match(/0[0-9０-９]{1,3}[-‐−－][0-9０-９]{1,4}[-‐−－][0-9０-９]{3,4}/);
  return plain ? halfWidthDigits(plain[0]) : "";
}

function findImage($, pageUrl) {
  const og = $('meta[property="og:image"]').attr("content") || $('meta[name="twitter:image"]').attr("content") || "";
  if (og) return absolutize(og, pageUrl);
  let src = "";
  $("img[src]").each((_, el) => {
    if (src) return;
    const candidate = $(el).attr("src") || "";
    if (!candidate || /pixel|spacer|data:image|icon|logo\.svg|favicon/i.test(candidate)) return;
    src = candidate;
  });
  return src ? absolutize(src, pageUrl) : "";
}

function findPriceRange(text, sellingPoints) {
  const source = `${sellingPoints.join("\n")}\n${text || ""}`;
  const yen = source.match(/[¥￥]\s*([0-9０-９,，]+)\s*[~〜～]/);
  if (yen) return `¥${halfWidthDigits(yen[1]).replace(/，/g, ",")}~`;
  const amount = source.match(/([0-9０-９]{1,3}[,，][0-9０-９]{3}|[0-9０-９]{3,5})\s*円\s*([〜～~])?/);
  if (!amount) return "";
  return `¥${halfWidthDigits(amount[1]).replace(/，/g, ",")}${amount[2] ? "~" : ""}`;
}

function hoursFromSpec(spec) {
  const list = [].concat(spec || []).filter(Boolean);
  if (!list.length) return "";
  const opens = list[0].opens || "";
  const closes = list[0].closes || "";
  if (!opens || !closes) return "";
  const days = list.flatMap((item) => [].concat(item.dayOfWeek || [])).map((day) => String(day).split("/").pop());
  const span = days.length >= 7 ? "Mo-Su" : days.map((day) => day.slice(0, 2)).join(",");
  return `${span} ${opens.slice(0, 5)}-${closes.slice(0, 5)}`.trim();
}

function findOpeningHours(text) {
  const source = String(text || "");
  const time = source.match(/([0-9０-９]{1,2})[:：]([0-9０-９]{2})\s*[~〜～\-－−到至]\s*([0-9０-９]{1,2})[:：]([0-9０-９]{2})/);
  if (!time) return "";
  const pad = (value) => halfWidthDigits(value).padStart(2, "0");
  const clock = `${pad(time[1])}:${pad(time[2])}-${pad(time[3])}:${pad(time[4])}`;
  if (/年中無休|毎日|月\s*[〜～~\-ー－到至]\s*日/.test(source)) return `Mo-Su ${clock}`;
  const closed = source.match(/定休日[:：]?\s*([月火水木金土日])/);
  if (closed?.[1] === "月") return `Tu-Su ${clock}`;
  if (closed) {
    const names = ["月", "火", "水", "木", "金", "土", "日"];
    const codes = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
    const open = names.filter((day) => day !== closed[1]).map((day) => codes[names.indexOf(day)]);
    return `${open.join(",")} ${clock}`;
  }
  return `Mo-Su ${clock}`;
}

const BUSINESS_TYPE = /NailSalon|BeautySalon|HairSalon|HealthAndBeautyBusiness|LocalBusiness|Restaurant|Cafe|FoodEstablishment|Store|LodgingBusiness|ProfessionalService/i;

function businessNodes(nodes) {
  return nodes.filter((node) => {
    const types = [].concat(node?.["@type"] || []);
    return types.some((type) => BUSINESS_TYPE.test(String(type))) || node?.address;
  });
}

function readJsonLdIn($, root) {
  const nodes = [];
  $(root).find('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      flattenLd(JSON.parse(raw), nodes);
    } catch {
      /* keep going; broken blocks are not the page's business schema */
    }
  });
  return nodes;
}

function richerStreet(current, scraped) {
  if (!isFilled(current)) return scraped || "";
  if (!isFilled(scraped)) return current;
  const left = String(current);
  const right = String(scraped);
  if (right.includes(left) && streetScore(right) > streetScore(left)) return right;
  if (left.includes(right)) return left;
  return streetScore(left) >= streetScore(right) ? left : right;
}

function orderJsonLd(ld) {
  const addr = ld.address && typeof ld.address === "object" ? ld.address : {};
  const orderedAddr = {
    "@type": "PostalAddress",
    postalCode: addr.postalCode,
    addressCountry: addr.addressCountry || "JP",
    addressRegion: addr.addressRegion,
    addressLocality: addr.addressLocality,
    streetAddress: addr.streetAddress,
  };
  for (const [key, value] of Object.entries(addr)) {
    if (!(key in orderedAddr)) orderedAddr[key] = value;
  }
  const ordered = {
    "@context": ld["@context"] || "https://schema.org",
    "@type": ld["@type"],
    name: ld.name,
    url: ld.url,
    image: ld.image,
    telephone: ld.telephone,
    priceRange: ld.priceRange,
    openingHours: ld.openingHours,
    address: orderedAddr,
  };
  for (const [key, value] of Object.entries(ld)) {
    if (!(key in ordered)) ordered[key] = value;
  }
  return ordered;
}

export function wrapJsonLdScript(data) {
  const raw = JSON.stringify(data, null, 2);
  JSON.parse(raw);
  return `<script type="application/ld+json">\n${raw}\n</script>`;
}

export function jsonLdPlain(data) {
  const raw = JSON.stringify(data, null, 2);
  JSON.parse(raw);
  return raw;
}

function mergeJsonLd({ existing, schema, name, url, scraped }) {
  const base = existing ? JSON.parse(JSON.stringify(existing)) : {};
  const kept = [];
  const gaps = [];
  const hadExisting = Boolean(existing);

  base["@context"] = base["@context"] || "https://schema.org";
  const existingType = [].concat(base["@type"] || [])[0] || "";
  if (!existingType) {
    base["@type"] = schema || "LocalBusiness";
    gaps.push(`补全 @type：${base["@type"]}`);
  } else {
    kept.push(`@type：${existingType}`);
    if (schema && existingType === "LocalBusiness" && schema !== "LocalBusiness") {
      gaps.push(`建议把 @type 从 LocalBusiness 细化为 ${schema}。合并版先保留线上的 ${existingType}，确认后再改。`);
    }
  }

  const fill = (key, value, placeholder, label) => {
    if (isFilled(base[key])) {
      kept.push(`${label}：${summarize(base[key])}`);
      return;
    }
    if (isFilled(value)) {
      base[key] = value;
      gaps.push(`补全 ${label}：${summarize(value)}`);
      return;
    }
    base[key] = placeholder;
    gaps.push(`缺失 ${label}，已留占位符`);
  };

  fill("name", name, "【填真实店名，无则删行】", "name");
  fill("url", url, "【填本页 URL，无则删行】", "url");
  fill("image", scraped.image, "【填真实主图 URL，无则删行】", "image");
  fill("telephone", scraped.telephone, "【填真实电话，无则删行】", "telephone");
  fill("priceRange", scraped.priceRange, "【填真实价格区间，无则删行】", "priceRange");
  fill("openingHours", scraped.openingHours, "【填真实营业时间，无则删行】", "openingHours");

  const addr = base.address && typeof base.address === "object" ? { ...base.address } : {};
  addr["@type"] = "PostalAddress";
  const fillAddr = (key, value, placeholder, label) => {
    const current = addr[key];
    if (key === "streetAddress") {
      const next = richerStreet(current, value);
      if (isFilled(current) && next === current) {
        kept.push(`${label}：${summarize(current)}`);
        return;
      }
      if (isFilled(next)) {
        if (isFilled(current) && next !== current) gaps.push(`补全 ${label}：${summarize(current)} → ${summarize(next)}`);
        else gaps.push(`补全 ${label}：${summarize(next)}`);
        addr[key] = next;
        return;
      }
    } else if (isFilled(current)) {
      kept.push(`${label}：${summarize(current)}`);
      return;
    } else if (isFilled(value)) {
      addr[key] = value;
      gaps.push(`补全 ${label}：${summarize(value)}`);
      return;
    }
    addr[key] = placeholder;
    gaps.push(`缺失 ${label}，已留占位符`);
  };

  if (!isFilled(addr.addressCountry)) {
    const region = addr.addressRegion || scraped.addressRegion || "";
    if (PREFECTURES.some((pref) => String(region).startsWith(pref))) {
      addr.addressCountry = "JP";
      gaps.push("补全 addressCountry：JP");
    } else {
      addr.addressCountry = "【填真实国家代码，无则删行】";
      gaps.push("缺失 addressCountry，已留占位符");
    }
  } else {
    kept.push(`addressCountry：${addr.addressCountry}`);
  }
  fillAddr("postalCode", isFakePostal(scraped.postalCode) ? "" : scraped.postalCode, "【填真实邮编，无则删行】", "postalCode");
  fillAddr("addressRegion", scraped.addressRegion, "【填真实都道府县，无则删行】", "addressRegion");
  fillAddr("addressLocality", scraped.addressLocality, "【填真实市区町村，无则删行】", "addressLocality");
  fillAddr("streetAddress", scraped.streetAddress, "【填真实町名与门牌号，无则删行】", "streetAddress");
  base.address = addr;

  return {
    jsonld: orderJsonLd(base),
    kept,
    gaps,
    mode: hadExisting ? "merge" : "create",
  };
}

function buildEditPrompt({ suggestions, jsonLdScript, report }) {
  const title = suggestions.find((item) => item.field === "Title");
  const meta = suggestions.find((item) => item.field === "Meta");
  const kept = report.kept || [];
  const gaps = report.gaps || [];
  const lines = [
    "请修改这个子页面。复制前请替换或删除所有带【】的占位符行。",
    "",
    "必须保留：",
    "- 现有 Title 和 Meta。不要改差，不要删掉已有的地区词和价格卖点。",
    "- 原有业务数据文件（如 partners.ts）里的真实字段。不要用假邮编、假电话或其他假数字覆盖。",
    "",
    `Title（${title?.action || "保留"}）：`,
    title?.action === "修改" ? title.after : title?.before || "",
    title?.reason ? `说明：${title.reason}` : "",
    "",
    `Meta（${meta?.action || "保留"}）：`,
    meta?.action === "修改" ? meta.after : meta?.before || "",
    meta?.reason ? `说明：${meta.reason}` : "",
    "",
    "本次保留的线上已有字段：",
    ...(kept.length ? kept.map((item) => `- ${item}`) : ["- 页面还没有可保留的 JSON-LD 字段"]),
    "",
    "本次新增或待补全字段：",
    ...(gaps.length ? gaps.map((item) => `- ${item}`) : ["- 没有待补项"]),
    "",
    "把下面合并后的完整 JSON-LD 放进 <head>。带【】的值不是真实数据，上线前必须替换或删除那一行。",
    jsonLdScript,
  ];
  return lines.filter((line) => line !== "").join("\n");
}

function pathOf(value) {
  try {
    return new URL(value, "https://example.com").pathname || "";
  } catch {
    return "";
  }
}

function isPartnerPath(pathname) {
  return /\/partners\/[^/]+/i.test(pathname || "");
}

function nodeTypes(node) {
  return [].concat(node?.["@type"] || []).map((type) => String(type));
}

function nodeAddress(node) {
  const address = node?.address;
  if (!address || typeof address !== "object") return null;
  const addressRegion = address.addressRegion || "";
  const addressLocality = address.addressLocality || "";
  const streetAddress = address.streetAddress || "";
  const raw = [addressRegion, addressLocality, streetAddress].filter(Boolean).join("");
  if (!raw) return null;
  return {
    addressRegion,
    addressLocality,
    streetAddress,
    postalCode: address.postalCode || "",
    raw,
  };
}

function samePlace(left, right) {
  const a = String(left || "").replace(/\s+/g, "");
  const b = String(right || "").replace(/\s+/g, "");
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

function absolutePath(href, pageUrl) {
  try {
    return new URL(href, pageUrl || "https://example.com").pathname;
  } catch {
    return href || "";
  }
}

function pickMainNode(nodes, { title, h1, pageUrl }) {
  const pagePath = pathOf(pageUrl);
  const partnerPage = isPartnerPath(pagePath);
  const identity = `${title}\n${h1}`;
  const related = [];
  const mains = [];
  for (const node of nodes) {
    const nodePath = pathOf(typeof node.url === "string" ? node.url : "");
    const partnerNode = isPartnerPath(nodePath);
    if (partnerPage) {
      if (nodePath && nodePath !== pagePath && !nodePath.startsWith(`${pagePath}/`)) related.push(node);
      else mains.push(node);
      continue;
    }
    if (partnerNode) related.push(node);
    else mains.push(node);
  }
  const named = mains.find((node) => {
    const name = String(node.name || "");
    return name.length >= 2 && identity.includes(name);
  });
  const org = mains.find((node) => nodeTypes(node).some((type) => /Organization|Corporation/i.test(type)));
  const main = named || org || mains[0] || null;
  return { main, related, partnerPage };
}

function heroText($) {
  const section = $("main section, body section").first();
  if (!section.length) return "";
  return section.clone().find("nav,a[href*='/partners/']").remove().end().text().replace(/\s+/g, " ").trim().slice(0, 500);
}

function mainCopy($, pageUrl) {
  const pagePath = pathOf(pageUrl);
  const clone = $("body").clone();
  clone.find("script,style,noscript,nav,footer,header").remove();
  clone.find("a[href*='/partners/']").each((_, el) => {
    const href = absolutePath($(el).attr("href") || "", pageUrl);
    const self = pagePath && (href === pagePath || href.startsWith(`${pagePath}/`) || href.startsWith(`${pagePath}#`));
    if (self) return;
    const card = $(el).closest("li, article");
    const host = card.length ? card : $(el);
    if (host.text().replace(/\s+/g, "").length < 120) host.remove();
    else $(el).remove();
  });
  return clone.text().replace(/\s+/g, " ").trim();
}

function relatedFromLinks($, pageUrl) {
  const pagePath = pathOf(pageUrl);
  const seen = new Set();
  const out = [];
  $("a[href*='/partners/']").each((_, el) => {
    const href = absolutePath($(el).attr("href") || "", pageUrl);
    if (!isPartnerPath(href)) return;
    if (pagePath && (href === pagePath || href.startsWith(`${pagePath}/`))) return;
    const spans = $(el).find("span");
    const last = spans.last().text().replace(/\s+/g, " ").trim();
    const name = last && last.length <= 40 ? last : $(el).text().replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || seen.has(href)) return;
    seen.add(href);
    out.push({ name, url: href, type: "", address: "", role: "内链关联实体" });
  });
  return out;
}

export function analyzeHtml(html, pageUrl) {
  const $ = cheerio.load(html || "");
  const title = $("title").first().text().replace(/\s+/g, " ").trim();
  const meta =
    $('meta[name="description"]').attr("content") ||
    $('meta[property="og:description"]').attr("content") ||
    "";
  const h1 = $("h1").first().text().replace(/\s+/g, " ").trim();
  const nodes = businessNodes([...readJsonLdIn($, "head"), ...readJsonLdIn($, "body")]);
  const picked = pickMainNode(nodes, { title, h1, pageUrl });
  const mainInHead = businessNodes(readJsonLdIn($, "head")).some(
    (node) => node.name === picked.main?.name && nodeTypes(node).join() === nodeTypes(picked.main).join(),
  );
  const hero = heroText($);
  const copy = mainCopy($, pageUrl);
  const primaryText = `${title}\n${meta}\n${h1}\n${hero}`;
  const nameFromEntity = String(picked.main?.name || "");
  const name = nameFromEntity && `${title}\n${h1}`.includes(nameFromEntity) ? nameFromEntity : guessName(title, h1);
  const mainAddr = nodeAddress(picked.main);
  const fallbackAddress = pickRichAddress([title, meta, h1, hero, copy.slice(0, 1200)]);
  const parts = mainAddr
    ? {
        addressRegion: mainAddr.addressRegion,
        addressLocality: mainAddr.addressLocality,
        streetAddress: mainAddr.streetAddress,
      }
    : splitAddressParts(fallbackAddress);
  const address = mainAddr?.raw || fallbackAddress;
  const stationScope = picked.partnerPage ? `${primaryText}\n${copy.slice(0, 800)}` : primaryText;
  const station = findStation(stationScope) || "";
  const schemaType = nodeTypes(picked.main)[0] || "";
  const category = detectCategory({
    name,
    title,
    h1,
    meta,
    hero,
    body: picked.partnerPage ? "" : copy.slice(0, 800),
    schemaType,
  });
  const sellingPoints = extractSellingPoints(title, meta, h1, hero);
  const linkEntities = relatedFromLinks($, pageUrl);
  const schemaEntities = picked.related.map((node) => ({
    name: String(node.name || "未命名实体"),
    url: typeof node.url === "string" ? node.url : "",
    type: nodeTypes(node)[0] || "",
    address: nodeAddress(node)?.raw || "",
    role: "内链关联实体",
  }));
  const relatedEntities = [...schemaEntities, ...linkEntities].filter((item, index, list) => {
    const key = item.url || item.name;
    return key && list.findIndex((other) => (other.url || other.name) === key) === index;
  });
  const otherAddresses = [];
  const pushOther = (value) => {
    const text = String(value || "").replace(/\s+/g, "");
    if (!text || samePlace(text, address)) return;
    if (otherAddresses.some((item) => samePlace(item, text))) return;
    otherAddresses.push(text);
  };
  for (const entity of schemaEntities) pushOther(entity.address);
  if (!picked.partnerPage) {
    $("a[href*='/partners/']").each((_, el) => {
      const card = $(el).closest("li, article");
      pushOther(findAddress((card.length ? card : $(el)).text()));
    });
  }
  const addressNote = otherAddresses.length ? "存在多实体地址（疑似合作/分店内链）" : "";
  const scopeNote = picked.partnerPage ? "本页是 /partners/ 子页，只按这一页的 Title、Meta、Canonical 和 JSON-LD 评估。" : "";
  const loc = shortLocation(address);
  const keywords = [
    loc && category.keyword ? `${loc} ${category.keyword}` : "",
    name,
    station && category.keyword ? `${station} ${category.keyword}` : station,
    ...sellingPoints,
  ].filter(Boolean).filter((item, index, list) => list.indexOf(item) === index).slice(0, 4);

  const hasH1 = $("h1").length > 0;
  const hasMeta = Boolean(meta.trim());
  const hasCanonical = $('link[rel="canonical"]').length > 0;
  const existing = picked.main;
  const existingInHead = Boolean(picked.main) && (mainInHead || picked.partnerPage);
  const existingType = schemaType;
  const phoneScope = picked.partnerPage ? primaryText + copy.slice(0, 800) : primaryText;
  const scrapedTelephone = isFakePhone(existing?.telephone)
    ? ""
    : existing?.telephone || (isFakePhone(findTelephone($, phoneScope)) ? "" : findTelephone($, phoneScope));
  const scrapedImage = (typeof existing?.image === "string" && existing.image) || findImage($, pageUrl);
  const scrapedPrice = findPriceRange(primaryText, sellingPoints);
  const scrapedHours = (typeof existing?.openingHours === "string" && existing.openingHours) || hoursFromSpec(existing?.openingHoursSpecification) || findOpeningHours(phoneScope);
  const scrapedPostal = mainAddr?.postalCode && !isFakePostal(mainAddr.postalCode) ? mainAddr.postalCode : findPostal(phoneScope);
  const fakeNotes = [];
  const existingClean = existing ? JSON.parse(JSON.stringify(existing)) : null;
  if (existingClean?.address && isFakePostal(existingClean.address.postalCode)) {
    fakeNotes.push(`线上 postalCode「${existingClean.address.postalCode}」是假数据，已换成占位符，不要原样上线`);
    delete existingClean.address.postalCode;
  }
  if (isFakePhone(existingClean?.telephone)) {
    fakeNotes.push(`线上 telephone「${existingClean.telephone}」是假数据，已换成占位符，不要原样上线`);
    delete existingClean.telephone;
  }
  const report = mergeJsonLd({
    existing: existingClean,
    schema: category.schema,
    name: name === "未识别店铺" ? "" : name,
    url: pageUrl,
    scraped: {
      image: scrapedImage,
      telephone: scrapedTelephone,
      priceRange: scrapedPrice,
      openingHours: scrapedHours,
      postalCode: scrapedPostal,
      addressRegion: parts.addressRegion,
      addressLocality: parts.addressLocality,
      streetAddress: parts.streetAddress,
    },
  });
  if (fakeNotes.length) report.gaps.unshift(...fakeNotes);
  if (existing && !existingInHead) report.gaps.unshift("JSON-LD 在 body 里，建议挪到 head，合并时不要删已有字段。");
  const jsonld = report.jsonld;
  const jsonLdRaw = jsonLdPlain(jsonld);
  const jsonLdScript = wrapJsonLdScript(jsonld);
  const displayAddress = [parts.addressRegion, parts.addressLocality, parts.streetAddress].filter(Boolean).join("") || address;

  const seoIssues = [
    { level: "yellow", item: "Title", msg: `当前：${title.slice(0, 80) || "缺失"}` },
    { level: hasMeta ? "green" : "red", item: "Meta Description", msg: hasMeta ? "存在" : "缺失" },
    { level: hasH1 ? "green" : "yellow", item: "H1", msg: hasH1 ? "存在" : "缺失" },
    {
      level: existingType ? "green" : "red",
      item: `${category.schema} Schema`,
      msg: existingType ? `页面已有 ${existingType}` : "未检测到",
      showJsonld: true,
    },
    { level: hasCanonical ? "green" : "yellow", item: "Canonical", msg: hasCanonical ? "存在" : "建议添加" },
  ];

  const suggestions = buildSuggestions({
    title,
    meta,
    h1,
    name,
    address: displayAddress,
    station,
    category,
    sellingPoints,
    pageUrl,
    hasCanonical,
    existingType,
    jsonLdMode: report.mode,
  });
  const editPrompt = [
    buildEditPrompt({ suggestions, jsonLdScript, report }),
    scopeNote,
    addressNote ? `${addressNote}。主地址只用主实体，不要改成合作店或分店地址。` : "",
    relatedEntities.length
      ? `内链关联实体（不要当成这一页的行业或地址）：\n${relatedEntities.map((item) => `- ${item.name}${item.address ? ` ${item.address}` : ""}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n\n");

  return {
    profile: {
      name,
      address: displayAddress || "页面未写明地址",
      station: station || "",
      category: category.label,
      keywords,
      addressNote,
      scopeNote,
      otherAddresses,
    },
    relatedEntities,
    category,
    sellingPoints,
    seoIssues,
    suggestions,
    jsonld,
    jsonLdScript,
    jsonLdRaw,
    jsonLdReport: { mode: report.mode, kept: report.kept, gaps: report.gaps },
    editPrompt,
    rewrites: rewriteCopy({
      title,
      meta,
      name,
      address: displayAddress,
      station,
      category,
      sellingPoints,
    }),
    facts: { name, address: displayAddress, station, schema: category.schema, ja: category.ja, sellingPoints },
  };
}

function normalizeLd(value) {
  if (!value) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return stripMarkup(text);
    }
  }
  return value;
}

export function parseModelCopy(raw) {
  if (!raw || typeof raw !== "string") return null;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  let obj;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  let pages = obj.landing_pages || obj.landingPages;
  if (!Array.isArray(pages)) return null;
  pages = pages.filter((page) => page && (page.body || page.content || page.title));
  let gbp = obj.gbp_post || obj.gbpPost || "";
  if (!String(gbp).trim() && pages.length > 3) {
    const extra = pages[3];
    gbp = extra.body || extra.content || "";
    pages = pages.slice(0, 3);
  }
  if (pages.length < 3 || !String(gbp).trim()) return null;
  const drafts = pages.slice(0, 3).map((page, index) => ({
    title: stripMarkup(page.title || `ランディングページ ${index + 1}`),
    body: stripMarkup(page.body || page.content || ""),
    jsonld: normalizeLd(page.jsonld),
  }));
  if (drafts.some((draft) => !draft.body)) return null;
  return { drafts, gbp: stripMarkup(gbp) };
}

export function buildCopyPrompt(facts) {
  const keep = (facts.sellingPoints || []).join("、") || "なし";
  return `次のJSONオブジェクトだけを返してください。前置き、Markdown、アスタリスク、コードフェンスは禁止です。
{"landing_pages":[{"title":"見出し","body":"本文","jsonld":{"@context":"https://schema.org","@type":"${facts.schema}","name":"${facts.name || ""}","address":"${facts.address || ""}"}}],"gbp_post":"投稿文"}
landing_pages は必ず3件。title は見出しであり、「ランディングページ」というラベルにしない。
本文は日本語。住所・価格・サービス名は下の事実だけを使い、ない数字は作らない。
店舗名: ${facts.name || ""}
住所: ${facts.address || "記載なし"}
最寄り駅: ${facts.station || "記載なし"}
カテゴリ型: ${facts.schema || "LocalBusiness"}
必ず残す語句: ${keep}`;
}

export function fallbackCopy(facts) {
  const name = usable(facts.name) || "店舗";
  const address = usable(facts.address);
  const station = usable(facts.station);
  const where = address || "ご案内のエリア";
  const price = (facts.sellingPoints || [])[0] || "";
  const extra = (facts.sellingPoints || []).slice(1).join("、");
  const service = facts.ja || "店舗";
  const jsonld = buildJsonLd({
    name,
    address,
    station,
    schema: facts.schema || "LocalBusiness",
  });
  const offer = [price, extra].filter(Boolean).join("、");
  return {
    drafts: [
      {
        title: address ? `${shortLocation(address) || address}の${service}` : `${name}のご案内`,
        body: `${name}は${where}の${service}です。${offer}`.trim(),
        jsonld,
      },
      {
        title: `${name}のメニュー`,
        body: offer || `${name}のメニューは店舗ページの記載に沿ってご案内します。`,
        jsonld,
      },
      {
        title: station ? `${station}からのアクセス` : `${name}へのアクセス`,
        body: `${where}${station ? `、最寄りは${station}` : ""}。`,
        jsonld,
      },
    ],
    gbp: [name, address, offer].filter(Boolean).join(" "),
  };
}
