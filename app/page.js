"use client";
import { useEffect, useState } from "react";
import { parseGscCsv } from "../lib/gsc-csv.mjs";
import { readHttpResponse } from "../lib/read-response.mjs";

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "0.85rem 1rem",
  borderRadius: 8,
  border: "1px solid #30363d",
  background: "#0d1117",
  color: "#e6edf3",
  fontSize: 16,
  minHeight: 44,
};
const buttonStyle = {
  padding: "0.85rem 1.2rem",
  background: "#58a6ff",
  color: "#0c0e11",
  border: "none",
  borderRadius: 8,
  fontWeight: 700,
  cursor: "pointer",
  minHeight: 44,
};
const urlStyle = {
  ...inputStyle,
  display: "block",
  width: "100%",
  minHeight: 76,
  resize: "vertical",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  wordBreak: "break-all",
  lineHeight: 1.45,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  fontSize: 14,
  textOverflow: "clip",
};
const card = {
  background: "#161b22",
  border: "1px solid #30363d",
  borderRadius: 10,
  padding: "1.1rem",
  marginBottom: "1rem",
};

function pct(value) {
  return `${((value || 0) * 100).toFixed(1)}%`;
}

export default function Home() {
  const [host, setHost] = useState("");
  const [url, setUrl] = useState("");
  const [placesKey, setPlacesKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [html, setHtml] = useState("");
  const [debug, setDebug] = useState(null);
  const [gsc, setGsc] = useState(null);
  const [gscError, setGscError] = useState("");
  const [ldView, setLdView] = useState("script");

  useEffect(() => {
    setHost(window.localStorage.getItem("seo-host") || "");
  }, []);

  const saveHost = (value) => {
    setHost(value);
    window.localStorage.setItem("seo-host", value.trim());
  };

  const copy = (text) => {
    navigator.clipboard.writeText(text).then(() => alert("已复制"));
  };

  const analyze = async () => {
    const raw = url.trim();
    const source = html.trim();
    if (!raw && !source) {
      setError("先贴子页面 URL，或粘贴网页 HTML");
      setDebug(null);
      return;
    }
    let pageUrl = "";
    if (raw) {
      try {
        pageUrl = new URL(raw).href;
      } catch {
        setError("URL 需要以 http 或 https 开头");
        setDebug(null);
        return;
      }
    }
    const locked = host.trim().replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "");
    if (locked && pageUrl) {
      const pageHost = new URL(pageUrl).hostname.replace(/^www\./, "");
      if (pageHost !== locked && !pageHost.endsWith(`.${locked}`)) {
        setError(`只分析 ${locked} 下的子页面`);
        setDebug(null);
        return;
      }
    }
    setLoading(true);
    setError("");
    setDebug(null);
    setData(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pageUrl, html: source, placesKey: placesKey.trim(), allowedHost: locked }),
      });
      const rawRes = await readHttpResponse(res);
      if (!rawRes.isJson) {
        setDebug({ status: rawRes.status, headers: rawRes.headers, preview: rawRes.preview });
        setError("体检接口返回的不是 JSON");
        return;
      }
      if (rawRes.json.fetchDebug) setDebug(rawRes.json.fetchDebug);
      if (rawRes.json.placesDebug) setDebug((prev) => prev || rawRes.json.placesDebug);
      if (rawRes.json.error && !rawRes.json.profile) {
        setError(rawRes.json.error);
        return;
      }
      setData(rawRes.json);
      if (rawRes.json.error) setError(rawRes.json.error);
    } catch (e) {
      setDebug({ status: 0, headers: {}, preview: String(e?.message || e).slice(0, 200) });
      setError("体检请求没有完成");
    } finally {
      setLoading(false);
    }
  };

  const onCsv = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setGscError("");
    const text = await file.text();
    const parsed = parseGscCsv(text, url.trim());
    if (parsed.error) {
      setGsc(null);
      setGscError(parsed.error);
      return;
    }
    if (parsed.hasPage && !url.trim()) {
      setGsc(null);
      setGscError("这份表有页面列。先在上面填子页面 URL，再导入，才能筛出这一页。");
      return;
    }
    if (!parsed.matchedRows) {
      setGsc(null);
      setGscError("表里没有这个子页面的数据。在 Search Console 里按该 URL 筛选后再导出。");
      return;
    }
    setGsc(parsed);
  };

  const maxImp = Math.max(1, ...(gsc?.days || []).map((day) => day.impressions));

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", background: "#0c0e11", color: "#e6edf3", minHeight: "100vh", padding: "1.5rem 1rem 3rem" }}>
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <h1 style={{ textAlign: "center", margin: "0 0 0.35rem", color: "#e6edf3", fontSize: "1.8rem", letterSpacing: 0 }}>SEO技术</h1>
        <p style={{ textAlign: "center", color: "#8b949e", margin: "0 0 1.4rem", fontSize: 15, lineHeight: 1.5 }}>
          只体检你自己主域名下的单个子页面
        </p>

        <div style={{ ...card, display: "grid", gap: 8 }}>
          <label style={{ color: "#8b949e", fontSize: 13 }}>主域名</label>
          <input value={host} onChange={(e) => saveHost(e.target.value)} placeholder="example.com" style={inputStyle} />
        </div>

        <section style={card}>
          <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>1. 单页 SEO 体检</h2>
          <p style={{ margin: "0 0 12px", color: "#8b949e", fontSize: 14, lineHeight: 1.5 }}>只看这一条 URL。好的 Title / Meta 会保留，并给出能直接粘贴的 JSON-LD。</p>
          <textarea
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://你的域名/店铺/很长的子页面路径"
            spellCheck={false}
            style={urlStyle}
          />
          <label style={{ display: "block", margin: "12px 0 6px", color: "#8b949e", fontSize: 13 }}>手动粘贴网页 HTML / 源码</label>
          <textarea
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            placeholder="抓不到外站时，把这个子页面的源码贴在这里，一样能出体检和 JSON-LD"
            spellCheck={false}
            style={{ ...urlStyle, minHeight: 140 }}
          />
          <button type="button" onClick={analyze} disabled={loading} style={{ ...buttonStyle, marginTop: 10, opacity: loading ? 0.7 : 1 }}>
            {loading ? "读取中..." : "体检此页"}
          </button>
          {error ? <div style={{ color: "#f85149", marginTop: 10, fontSize: 14 }}>{error}</div> : null}
          {debug ? (
            <div style={{ marginTop: 10, background: "#0d1117", borderRadius: 6, padding: 12, fontSize: 13 }}>
              <div style={{ color: "#e3b341", marginBottom: 6 }}>状态码 {debug.status ?? "无"}</div>
              <div style={{ color: "#8b949e" }}>响应头</div>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "4px 0 8px" }}>{Object.entries(debug.headers || {}).map(([key, value]) => `${key}: ${value}`).join("\n") || "（无）"}</pre>
              <div style={{ color: "#8b949e" }}>响应前 200 字</div>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "4px 0 0" }}>{debug.preview || "（空）"}</pre>
            </div>
          ) : null}
          {loading ? <div style={{ color: "#8b949e", marginTop: 10, fontSize: 14 }}>正在读取这个子页面</div> : null}

          {data ? (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 12, marginBottom: 14 }}>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>店名</div><div style={{ fontWeight: 650 }}>{data.profile?.name}</div></div>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>品类</div><div>{data.profile?.category}</div></div>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>地址</div><div>{data.profile?.address}</div>{data.profile?.station ? <div style={{ color: "#8b949e", fontSize: 13 }}>{data.profile.station}</div> : null}</div>
              </div>
              {data.profile?.scopeNote ? <div style={{ color: "#8b949e", fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>{data.profile.scopeNote}</div> : null}
              {data.profile?.addressNote ? (
                <div style={{ background: "#d2992222", color: "#e3b341", padding: "10px 12px", borderRadius: 6, fontSize: 14, lineHeight: 1.5, marginBottom: 10 }}>
                  {data.profile.addressNote}
                  {data.profile.otherAddresses?.length ? `：${data.profile.otherAddresses.join("、")}` : ""}
                </div>
              ) : null}
              {data.relatedEntities?.length ? (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ color: "#8b949e", fontSize: 13, marginBottom: 4 }}>内链关联实体（不计入本页行业与位置）</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.5 }}>
                    {data.relatedEntities.map((item) => (
                      <li key={item.url || item.name}>{item.name}{item.address ? ` · ${item.address}` : ""}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {(data.suggestions || []).filter((item) => item.field !== "JSON-LD").map((item) => (
                <div key={item.field} style={{ borderTop: "1px solid #30363d", padding: "12px 0" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                    <strong>{item.field}</strong>
                    <span style={{ color: item.action === "保留" ? "#3fb950" : "#d29922", fontSize: 13 }}>{item.action}</span>
                  </div>
                  <div style={{ color: "#8b949e", fontSize: 14, lineHeight: 1.5, marginBottom: 8 }}>{item.reason}</div>
                  <pre style={{ background: "#0d1117", padding: 12, borderRadius: 6, fontSize: 13, whiteSpace: "pre-wrap", margin: 0 }}>{item.action === "保留" ? item.before : item.after}</pre>
                  {item.action !== "保留" && item.before ? <div style={{ color: "#8b949e", fontSize: 13, marginTop: 6 }}>原文：{item.before}</div> : null}
                </div>
              ))}

              <div style={{ borderTop: "1px solid #30363d", paddingTop: 12 }}>
                <div style={{ marginBottom: 8 }}>
                  <strong>JSON-LD</strong>
                  <div style={{ color: "#8b949e", fontSize: 14, lineHeight: 1.5, marginTop: 6 }}>{(data.suggestions || []).find((item) => item.field === "JSON-LD")?.reason}</div>
                </div>
                {data.jsonLdReport?.mode === "merge" ? (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ color: "#3fb950", fontSize: 14, marginBottom: 4 }}>保留的线上字段</div>
                    <ul style={{ margin: "0 0 8px", paddingLeft: 18, color: "#e6edf3", fontSize: 13, lineHeight: 1.5 }}>
                      {(data.jsonLdReport.kept || []).map((item) => <li key={item}>{item}</li>)}
                    </ul>
                    <div style={{ color: "#e3b341", fontSize: 14, marginBottom: 4 }}>缺失或建议补全</div>
                    <ul style={{ margin: 0, paddingLeft: 18, color: "#e6edf3", fontSize: 13, lineHeight: 1.5 }}>
                      {(data.jsonLdReport.gaps || []).map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
                ) : (
                  <ul style={{ margin: "0 0 10px", paddingLeft: 18, color: "#e6edf3", fontSize: 13, lineHeight: 1.5 }}>
                    {(data.jsonLdReport?.gaps || []).map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
                <div style={{ color: "#e3b341", fontSize: 13, lineHeight: 1.5, margin: "8px 0" }}>复制前请替换或删除所有带【】的占位符行</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <button type="button" onClick={() => setLdView("script")} style={{ ...buttonStyle, background: ldView === "script" ? "#58a6ff" : "#21262d", color: ldView === "script" ? "#0c0e11" : "#e6edf3", border: "1px solid #30363d" }}>带 script 标签</button>
                  <button type="button" onClick={() => setLdView("json")} style={{ ...buttonStyle, background: ldView === "json" ? "#58a6ff" : "#21262d", color: ldView === "json" ? "#0c0e11" : "#e6edf3", border: "1px solid #30363d" }}>纯 JSON</button>
                </div>
                <pre style={{ background: "#0d1117", padding: 12, borderRadius: 6, fontSize: 12, overflowX: "auto", whiteSpace: "pre-wrap", margin: 0 }}>{ldView === "json" ? data.jsonLdRaw : data.jsonLdScript}</pre>
                <button type="button" onClick={() => copy(ldView === "json" ? data.jsonLdRaw || "" : data.jsonLdScript || "")} style={{ ...buttonStyle, marginTop: 8, background: "#21262d", color: "#e6edf3", border: "1px solid #30363d" }}>{ldView === "json" ? "复制纯 JSON" : "复制带 script 的 JSON-LD"}</button>
              </div>
              <button type="button" onClick={() => copy(data.editPrompt || "")} style={{ ...buttonStyle, marginTop: 14, width: "100%" }}>一键复制给做网页 AI 的指令</button>
            </div>
          ) : null}
        </section>

        <section style={card}>
          <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>2. 周边 MEO 竞品</h2>
          <p style={{ margin: "0 0 12px", color: "#8b949e", fontSize: 14, lineHeight: 1.5 }}>只在接上 Google Places 后显示真实周边店。没有 Key 就不会编造竞品。</p>
          <input
            value={placesKey}
            onChange={(e) => setPlacesKey(e.target.value)}
            placeholder="Google Places API Key"
            type="password"
            autoComplete="off"
            style={{ ...inputStyle, marginBottom: 10 }}
          />
          {data?.placesConnected ? (
            <div style={{ overflowX: "auto" }}>
              <div style={{ color: "#3fb950", fontSize: 14, marginBottom: 8 }}>已连接真实数据</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ color: "#8b949e", textAlign: "left" }}>
                    <th style={{ padding: "8px 6px" }}>店名</th>
                    <th style={{ padding: "8px 6px" }}>评分</th>
                    <th style={{ padding: "8px 6px" }}>评价数</th>
                    <th style={{ padding: "8px 6px" }}>好评</th>
                    <th style={{ padding: "8px 6px" }}>差评</th>
                  </tr>
                </thead>
                <tbody>
                  {data.competitors.map((row, index) => (
                    <tr key={index} style={{ background: row.isOwn ? "rgba(88,166,255,0.15)" : "transparent" }}>
                      <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.name}</td>
                      <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.rating}</td>
                      <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.reviews}</td>
                      <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.good}</td>
                      <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.bad}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ background: "#d2992222", color: "#e3b341", padding: "10px 12px", borderRadius: 6, fontSize: 14, lineHeight: 1.5 }}>
              未连接真实数据
              {data?.placesError ? `。${data.placesError}` : "。填入 API Key 后重新体检，才会列出真实周边店。"}
            </div>
          )}
          {data?.placesDebug ? (
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#0d1117", padding: 12, borderRadius: 6, fontSize: 12, marginTop: 10 }}>
{`状态码 ${data.placesDebug.status}\n${Object.entries(data.placesDebug.headers || {}).map(([key, value]) => `${key}: ${value}`).join("\n")}\n${data.placesDebug.preview || ""}`}
            </pre>
          ) : null}
        </section>

        <section style={card}>
          <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>3. 真实点击量</h2>
          <p style={{ margin: "0 0 12px", color: "#8b949e", fontSize: 14, lineHeight: 1.5 }}>
            从 Google Search Console 导出该子页面的 CSV（日期或搜索词）。导入后看每天的点击、曝光和搜索词。
          </p>
          <label style={{ ...buttonStyle, display: "inline-block", background: "#21262d", color: "#e6edf3", border: "1px solid #30363d" }}>
            导入 Google Search Console CSV
            <input type="file" accept=".csv,text/csv" onChange={onCsv} style={{ display: "none" }} />
          </label>
          {gscError ? <div style={{ color: "#f85149", marginTop: 10, fontSize: 14 }}>{gscError}</div> : null}
          {gsc ? (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", gap: 16, marginBottom: 8, fontSize: 14 }}>
                <div>点击 <strong>{gsc.totals.clicks}</strong></div>
                <div>曝光 <strong>{gsc.totals.impressions}</strong></div>
                <div>点击率 <strong>{pct(gsc.totals.ctr)}</strong></div>
              </div>
              {!gsc.hasPage ? <div style={{ color: "#8b949e", fontSize: 13, marginBottom: 8 }}>表里没有页面列，按你导出前已经筛好的这一页计算。</div> : null}
              {gsc.ignoredOtherPages > 0 ? <div style={{ color: "#8b949e", fontSize: 13, marginBottom: 8 }}>已忽略其他页面 {gsc.ignoredOtherPages} 行。</div> : null}
              {gsc.days.length > 0 ? (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontWeight: 650, marginBottom: 8 }}>每天</div>
                  {gsc.days.map((day) => (
                    <div key={day.date} style={{ marginBottom: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, marginBottom: 4 }}>
                        <span>{day.date}</span>
                        <span style={{ color: "#8b949e" }}>{day.clicks} 点击 · {day.impressions} 曝光</span>
                      </div>
                      <div style={{ background: "#21262d", borderRadius: 4, height: 8 }}>
                        <div style={{ width: `${Math.max(4, (day.impressions / maxImp) * 100)}%`, height: "100%", background: "#58a6ff", borderRadius: 4 }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {gsc.queries.length > 0 ? (
                <div style={{ marginTop: 14, overflowX: "auto" }}>
                  <div style={{ fontWeight: 650, marginBottom: 8 }}>搜索词</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                    <thead>
                      <tr style={{ color: "#8b949e", textAlign: "left" }}>
                        <th style={{ padding: "8px 6px" }}>搜索词</th>
                        <th style={{ padding: "8px 6px" }}>点击</th>
                        <th style={{ padding: "8px 6px" }}>曝光</th>
                        <th style={{ padding: "8px 6px" }}>点击率</th>
                        <th style={{ padding: "8px 6px" }}>排名</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gsc.queries.map((row) => (
                        <tr key={row.query}>
                          <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.query}</td>
                          <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.clicks}</td>
                          <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.impressions}</td>
                          <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{pct(row.ctr)}</td>
                          <td style={{ padding: "8px 6px", borderTop: "1px solid #30363d" }}>{row.position ? row.position.toFixed(1) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
