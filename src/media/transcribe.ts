import type { Env } from "../env";

export interface TranscriptionResult {
  text: string;
}

export async function transcribeAudio(
  audioUrl: string,
  env: Env,
): Promise<TranscriptionResult> {
  if (!env.AI) {
    return { text: "" };
  }
  const res = await fetch(audioUrl);
  if (!res.ok) {
    throw new Error(`No se pudo descargar audio (${res.status})`);
  }
  const buffer = await res.arrayBuffer();
  const base64 = Buffer.from(buffer).toString("base64");
  const result = (await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
    audio: base64,
  })) as { text?: string };
  return { text: (result?.text ?? "").trim() };
}

export function buildMultimodalUserMessage(text: string, imageUrl: string) {
  return {
    role: "user" as const,
    content: [
      {
        type: "text" as const,
        text: text || "El cliente envió esta imagen sin texto adicional.",
      },
      {
        type: "image" as const,
        image: new URL(imageUrl),
      },
    ],
  };
}
