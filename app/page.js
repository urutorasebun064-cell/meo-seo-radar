"use client";
import { useState } from "react";

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [data, setData] = useState(null);

  const analyze = async () => {
    if (!url) return alert("请输入店铺网址");
    setLoading(true);
    setData(null);
    setProgress(8);
    setStatus("正在抓取网页...");

    const steps = [
      { p: 22, t: "正在识别店名与地址..." },
      { p: 48, t: "正在检索周边竞品..." },
      { p: 72, t: "正在生成 SEO 诊断..." },
      { p: 92, t: "整理优化方案..." },
    ];
    let i = 0;
    const timer = setInterval(() => {
      if (i < steps.length) {
        setProgress(steps[i].p);
        setStatus(steps[i].t);
        i++;
      }
    }, 650);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json();
      clearInterval(timer);
      if (json.error) throw new Error(json.error);
      setProgress(100);
      setStatus("完成");
      setData(json);
    } catch (e) {
      clearInterval(timer);
      alert(e.message || "分析失败，请重试");
    }
    setLoading(false);
  };

  const copy = (text) => {
    navigator.clipboard.writeText(text).then(() => alert("已复制"));
  };

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", background: "#0c0e11", color: "#e6edf3", minHeight: "100vh", padding: "1.5rem 1rem" }}>
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <h1 style={{ textAlign: "center", margin: "0 0 0.4rem", background: "linear-gradient(90deg,#58a6ff,#3fb950)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", fontSize: "2rem" }}>
          Local MEO + SEO Radar
        </h1>
        <p style={{ textAlign: "center", color: "#8b949e", marginBottom: "1.8rem", fontSize: 15 }}>
          贴入店铺网址，一键完成竞品对比与 SEO 诊断
        </p>

        <div style={{ display: "flex", gap: 8, marginBottom: "1.4rem" }}>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && analyze()}
            placeholder="贴入店铺官网或落地页 URL"
            style={{ flex: 1, padding: "0.85rem 1rem", borderRadius: 8, border: "1px solid #30363d", background: "#161b22", color: "#e6edf3", fontSize: 16 }}
          />
          <button onClick={analyze} disabled={loading} style={{ padding: "0.85rem 1.3rem", background: "#58a6ff", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: loading ? "not-allowed" : "pointer" }}>
            {loading ? "分析中..." : "开始分析"}
          </button>
        </div>

        {loading && (
          <div style={{ marginBottom: "1.4rem" }}>
            <div style={{ height: 7, background: "#21262d", borderRadius: 4, overflow: "hidden" }}>
              <div style={{ height: "100%", width: progress + "%", background: "linear-gradient(90deg,#58a6ff,#3fb950)", transition: "width .35s" }} />
            </div>
            <div style={{ textAlign: "center", color: "#8b949e", marginTop: 8, fontSize: 14 }}>{status}</div>
          </div>
        )}

        {data && (
          <div>
            {data.usedRealApi && <div style={{ background: "#3fb95022", color: "#3fb950", padding: "8px 12px", borderRadius: 6, marginBottom: 10, fontSize: 14 }}>✅ 已使用真实 Google Places API</div>}
            {data.usedXai && <div style={{ background: "#58a6ff22", color: "#58a6ff", padding: "8px 12px", borderRadius: 6, marginBottom: 10, fontSize: 14 }}>✅ 已使用 xAI 生成内容</div>}

            <div style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: 10, padding: "1.1rem", marginBottom: "1rem" }}>
              <h2 style={{ color: "#58a6ff", margin: "0 0 12px", fontSize: 18 }}>🏪 店铺概览</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>店名</div><div style={{ fontSize: 17, fontWeight: 600 }}>{data.profile?.name}</div></div>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>地址</div><div style={{ fontSize: 15 }}>{data.profile?.address}</div></div>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>品类</div><div>{data.profile?.category}</div></div>
                <div><div style={{ color: "#8b949e", fontSize: 13 }}>关键词</div><div>{(data.profile?.keywords || []).join("、")}</div></div>
              </div>
            </div>

            <div style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: 10, padding: "1.1rem", marginBottom: "1rem", overflowX: "auto" }}>
              <h2 style={{ color: "#58a6ff", margin: "0 0 12px", fontSize: 18 }}>⚔️ 周边竞品对比</h2>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ color: "#8b949e" }}>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>排名</th>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>店名</th>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>评分</th>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>评价数</th>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>优势</th>
                    <th style={{ textAlign: "left", padding: "8px 6px" }}>差评痛点</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.competitors || []).map((c, i) => (
                    <tr key={i} style={{ background: c.isOwn ? "rgba(88,166,255,0.15)" : "transparent" }}>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.rank}</td>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.name}</td>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.rating}</td>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.reviews}</td>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.good}</td>
                      <td style={{ padding: "8px 6px", borderBottom: "1px solid #30363d" }}>{c.bad}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: 10, padding: "1.1rem", marginBottom: "1rem" }}>
              <h2 style={{ color: "#58a6ff", margin: "0 0 12px", fontSize: 18 }}>🔍 SEO 体检</h2>
              {(data.seoIssues || []).map((iss, i) => (
                <div key={i} style={{ margin: "7px 0" }}>
                  <span style={{
                    background: iss.level === "red" ? "#f8514922" : iss.level === "yellow" ? "#d2992222" : "#3fb95022",
                    color: iss.level === "red" ? "#f85149" : iss.level === "yellow" ? "#d29922" : "#3fb950",
                    padding: "2px 7px", borderRadius: 4, fontSize: 12, marginRight: 8,
                  }}>
                    {iss.level === "red" ? "红" : iss.level === "yellow" ? "黄" : "绿"}
                  </span>
                  {iss.item} — {iss.msg}
                  {iss.item === "LocalBusiness Schema" && (
                    <div style={{ marginTop: 8 }}>
                      <pre style={{ background: "#0d1117", padding: 12, borderRadius: 6, fontSize: 12, overflowX: "auto", margin: 0 }}>{JSON.stringify(data.jsonld, null, 2)}</pre>
                      <button onClick={() => copy(JSON.stringify(data.jsonld, null, 2))} style={{ marginTop: 6, padding: "4px 10px", background: "#21262d", color: "#e6edf3", border: "1px solid #30363d", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>一键复制 JSON-LD</button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: 10, padding: "1.1rem" }}>
              <h2 style={{ color: "#58a6ff", margin: "0 0 12px", fontSize: 18 }}>💡 定制优化方案</h2>
              <pre style={{ background: "#0d1117", padding: 12, borderRadius: 6, fontSize: 13, whiteSpace: "pre-wrap", margin: 0 }}>
{`改前 Title: ${data.rewrites?.beforeTitle || ""}
改后 Title: ${data.rewrites?.afterTitle || ""}

改前 Meta: ${data.rewrites?.beforeMeta || ""}
改后 Meta: ${data.rewrites?.afterMeta || ""}`}
              </pre>
              <div style={{ marginTop: 14 }}>
                <strong>日文落地页草稿</strong>
                {(data.drafts || []).map((d, i) => (
                  <div key={i} style={{ margin: "10px 0", padding: 10, background: "#0d1117", borderRadius: 6 }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{d.title}</div>
                    <div style={{ color: "#8b949e", fontSize: 13, whiteSpace: "pre-wrap" }}>{d.content}</div>
                    <button onClick={() => copy(d.content)} style={{ marginTop: 6, padding: "4px 10px", background: "#21262d", color: "#e6edf3", border: "1px solid #30363d", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>复制</button>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <strong>GBP 投稿文案</strong>
                <div style={{ marginTop: 6, padding: 10, background: "#0d1117", borderRadius: 6, whiteSpace: "pre-wrap", fontSize: 13 }}>{data.gbp}</div>
                <button onClick={() => copy(data.gbp)} style={{ marginTop: 6, padding: "4px 10px", background: "#21262d", color: "#e6edf3", border: "1px solid #30363d", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>复制 GBP</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
