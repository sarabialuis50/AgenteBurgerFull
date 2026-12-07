import type { Env } from "../env";

export type ChannelId = "whatsapp" | "messenger" | "instagram" | "telegram" | "web";

export interface IncomingMessage {
  channel: ChannelId;
  channelUserId: string;
  displayName?: string;
  text?: string;
  audioUrl?: string;
  imageUrl?: string;
  providerMessageId?: string;
  receivedAt: number;
}

export interface ReplyMedia {
  type: "image";
  url: string;
  caption?: string;
}

export interface OutgoingReply {
  channel: ChannelId;
  channelUserId: string;
  chunks: string[];
  media?: ReplyMedia[];
}

export interface SendResult {
  ok: boolean;
  windowExpired?: boolean;
  error?: string;
}

export interface ChannelAdapter {
  readonly channel: ChannelId;
  sendReply(reply: OutgoingReply, env: Env): Promise<SendResult>;
}
