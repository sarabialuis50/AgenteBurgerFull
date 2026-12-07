import type { ChannelAdapter, ChannelId } from "./types";
import type { MessageStyle } from "../config";
import { whatsappAdapter } from "./whatsapp";
import { messengerAdapter, instagramAdapter } from "./meta";
import { telegramAdapter } from "./telegram";
import { webAdapter } from "./web";

export function pickAdapter(channel: ChannelId): ChannelAdapter {
  switch (channel) {
    case "whatsapp":
      return whatsappAdapter;
    case "messenger":
      return messengerAdapter;
    case "instagram":
      return instagramAdapter;
    case "telegram":
      return telegramAdapter;
    case "web":
      return webAdapter;
  }
}

function splitLongText(clean: string, maxLen: number): string[] {
  if (clean.length <= maxLen) return [clean];
  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf("\n\n", maxLen);
    if (splitIdx < maxLen * 0.4) splitIdx = remaining.lastIndexOf("\n", maxLen);
    if (splitIdx < maxLen * 0.4) splitIdx = remaining.lastIndexOf(" ", maxLen);
    if (splitIdx <= 0) splitIdx = maxLen;
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function splitSentencesForBubbles(paragraph: string): string[] {
  if (paragraph.length <= 220) return [paragraph];
  const parts = paragraph
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) return [paragraph];

  const grouped: string[] = [];
  let current = "";
  for (const part of parts) {
    if (!current) {
      current = part;
    } else if (`${current} ${part}`.length <= 220) {
      current = `${current} ${part}`;
    } else {
      grouped.push(current);
      current = part;
    }
  }
  if (current) grouped.push(current);
  return grouped;
}

export function chunkReply(text: string, maxLen = 1400, style: MessageStyle = "unico"): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (style === "unico") {
    return splitLongText(clean, maxLen);
  }

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (style === "equilibrado") {
    if (clean.length <= 450) return [clean];
    const targetMax = Math.min(maxLen, 450);
    const chunks: string[] = [];
    let current = "";
    for (const para of paragraphs) {
      if (para.length > targetMax) {
        if (current) {
          chunks.push(current);
          current = "";
        }
        chunks.push(...splitLongText(para, targetMax));
      } else if (!current) {
        current = para;
      } else if (`${current}\n\n${para}`.length <= targetMax) {
        current = `${current}\n\n${para}`;
      } else {
        chunks.push(current);
        current = para;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  // style === "burbujas"
  const rawBubbles = paragraphs.flatMap((p) => splitSentencesForBubbles(p));
  const capped: string[] = [];
  for (const bubble of rawBubbles) {
    if (capped.length < 5) {
      capped.push(bubble);
    } else {
      capped[4] = `${capped[4]}\n\n${bubble}`;
    }
  }
  return capped.flatMap((b) => splitLongText(b, maxLen));
}
