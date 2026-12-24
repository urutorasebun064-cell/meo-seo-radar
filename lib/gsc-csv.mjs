const FIELDS = [
  [/^(date|日期|日付)$/i, "date"],
  [/^(query|queries|top queries|搜索词|查询|検索クエリ|クエリ|上位のクエリ)$/i, "query"],
  [/^(page|pages|top pages|landing page|页面|ページ|上位のページ)$/i, "page"],
  [/^(clicks|点击|点击次数|クリック数|クリック)$/i, "clicks"],
  [/^(impressions|展示|曝光|表示回数|表示)$/i, "impressions"],
  [/^(ctr|点击率)$/i, "ctr"],
  [/^(position|排名|平均排名|掲載順位|平均掲載順位)$/i, "position"],
];

function splitTable(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const sample = clean.slice(0, 2000);
  const delim = sample.split("\t").length > sample.split(",").length ? "\t" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function fieldOf(header) {
  const name = header.trim();
  for (const [re, field] of FIELDS) {
    if (re.test(name)) return field;
  }
  return "";
}

function num(value) {
  const raw = String(value ?? "").trim().replace(/,/g, "").replace(/%$/, "");
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function samePage(rowPage, targetUrl) {
  if (!rowPage || !targetUrl) return false;
  try {
    const target = new URL(targetUrl);
    const page = /^https?:\/\//i.test(rowPage) ? new URL(rowPage) : new URL(rowPage, target.origin);
    const host = (value) => value.hostname.replace(/^www\./, "");
    const path = (value) => value.pathname.replace(/\/$/, "") || "/";
    return host(page) === host(target) && path(page) === path(target);
  } catch {
    return rowPage.replace(/\/$/, "") === targetUrl.replace(/\/$/, "");
  }
}

function addMetric(bucket, row) {
  bucket.clicks += row.clicks;
  bucket.impressions += row.impressions;
  bucket.positionWeight += row.position * (row.impressions || 1);
  bucket.weight += row.impressions || 1;
}

function finish(bucket) {
  return {
    clicks: bucket.clicks,
    impressions: bucket.impressions,
    ctr: bucket.impressions ? bucket.clicks / bucket.impressions : 0,
    position: bucket.weight ? bucket.positionWeight / bucket.weight : 0,
  };
}

export function parseGscCsv(text, pageUrl) {
  const rows = splitTable(text);
  let headerIndex = -1;
  let columns = [];
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const mapped = rows[i].map(fieldOf);
    const useful = mapped.filter((field) => field === "clicks" || field === "impressions" || field === "date" || field === "query" || field === "page");
    if (useful.length >= 2 && mapped.includes("clicks") && mapped.includes("impressions")) {
      headerIndex = i;
      columns = mapped;
      break;
    }
  }
  if (headerIndex === -1) {
    return { error: "认不出 Search Console 的 CSV。需要有点击、曝光，以及日期或搜索词列。" };
  }

  const parsed = [];
  for (const cells of rows.slice(headerIndex + 1)) {
    const item = { date: "", query: "", page: "", clicks: 0, impressions: 0, position: 0 };
    columns.forEach((field, index) => {
      if (!field || field === "ctr") return;
      if (field === "clicks" || field === "impressions" || field === "position") item[field] = num(cells[index]);
      else item[field] = cells[index] || "";
    });
    if (!item.date && !item.query && !item.page && !item.clicks && !item.impressions) continue;
    parsed.push(item);
  }

  const hasPage = columns.includes("page");
  let ignoredOtherPages = 0;
  let matched = parsed;
  if (hasPage && pageUrl) {
    matched = parsed.filter((row) => samePage(row.page, pageUrl));
    ignoredOtherPages = parsed.length - matched.length;
  }

  const dayMap = new Map();
  const queryMap = new Map();
  const total = { clicks: 0, impressions: 0, positionWeight: 0, weight: 0 };
  for (const row of matched) {
    addMetric(total, row);
    if (row.date) {
      if (!dayMap.has(row.date)) dayMap.set(row.date, { clicks: 0, impressions: 0, positionWeight: 0, weight: 0 });
      addMetric(dayMap.get(row.date), row);
    }
    if (row.query) {
      if (!queryMap.has(row.query)) queryMap.set(row.query, { clicks: 0, impressions: 0, positionWeight: 0, weight: 0 });
      addMetric(queryMap.get(row.query), row);
    }
  }

  const days = [...dayMap.entries()]
    .map(([date, bucket]) => ({ date, ...finish(bucket) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const queries = [...queryMap.entries()]
    .map(([query, bucket]) => ({ query, ...finish(bucket) }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, 30);

  return {
    error: "",
    hasPage,
    hasDate: columns.includes("date"),
    hasQuery: columns.includes("query"),
    ignoredOtherPages,
    matchedRows: matched.length,
    totals: finish(total),
    days,
    queries,
  };
}
