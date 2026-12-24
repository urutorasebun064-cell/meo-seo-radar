import { NextResponse } from "next/server";
import { analyzeHtml, usable } from "../../../lib/analyze-core.mjs";
import { debugView, parseJsonText, readHttpResponse } from "../../../lib/read-response.mjs";

function hostnameOf(value) {
  try {
    return new URL(value).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function loadCompetitors(profile, category, apiKey) {
  const query = [usable(profile.name), usable(profile.address).replace(/^页面未写明地址$/, ""), category.keyword]
    .filter(Boolean)
    .join(" ");
  try {
    const placesRes = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location,places.id",
      },
      body: JSON.stringify({ textQuery: query, languageCode: "ja" }),
    });
    const found = await readHttpResponse(placesRes);
    if (!found.isJson) {
      return {
        competitors: [],
        error: "Places 返回的不是 JSON",
        debug: debugView(found),
      };
    }
    const place = found.json?.places?.[0];
    if (!placesRes.ok || !place?.location) {
      return {
        competitors: [],
        error: placesRes.ok ? "Key 可用，但没有定位到这家店，所以拉不到周边竞品。" : `Google Places 没有接受这把 Key（${placesRes.status}）`,
        debug: debugView(found),
      };
    }
    const nearbyRes = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.displayName,places.rating,places.userRatingCount,places.reviews",
      },
      body: JSON.stringify({
        includedTypes: category.nearbyTypes?.length ? category.nearbyTypes : ["store"],
        maxResultCount: 8,
        locationRestriction: {
          circle: {
            center: {
              latitude: place.location.latitude,
              longitude: place.location.longitude,
            },
            radius: 2500,
          },
        },
        languageCode: "ja",
      }),
    });
    const nearby = await readHttpResponse(nearbyRes);
    if (!nearby.isJson) {
      return { competitors: [], error: "周边检索返回的不是 JSON", debug: debugView(nearby) };
    }
    const competitors = (nearby.json?.places || []).slice(0, 8).map((item, index) => {
      const reviews = item.reviews || [];
      return {
        rank: index + 1,
        name: item.displayName?.text || "—",
        rating: item.rating || 0,
        reviews: item.userRatingCount || 0,
        good: reviews.find((review) => review.rating >= 4)?.text?.text?.slice(0, 60) || "—",
        bad: reviews.find((review) => review.rating <= 2)?.text?.text?.slice(0, 60) || "—",
        isOwn: item.displayName?.text === profile.name,
      };
    });
    if (!nearbyRes.ok || !competitors.length) {
      return {
        competitors: [],
        error: nearbyRes.ok ? "Key 可用，但这附近没有返回竞品。" : `周边检索失败（${nearbyRes.status}）`,
        debug: debugView(nearby),
      };
    }
    return { competitors, error: "", debug: null };
  } catch (e) {
    return {
      competitors: [],
      error: "连接 Google Places 失败。",
      debug: { status: 0, headers: {}, preview: String(e?.message || e).slice(0, 200) },
    };
  }
}

function resultFromHtml(html, url, places) {
  const analyzed = analyzeHtml(html, url || "");
  return {
    profile: analyzed.profile,
    suggestions: analyzed.suggestions,
    jsonld: analyzed.jsonld,
    jsonLdScript: analyzed.jsonLdScript,
    jsonLdRaw: analyzed.jsonLdRaw,
    jsonLdReport: analyzed.jsonLdReport,
    editPrompt: analyzed.editPrompt,
    relatedEntities: analyzed.relatedEntities || [],
    competitors: places?.competitors || [],
    placesConnected: Boolean(places?.competitors?.length),
    placesError: places?.error || "",
    placesDebug: places?.debug || null,
  };
}

export async function POST(req) {
  try {
    const rawBody = await req.text();
    const parsedBody = parseJsonText(rawBody);
    if (!parsedBody.isJson || !parsedBody.json || typeof parsedBody.json !== "object") {
      return NextResponse.json({
        error: "请求体不是 JSON",
        fetchDebug: {
          status: 400,
          headers: { "content-type": req.headers.get("content-type") || "" },
          preview: rawBody.slice(0, 200),
        },
      });
    }
    const body = parsedBody.json;
    const url = String(body.url || "").trim();
    const html = String(body.html || "");
    const placesKey = String(body.placesKey || process.env.GOOGLE_PLACES_API_KEY || "").trim();
    const allowedHost = hostnameOf(
      String(body.allowedHost || "").includes("://") ? body.allowedHost : `https://${body.allowedHost || "invalid.invalid"}`,
    );
    if (!html.trim() && !url.startsWith("http")) {
      return NextResponse.json({ error: "请输入子页面 URL，或粘贴网页 HTML" });
    }
    const pageHost = hostnameOf(url);
    if (url && body.allowedHost && allowedHost && pageHost && pageHost !== allowedHost && !pageHost.endsWith(`.${allowedHost}`)) {
      return NextResponse.json({ error: `只分析 ${body.allowedHost} 下的子页面` });
    }

    if (html.trim()) {
      const once = analyzeHtml(html, url);
      const live = placesKey ? await loadCompetitors(once.profile, once.category, placesKey) : null;
      return NextResponse.json({ ...resultFromHtml(html, url, live), source: "paste" });
    }

    let page;
    try {
      const pageRes = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; MEO-SEO-Radar/1.0)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });
      page = await readHttpResponse(pageRes);
    } catch (e) {
      return NextResponse.json({
        error: "抓取这个子页面失败",
        fetchDebug: { status: 0, headers: {}, preview: String(e?.message || e).slice(0, 200) },
      });
    }

    if (!page.isHtml) {
      return NextResponse.json({
        error: page.isJson ? "目标地址返回的是 JSON，不是网页" : "目标地址没有返回网页 HTML",
        fetchDebug: debugView(page),
      });
    }

    const analyzed = analyzeHtml(page.text, url);
    const live = placesKey ? await loadCompetitors(analyzed.profile, analyzed.category, placesKey) : null;
    return NextResponse.json({
      ...resultFromHtml(page.text, url, live),
      source: "url",
      fetchDebug: page.ok ? null : debugView(page),
    });
  } catch (e) {
    return NextResponse.json({
      error: "分析失败：" + (e?.message || String(e)),
      fetchDebug: { status: 0, headers: {}, preview: String(e?.message || e).slice(0, 200) },
    });
  }
}
