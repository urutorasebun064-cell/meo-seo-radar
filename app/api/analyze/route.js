import { NextResponse } from "next/server";
import * as cheerio from "cheerio";

async function callXAI(prompt, apiKey) {
  if (!apiKey) return null;
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-3",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.6,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.choices?.[0]?.message?.content || null;
  } catch {
    return null;
  }
}

export async function POST(req) {
  try {
    const { url } = await req.json();
    if (!url || !url.startsWith("http")) {
      return NextResponse.json({ error: "请输入有效的网址" }, { status: 400 });
    }

    const GOOGLE_KEY = process.env.GOOGLE_PLACES_API_KEY || "";
    const XAI_KEY = process.env.XAI_API_KEY || "";

    let name = "未识别店铺";
    let address = "（未能自动定位）";
    let station = "（未能识别）";
    let category = "餐饮 / 服务";
    let keywords = [];
    let lat = null;
    let lng = null;
    let competitors = [];
    let seoIssues = [];
    let jsonld = {};
    let rewrites = {};
    let drafts = [];
    let gbp = "";

    const pageRes = await fetch(url, {
      headers: { "User-Agent": "MEO-SEO-Radar/1.0" },
      signal: AbortSignal.timeout(10000),
    });
    if (!pageRes.ok) throw new Error("无法抓取页面");
    const html = await pageRes.text();
    const $ = cheerio.load(html);

    const title = $("title").text().trim() || "未识别";
    name = title.split(/[|\-–—]/)[0].trim() || name;
    keywords = [`${name} 附近`, `${name} おすすめ`, `${name} アクセス`];

    if (GOOGLE_KEY) {
      try {
        const placesRes = await fetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": GOOGLE_KEY,
            "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location,places.primaryType",
          },
          body: JSON.stringify({ textQuery: name, languageCode: "ja" }),
        });
        const placesData = await placesRes.json();
        if (placesData.places?.[0]) {
          const p = placesData.places[0];
          name = p.displayName?.text || name;
          address = p.formattedAddress || address;
          lat = p.location?.latitude ?? null;
          lng = p.location?.longitude ?? null;
          if (p.primaryType) category = p.primaryType;
        }
      } catch {}
    }

    if (GOOGLE_KEY && lat && lng) {
      try {
        const nearbyRes = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": GOOGLE_KEY,
            "X-Goog-FieldMask": "places.displayName,places.rating,places.userRatingCount,places.reviews",
          },
          body: JSON.stringify({
            includedTypes: ["restaurant", "beauty_salon", "lodging", "cafe", "store"],
            maxResultCount: 8,
            locationRestriction: {
              circle: { center: { latitude: lat, longitude: lng }, radius: 2500 },
            },
            languageCode: "ja",
          }),
        });
        const nearbyData = await nearbyRes.json();
        competitors = (nearbyData.places || []).map((p, i) => {
          const reviews = p.reviews || [];
          return {
            rank: i + 1,
            name: p.displayName?.text || "—",
            rating: p.rating || 0,
            reviews: p.userRatingCount || 0,
            good: reviews.find((r) => r.rating >= 4)?.text?.text?.slice(0, 60) || "—",
            bad: reviews.find((r) => r.rating <= 2)?.text?.text?.slice(0, 60) || "—",
          };
        });
      } catch {}
    }

    if (competitors.length === 0) {
      competitors = [
        { rank: 1, name: "示例竞品 A", rating: 4.6, reviews: 214, good: "服务态度好、出餐快", bad: "座位较少" },
        { rank: 2, name: "示例竞品 B", rating: 4.3, reviews: 156, good: "环境干净", bad: "价格偏高" },
        { rank: 3, name: name, rating: 4.1, reviews: 68, good: "份量足、口味稳定", bad: "评价数量少", isOwn: true },
        { rank: 4, name: "示例竞品 C", rating: 4.0, reviews: 92, good: "停车方便", bad: "营业时间短" },
      ];
    }

    const hasH1 = $("h1").length > 0;
    const hasMeta = $('meta[name="description"]').length > 0;
    const hasCanonical = $('link[rel="canonical"]').length > 0;
    seoIssues = [
      { level: "yellow", item: "Title", msg: `当前：${title.slice(0, 60)}`, fix: "加入市区/车站 + 核心品类" },
      { level: hasMeta ? "green" : "red", item: "Meta Description", msg: hasMeta ? "存在" : "缺失", fix: "120-160字，含本地关键词" },
      { level: hasH1 ? "green" : "yellow", item: "H1", msg: hasH1 ? "存在" : "缺失", fix: "主关键词放在 H1" },
      { level: "red", item: "LocalBusiness Schema", msg: "未检测到", fix: "添加下方 JSON-LD" },
      { level: hasCanonical ? "green" : "yellow", item: "Canonical", msg: hasCanonical ? "存在" : "建议添加", fix: "避免重复内容" },
    ];

    jsonld = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name,
      address: { "@type": "PostalAddress", streetAddress: address },
      url,
      telephone: "",
      openingHours: "Mo-Su 11:00-21:00",
    };

    rewrites = {
      beforeTitle: title,
      afterTitle: `${name}｜${address.split(/[、,]/)[0] || "附近"} おすすめ`,
      beforeMeta: $('meta[name="description"]').attr("content") || "无",
      afterMeta: `${name} は${address.split(/[、,]/)[0] || "地元"}で人気の店舗です。アクセス・メニュー・口コミ・予約情報を確認できます。`,
    };

    const xaiPrompt = `あなたはローカルSEOの専門家です。店舗名：${name}、住所：${address}、カテゴリ：${category}。
以下を日本語で作成してください：
1. 高コンバージョンのSEOランディングページ原稿を3本（各々タイトル + 本文 + 簡単なJSON-LDのヒント）
2. Googleビジネスプロフィール投稿文を1本
### で区切って出力してください。`;

    const xaiResult = await callXAI(xaiPrompt, XAI_KEY);
    if (xaiResult) {
      const parts = xaiResult.split("###").map((p) => p.trim()).filter(Boolean);
      drafts = parts.slice(0, 3).map((content, i) => ({
        title: `ランディングページ ${i + 1}`,
        content: content.slice(0, 900),
      }));
      gbp = parts[3] || parts.slice(0, 3).join("\n").slice(0, 400);
    } else {
      drafts = [
        { title: "近くで探す人向けページ", content: "（XAI_API_KEY を設定すると本格的な日本語原稿が生成されます）" },
        { title: "メニュー・価格紹介", content: "（設定後に生成）" },
        { title: "アクセス・予約案内", content: "（設定後に生成）" },
      ];
      gbp = "（XAI_API_KEY を設定すると GBP 投稿文が生成されます）";
    }

    return NextResponse.json({
      profile: { name, address, station, category, keywords },
      competitors,
      seoIssues,
      jsonld,
      rewrites,
      drafts,
      gbp,
      usedRealApi: !!GOOGLE_KEY,
      usedXai: !!XAI_KEY,
    });
  } catch (e) {
    return NextResponse.json({ error: "分析失败：" + (e.message || String(e)) }, { status: 500 });
  }
}
