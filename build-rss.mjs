import fs from "node:fs/promises";

const API_URL =
  "https://api.vibemap.com/v0.3/search/events?boundary=downtown-san-jose&list=events-downtown-san-jose&page=1&page_size=50&is_approved=true";

const FALLBACK_LINK = "https://sjdowntown.com/dtsj-events/";
const MAX_ITEMS = 20;
const DOUBLE_QUOTE = String.fromCharCode(34);
const XML_QUOTE_ENTITY = String.fromCharCode(38) + "quot;";

function escapeCdata(value = "") {
  return String(value).replaceAll("]]>", "]]]]><![CDATA[>");
}

function escapeXmlText(value = "") {
  return String(value)
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">")
    .replaceAll(DOUBLE_QUOTE, XML_QUOTE_ENTITY)
    .replaceAll("'", "'");
}

function parseEventDate(rawDate) {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isPastEvent(event, nowMs) {
  const endCandidate =
    event.end_date || event.endDate || event.start_date || event.startDate || event.date;
  const endDate = parseEventDate(endCandidate);
  if (!endDate) return false;
  return endDate.getTime() < nowMs;
}

function formatPubDate(rawDate) {
  const parsed = parseEventDate(rawDate);
  return parsed ? parsed.toUTCString() : new Date().toUTCString();
}

function formatEventDate(rawDate) {
  const parsed = parseEventDate(rawDate);
  if (!parsed) return "";
  return parsed.toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

async function main() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  let data;
  try {
    const response = await fetch(API_URL, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://sjdowntown.com/",
        Origin: "https://sjdowntown.com",
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    data = await response.json();
  } finally {
    clearTimeout(timeoutId);
  }

  const features = Array.isArray(data?.results?.features)
    ? data.results.features
    : [];

  const nowMs = Date.now();
  let itemsXml = "";
  let eventCount = 0;

  for (const feature of features) {
    if (eventCount >= MAX_ITEMS) break;

    const event = feature?.properties || feature || {};
    if (isPastEvent(event, nowMs)) continue;

    const title = event.title || event.name || "Untitled Event";
    const link =
      event.website ||
      event.url ||
      (event.slug
        ? `https://sjdowntown.com/event/${event.slug}`
        : FALLBACK_LINK);
    const guid = feature?.id || event.id || link;

    const rawDate = event.start_date || event.date || event.startDate;
    const pubDate = formatPubDate(rawDate);
    const formattedDate = formatEventDate(rawDate);
    const dateInfo = formattedDate ? `<strong>Date:</strong> ${formattedDate} <br> ` : "";

    const descriptionText = event.description || event.summary || "";
    const venueName =
      event.venue_name || (event.venue && event.venue.name) || "";
    const address =
      event.address || (event.venue && event.venue.address) || "";

    const locationInfo =
      venueName || address
        ? `<strong>Location:</strong> ${venueName} ${address ? `(${address})` : ""} <br> `
        : "";

    const fullDescription = `${dateInfo}${locationInfo} <br> ${descriptionText}`;

    itemsXml += `
      <item>
        <title><![CDATA[${escapeCdata(title)}]]></title>
        <link>${escapeXmlText(link)}</link>
        <guid isPermaLink="false"><![CDATA[${escapeCdata(guid)}]]></guid>
        <pubDate>${escapeXmlText(pubDate)}</pubDate>
        <description><![CDATA[${escapeCdata(fullDescription)}]]></description>
      </item>`;

    eventCount++;
  }

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>San Jose Downtown Events (Vibemap API)</title>
    <link>${escapeXmlText(FALLBACK_LINK)}</link>
    <description>Consolidated events feed from Vibemap search endpoint</description>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${itemsXml}
  </channel>
</rss>
`;

  await fs.writeFile("rss.xml", rssXml, "utf8");
  console.log(`Generated rss.xml with ${eventCount} upcoming events.`);
}

main().catch((err) => {
  console.error("Failed to build RSS feed:", err.message);
  process.exit(1);
});
