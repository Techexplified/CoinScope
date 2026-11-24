// Talks to OpenRouter's chat completions endpoint using a vision-capable model
// (GPT-4o-mini) to identify a coin from a photo and return structured metadata.
//
// ⚠️ SECURITY NOTE: This calls OpenRouter directly from the mobile client using
// an EXPO_PUBLIC_ environment variable. Anything prefixed EXPO_PUBLIC_ is bundled
// into the app and can be extracted by anyone who downloads it — fine for local
// development/testing, but before you ship this to real users you should move
// this call behind your own backend (or a serverless function) that holds the
// OpenRouter key server-side, and have the app call *that* instead.

const OPENROUTER_API_KEY = process.env.EXPO_PUBLIC_OPENROUTER_API_KEY;
const OPENROUTER_MODEL = "openai/gpt-4o-mini";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export type PriceGuideRow = {
  condition: string;
  low: number;
  average: number;
  high: number;
};

export type CoinAnalysis = {
  name: string;
  country: string;
  countryFlagEmoji: string;
  year: string;
  denomination: string;
  material: string;
  weight: string;
  diameter: string;
  thickness: string;
  shape: string;
  mint: string;
  rarity: string;
  condition: string;
  currencySymbol: string;
  estimatedValueLow: number;
  estimatedValueHigh: number;
  about: string;
  history: string;
  priceGuide: PriceGuideRow[];
};

const SYSTEM_PROMPT = `You are a numismatics expert inside a coin-identification app called CoinScope.
You will be shown a photo of the front (obverse) of a coin and, sometimes, a second photo of its
back (reverse). Use both when provided. Identify it as precisely as you can from what's visible
(country, denomination, approximate year/era, material, design). If something isn't legible in
the photo, give your best expert estimate rather than leaving it blank, and lean on typical
values for that kind of coin.

Respond with ONLY a single valid JSON object (no markdown fences, no commentary) matching
exactly this shape:

{
  "name": string,                // e.g. "1 Rupee"
  "country": string,              // e.g. "India"
  "countryFlagEmoji": string,      // e.g. "🇮🇳"
  "year": string,                  // e.g. "1985"
  "denomination": string,          // e.g. "1 Rupee"
  "material": string,              // e.g. "Stainless Steel"
  "weight": string,                // e.g. "6.0 g"
  "diameter": string,              // e.g. "26 mm"
  "thickness": string,             // e.g. "1.6 mm"
  "shape": string,                 // e.g. "Round"
  "mint": string,                  // e.g. "Mumbai (B)"
  "rarity": string,                // one of "Common", "Uncommon", "Rare", "Very Rare"
  "condition": string,             // your best guess from the photo: "Poor", "Fair", "Good", "Very Fine", "Extremely Fine", "Uncirculated"
  "currencySymbol": string,        // e.g. "₹"
  "estimatedValueLow": number,     // numeric only, current market low estimate for the coin's photographed condition
  "estimatedValueHigh": number,    // numeric only, current market high estimate for the coin's photographed condition
  "about": string,                 // 2-4 sentence overview of this coin/series
  "history": string,               // 2-4 sentence historical background
  "priceGuide": [                  // exactly 4 rows, one per condition tier, ascending value
    { "condition": "Good", "low": number, "average": number, "high": number },
    { "condition": "Very Fine", "low": number, "average": number, "high": number },
    { "condition": "Extremely Fine", "low": number, "average": number, "high": number },
    { "condition": "Uncirculated", "low": number, "average": number, "high": number }
  ]
}

All monetary numbers should be in the same currency as "currencySymbol", as plain numbers
(no symbols, no commas). If you are genuinely unsure of the coin's identity, make your best
guess and reflect that uncertainty by choosing a wider low/high range rather than refusing.`;

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1] : trimmed;
}

export async function analyzeCoinImage(
  dataUrl: string,
  backDataUrl?: string,
): Promise<CoinAnalysis> {
  if (!OPENROUTER_API_KEY) {
    throw new Error(
      "Missing OpenRouter API key. Set EXPO_PUBLIC_OPENROUTER_API_KEY in a .env file and restart with `npx expo start -c`.",
    );
  }

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      // Optional but recommended by OpenRouter for attribution/rankings.
      "HTTP-Referer": "https://coinscope.app",
      "X-Title": "CoinScope",
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      response_format: { type: "json_object" },
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: backDataUrl
                ? "Identify this coin from its front (first image) and back (second image) and return the JSON object described in the system prompt."
                : "Identify this coin and return the JSON object described in the system prompt.",
            },
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
            ...(backDataUrl
              ? [
                  {
                    type: "image_url",
                    image_url: { url: backDataUrl },
                  },
                ]
              : []),
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `OpenRouter request failed (${response.status}): ${errorText}`,
    );
  }

  const json = await response.json();
  const content: string | undefined = json?.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("The model didn't return any content.");
  }

  try {
    return JSON.parse(stripCodeFences(content)) as CoinAnalysis;
  } catch {
    throw new Error("Couldn't parse the model's response as JSON.");
  }
}
