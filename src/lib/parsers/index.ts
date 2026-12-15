import * as cheerio from "cheerio";
import type {
  BookmarkItem,
  LogSourceFormat,
  MessageType,
  ParsedMessage,
  SpeakerSummary,
} from "../types";
import { htmlToPlainText, sanitizeLogHtml } from "./sanitize";

export interface ParseResult {
  format: LogSourceFormat;
  detectedTitle: string | null;
  messages: ParsedMessage[];
  channels: string[];
  speakers: SpeakerSummary[];
  bookmarks: BookmarkItem[];
}

export function detectLogFormat(html: string): LogSourceFormat {
  const headSample = html.slice(0, 60_000);
  if (
    /id=["']chat-log["']/i.test(headSample) ||
    /class=["'][^"']*chat-message\b/i.test(headSample)
  ) {
    return "foundry";
  }
  if (
    /class=["'][^"']*\bmessage\b[^"']*["'][^>]*\bdata-messageid=/i.test(headSample) ||
    /data-messageid=["']-/i.test(headSample)
  ) {
    return "roll20";
  }
  if (
    /<article\s+class=["']message(?:\s+system)?["'][^>]*data-channel=/i.test(html.slice(0, 350_000)) ||
    /\.message-list\s*\{/.test(headSample)
  ) {
    return "ccfolia_post";
  }
  if (
    /<title>\s*ccfolia\s*-\s*logs\s*<\/title>/i.test(headSample) ||
    /<p\s+style=["']color:#[0-9a-f]{3,8};?["']>\s*<span>\s*\[[^\]]+\]\s*<\/span>/i.test(headSample)
  ) {
    return "ccfolia_raw";
  }
  return "generic";
}

function normalizeSpeakerName(raw: string): string {
  return raw
    .replace(/[\r\n\t\u00a0]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeColor(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed) || /^rgb\(/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function looksLikeDiceRoll(text: string): boolean {
  return (
    /\(\d+d\d+/i.test(text) ||
    /CCB<=|CC<=|CBR\(|1D100|1D20|2D6/i.test(text) ||
    /[＞→].*(성공|실패|대성공|대실패|크리티컬|펌블|成功|失敗)/i.test(text)
  );
}

function parseRoll20(html: string): Omit<ParseResult, "channels" | "speakers" | "bookmarks"> {
  const $ = cheerio.load(html, { xml: false });
  const title = $("title").first().text().trim() || null;
  const messages: ParsedMessage[] = [];

  let lastSpeaker = "";
  let lastAvatar: string | null = null;
  let seq = 0;

  $("div.message").each((_, el) => {
    const $el = $(el);
    const className = ($el.attr("class") || "").toLowerCase();

    if (className.includes("hidden-message")) {
      return;
    }

    const sourceMsgId = $el.attr("data-messageid") || null;

    let msgType: MessageType = "general";
    if (className.includes("desc")) {
      msgType = "desc";
    } else if (className.includes("emote")) {
      msgType = "emote";
    } else if (className.includes("whisper") || className.includes("private")) {
      msgType = "whisper";
    } else if (className.includes("rollresult")) {
      msgType = "roll";
    }

    // Mutate element directly (no expensive DOM clone on 40k+ message files)
    $el.find(".spacer").remove();

    const $tstamp = $el.find(".tstamp").first();
    const timestamp = $tstamp.text().trim() || null;
    $tstamp.remove();

    const $avatarImg = $el.find(".avatar img").first();
    const avatarSrc = $avatarImg.attr("src")?.trim() || null;
    $el.find(".avatar").remove();

    const $by = $el.find("span.by").first();
    let speaker = "";
    let avatarUrl: string | null = null;

    if (msgType === "desc") {
      speaker = "";
      avatarUrl = null;
      lastSpeaker = "";
      lastAvatar = null;
    } else if ($by.length > 0) {
      speaker = normalizeSpeakerName($by.text().trim().replace(/:\s*$/, ""));
      avatarUrl = avatarSrc;
      lastSpeaker = speaker;
      lastAvatar = avatarUrl;
      $by.remove();
    } else if (msgType === "emote") {
      speaker = "";
      avatarUrl = avatarSrc || lastAvatar;
    } else {
      speaker = lastSpeaker;
      avatarUrl = avatarSrc || lastAvatar;
    }

    // Only walk nested [style] when child elements actually exist
    if ($el.children().length > 0) {
      $el.find("[style]").each((__, node) => {
        const $node = $(node);
        const style = $node.attr("style") || "";
        if (style.includes("Proxima Nova") || style.includes("rgb(241, 241, 241)")) {
          $node.removeAttr("style");
        }
      });
    }

    const rawInner = $el.html() || "";
    const contentHtml = sanitizeLogHtml(rawInner);
    const contentText = htmlToPlainText(contentHtml);

    if (!contentText && !contentHtml.includes("<img")) {
      return;
    }

    messages.push({
      seq: seq++,
      sourceMsgId,
      msgType,
      channel: msgType === "whisper" ? "whisper" : "main",
      speaker,
      userName: null,
      speakerColor: null,
      avatarUrl,
      timestamp,
      contentHtml,
      contentText,
    });
  });

  return {
    format: "roll20",
    detectedTitle: title,
    messages,
  };
}

function parseFoundry(html: string): Omit<ParseResult, "channels" | "speakers" | "bookmarks"> {
  const $ = cheerio.load(html, { xml: false });
  const title = $("title").first().text().trim() || null;
  const messages: ParsedMessage[] = [];
  let seq = 0;

  $("li.chat-message").each((_, el) => {
    const $el = $(el);
    const className = ($el.attr("class") || "").toLowerCase();
    const sourceMsgId = $el.attr("data-message-id") || null;

    const $header = $el.find("header.message-header").first();
    let avatarUrl =
      $el.find("img.message-portrait").first().attr("src")?.trim() || null;

    const $sender = $header.find(".message-sender").first().clone();
    const userName = $sender.find(".message-user").first().text().trim() || null;
    $sender.find(".message-user").remove();
    const speaker = normalizeSpeakerName($sender.text());

    const timestamp =
      $header.find(".message-absolute-timestamp").first().text().trim() ||
      $header.find(".message-timestamp").first().text().trim() ||
      null;

    const $content = $el.find(".message-content").first();
    const isTurn = /\bturn\b/.test(className);
    const isFeatureCall =
      className.includes("grail-feature-call-message") ||
      $content.find(".grail-feature-call").length > 0;

    if (isFeatureCall) {
      const gfcPortrait = $content.find("img.gfc-portrait").first().attr("src")?.trim();
      if (gfcPortrait) avatarUrl = gfcPortrait;
      $content.find("img.gfc-portrait").remove();
    }

    const flavorText = normalizeSpeakerName(
      $header.find(".flavor-text").first().text()
    );

    const rawContent = $content.html() || "";
    let contentHtml = sanitizeLogHtml(rawContent);
    let contentText = htmlToPlainText(contentHtml);
    let finalSpeaker = speaker;

    // FVTT turn notices (e.g. "『낙원의 명명자』의 턴") store their label in .message-sender with empty .message-content
    if (isTurn && !contentText) {
      const turnLabel = speaker || flavorText;
      if (!turnLabel) return;
      const escaped = turnLabel
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      contentHtml = `<div class="fvtt-turn-banner">${escaped}</div>`;
      contentText = turnLabel;
      finalSpeaker = "";
    } else if (!contentText && !contentHtml.includes("<img")) {
      if (flavorText) {
        const escaped = flavorText
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        contentHtml = escaped;
        contentText = flavorText;
      } else {
        return;
      }
    }

    let msgType: MessageType = "general";
    if (className.includes("description")) {
      msgType = "desc";
    } else if (className.includes("whisper")) {
      msgType = "whisper";
    } else if (isFeatureCall || /\bemote\b|\bem\b/.test(className)) {
      msgType = "emote";
    } else if (
      className.includes("grail-round-notice-message") ||
      isTurn
    ) {
      msgType = "system";
    } else if (
      $content.find(".dice-roll, .dice-result, .dice-total").length > 0
    ) {
      msgType = "roll";
    }

    const channel = msgType === "whisper" ? "whisper" : "main";

    messages.push({
      seq: seq++,
      sourceMsgId,
      msgType,
      channel,
      speaker: finalSpeaker,
      userName,
      speakerColor: null,
      avatarUrl,
      timestamp,
      contentHtml,
      contentText,
    });
  });

  return {
    format: "foundry",
    detectedTitle: title,
    messages,
  };
}

function parseCcfoliaPost(html: string): Omit<ParseResult, "channels" | "speakers" | "bookmarks"> {
  const $ = cheerio.load(html, { xml: false });
  const title =
    $(".log-title").first().text().trim() || $("title").first().text().trim() || null;

  // Extract .avatar-image-N { background-image: url("..."); } from <style>
  const avatarClassMap = new Map<string, string>();
  $("style").each((_, styleEl) => {
    const css = $(styleEl).text();
    const re = /\.(avatar-image-[\w-]+)\s*\{[^}]*background-image\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      avatarClassMap.set(m[1], m[2].trim());
    }
  });

  const messages: ParsedMessage[] = [];
  let seq = 0;

  $("article.message").each((_, el) => {
    const $el = $(el);
    const className = ($el.attr("class") || "").toLowerCase();
    const channel = ($el.attr("data-channel") || "main").trim() || "main";

    let avatarUrl: string | null = null;
    const $avatar = $el.find(".avatar").first();
    if ($avatar.length > 0) {
      const classes = ($avatar.attr("class") || "").split(/\s+/);
      for (const cls of classes) {
        if (avatarClassMap.has(cls)) {
          avatarUrl = avatarClassMap.get(cls)!;
          break;
        }
      }
      if (!avatarUrl) {
        const imgSrc = $avatar.find("img").first().attr("src")?.trim();
        if (imgSrc) avatarUrl = imgSrc;
      }
    }

    const $speaker = $el.find(".speaker").first();
    const speaker = normalizeSpeakerName($speaker.text());
    const speakerStyle = $speaker.attr("style") || "";
    const colorMatch = /(?:--speaker-color|color)\s*:\s*([^;]+)/i.exec(speakerStyle);
    const speakerColor = normalizeColor(colorMatch?.[1]);

    const timestamp = $el.find(".timestamp, .time, time").first().text().trim() || null;

    const $text = $el.find(".message-text").first();
    const $rollResult = $el.find(".roll-result").first();
    const textHtml =
      $text.length > 0 ? $text.html() || "" : $el.find(".message-content").html() || $el.html() || "";
    const rollHtml = $rollResult.length > 0 ? $rollResult.html() || "" : "";
    const combinedRaw = rollHtml
      ? `${textHtml}<div class="ccfolia-roll-result">${rollHtml}</div>`
      : textHtml;
    const contentHtml = sanitizeLogHtml(combinedRaw);
    const contentText = htmlToPlainText(contentHtml);

    if (!contentText && !contentHtml.includes("<img")) {
      return;
    }

    let msgType: MessageType = "general";
    if (className.includes("system")) {
      msgType = "system";
    } else if ($rollResult.length > 0 || looksLikeDiceRoll(contentText)) {
      msgType = "roll";
    }

    messages.push({
      seq: seq++,
      sourceMsgId: null,
      msgType,
      channel,
      speaker: msgType === "system" && !speaker ? "system" : speaker,
      userName: null,
      speakerColor,
      avatarUrl,
      timestamp,
      contentHtml,
      contentText,
    });
  });

  return {
    format: "ccfolia_post",
    detectedTitle: title,
    messages,
  };
}

function parseCcfoliaRaw(html: string): Omit<ParseResult, "channels" | "speakers" | "bookmarks"> {
  const $ = cheerio.load(html, { xml: false });
  const rawTitle = $("title").first().text().trim();
  const title = rawTitle && rawTitle.toLowerCase() !== "ccfolia - logs" ? rawTitle : null;

  const messages: ParsedMessage[] = [];
  let seq = 0;

  $("body p").each((_, el) => {
    const $p = $(el);
    const spans = $p.children("span");
    if (spans.length < 3) return;

    const style = $p.attr("style") || "";
    const colorMatch = /color\s*:\s*([^;]+)/i.exec(style);
    const speakerColor = normalizeColor(colorMatch?.[1]);

    const channelRaw = $(spans[0]).text().trim();
    const channelMatch = /\[([^\]]+)\]/.exec(channelRaw);
    const channel = (channelMatch?.[1] || channelRaw || "main").trim();

    const speaker = normalizeSpeakerName($(spans[1]).text());
    const rawHtml = $(spans[2]).html() || "";
    const contentHtml = sanitizeLogHtml(rawHtml);
    const contentText = htmlToPlainText(contentHtml);

    if (!contentText && !contentHtml.includes("<img")) {
      return;
    }

    let msgType: MessageType = "general";
    if (speaker.toLowerCase() === "system" || !speaker) {
      msgType = "system";
    } else if (looksLikeDiceRoll(contentText)) {
      msgType = "roll";
    }

    messages.push({
      seq: seq++,
      sourceMsgId: null,
      msgType,
      channel,
      speaker,
      userName: null,
      speakerColor,
      avatarUrl: null,
      timestamp: null,
      contentHtml,
      contentText,
    });
  });

  return {
    format: "ccfolia_raw",
    detectedTitle: title,
    messages,
  };
}

function parseGeneric(html: string): Omit<ParseResult, "channels" | "speakers" | "bookmarks"> {
  const $ = cheerio.load(html, { xml: false });
  const title = $("title").first().text().trim() || null;
  const messages: ParsedMessage[] = [];
  let seq = 0;

  const blocks = $("article, li, p");
  blocks.each((_, el) => {
    const $el = $(el);
    const rawHtml = $el.html() || "";
    const contentHtml = sanitizeLogHtml(rawHtml);
    const contentText = htmlToPlainText(contentHtml);
    if (!contentText) return;

    messages.push({
      seq: seq++,
      sourceMsgId: null,
      msgType: "general",
      channel: "main",
      speaker: "",
      userName: null,
      speakerColor: null,
      avatarUrl: null,
      timestamp: null,
      contentHtml,
      contentText,
    });
  });

  return {
    format: "generic",
    detectedTitle: title,
    messages,
  };
}

export function extractMetadataFromMessages(messages: ParsedMessage[]): {
  channels: string[];
  speakers: SpeakerSummary[];
  bookmarks: BookmarkItem[];
} {
  const channelSet = new Set<string>();
  const speakerMap = new Map<string, SpeakerSummary>();
  const bookmarks: BookmarkItem[] = [];

  for (const msg of messages) {
    channelSet.add(msg.channel || "main");

    if (msg.speaker) {
      const existing = speakerMap.get(msg.speaker);
      if (existing) {
        existing.count++;
        if (!existing.avatarUrl && msg.avatarUrl) existing.avatarUrl = msg.avatarUrl;
        if (!existing.color && msg.speakerColor) existing.color = msg.speakerColor;
      } else {
        speakerMap.set(msg.speaker, {
          name: msg.speaker,
          color: msg.speakerColor,
          avatarUrl: msg.avatarUrl,
          count: 1,
        });
      }
    }

    // Detect chapter / session / scene / day bookmarks (in desc / system short lines)
    const text = msg.contentText.trim();
    if (text.length > 0 && text.length <= 80 && (msg.msgType === "desc" || msg.msgType === "system")) {
      if (
        /^(Intro|Prologue|Interlude|Epilogue|Title|Act\s*\d+|Chapter\s*\d+|Part\s*\d+|Session\s*#?\d+|Episode\s*#?\d+|Day\s*\d+|인트로|프롤로그|인터루드|막간|에필로그|엔딩)/i.test(
          text
        ) &&
        !/,\s*Out\.?$/i.test(text)
      ) {
        bookmarks.push({ seq: msg.seq, label: text, kind: "chapter" });
      } else if (/^Scene\s*#?\d+/i.test(text) && !/,\s*Out\.?$/i.test(text)) {
        bookmarks.push({ seq: msg.seq, label: text, kind: "scene" });
      } else if (/\d+\s*일차.*(개시|시작|낮|밤)?/.test(text) && !/종료/.test(text)) {
        bookmarks.push({ seq: msg.seq, label: text, kind: "day" });
      } else if (/^(제\s*)?\d+\s*(장|화|막|부|세션)\b/.test(text)) {
        bookmarks.push({ seq: msg.seq, label: text, kind: "chapter" });
      }
    }
  }

  const speakers = Array.from(speakerMap.values()).sort((a, b) => b.count - a.count);

  return {
    channels: Array.from(channelSet),
    speakers,
    bookmarks: bookmarks.slice(0, 300),
  };
}

export function parseTrpgHtmlLog(
  html: string,
  forcedFormat?: LogSourceFormat
): ParseResult {
  const format = forcedFormat || detectLogFormat(html);

  let core: Omit<ParseResult, "channels" | "speakers" | "bookmarks">;
  switch (format) {
    case "roll20":
      core = parseRoll20(html);
      break;
    case "foundry":
      core = parseFoundry(html);
      break;
    case "ccfolia_post":
      core = parseCcfoliaPost(html);
      break;
    case "ccfolia_raw":
      core = parseCcfoliaRaw(html);
      break;
    default:
      core = parseGeneric(html);
      break;
  }

  const meta = extractMetadataFromMessages(core.messages);

  return {
    ...core,
    ...meta,
  };
}
