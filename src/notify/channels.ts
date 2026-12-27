import { z } from "zod";
import type { NotificationChannel } from "../db/schema.js";

const discordWebhookUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(
    (u) => u.startsWith("https://") || u.startsWith("http://"),
    "DISCORD_WEBHOOK_URL must use http(s)",
  );

export interface TelegramChannelConfig {
  channel: "telegram";
  botToken: string;
  chatId: string;
}

export interface DiscordChannelConfig {
  channel: "discord";
  webhookUrl: string;
}

export type ConfiguredChannel = TelegramChannelConfig | DiscordChannelConfig;

export function resolveChannelsFromEnv(
  env: Record<string, string | undefined> = process.env,
): ConfiguredChannel[] {
  const channels: ConfiguredChannel[] = [];

  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (botToken && chatId) {
    channels.push({
      channel: "telegram",
      botToken,
      chatId,
    });
  }

  const webhookUrl = env.DISCORD_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const validatedUrl = discordWebhookUrlSchema.parse(webhookUrl);
    channels.push({
      channel: "discord",
      webhookUrl: validatedUrl,
    });
  }

  return channels;
}

export async function sendTelegramMessage(
  config: TelegramChannelConfig,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const endpoint = `https://api.telegram.org/bot${config.botToken}/sendMessage`;
  const response = await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: config.chatId,
      text,
      disable_web_page_preview: true,
    }),
  });

  if (!response.ok) {
    throw new Error(`Telegram sendMessage failed with HTTP ${response.status}`);
  }
}

export async function sendDiscordWebhook(
  config: DiscordChannelConfig,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const content = text.length > 2000 ? `${text.slice(0, 1997)}...` : text;
  const response = await fetchFn(config.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });

  if (!response.ok) {
    throw new Error(`Discord webhook failed with HTTP ${response.status}`);
  }
}

export async function dispatchToChannel(
  config: ConfiguredChannel,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<NotificationChannel> {
  if (config.channel === "telegram") {
    await sendTelegramMessage(config, text, fetchFn);
    return "telegram";
  }
  await sendDiscordWebhook(config, text, fetchFn);
  return "discord";
}
