import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-3.1-flash-image";

export async function generateHoldyImage(prompt: string): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("Gemini image generation is not configured.");
  }

  if (!prompt.trim() || prompt.length > 4000) {
    throw new Error("Please provide a valid image description.");
  }

  const ai = new GoogleGenAI({ apiKey });

  const interaction = await ai.interactions.create({
    model: MODEL,
    input: prompt,
  });

  const generatedImage = interaction.output_image;

  if (!generatedImage?.data) {
    throw new Error("Gemini did not return a generated image.");
  }

  const imageBuffer = Buffer.from(generatedImage.data, "base64");

  if (imageBuffer.length > 15 * 1024 * 1024) {
    throw new Error("The generated image is too large.");
  }

  return imageBuffer;
}
