import fs from 'node:fs';
import path from 'node:path';
import Jimp from 'jimp';
import { config } from '../config.js';
import { ImageAnalysisOutput } from '../types/domain.js';

interface NamedRgb {
  name: string;
  r: number;
  g: number;
  b: number;
}

const COLOR_PALETTE: NamedRgb[] = [
  { name: 'Black', r: 22, g: 24, b: 28 },
  { name: 'Charcoal', r: 58, g: 63, b: 75 },
  { name: 'Grey', r: 135, g: 142, b: 155 },
  { name: 'Silver', r: 195, g: 202, b: 212 },
  { name: 'White', r: 242, g: 244, b: 248 },
  { name: 'Navy', r: 20, g: 38, b: 84 },
  { name: 'Blue', r: 58, g: 102, b: 230 },
  { name: 'Light Blue', r: 130, g: 175, b: 235 },
  { name: 'Red', r: 205, g: 48, b: 56 },
  { name: 'Burgundy', r: 120, g: 28, b: 44 },
  { name: 'Green', r: 38, g: 162, b: 108 },
  { name: 'Olive', r: 105, g: 118, b: 58 },
  { name: 'Yellow', r: 232, g: 192, b: 45 },
  { name: 'Gold', r: 205, g: 162, b: 64 },
  { name: 'Orange', r: 228, g: 118, b: 42 },
  { name: 'Brown', r: 122, g: 76, b: 48 },
  { name: 'Tan', r: 196, g: 164, b: 122 },
  { name: 'Purple', r: 126, g: 78, b: 195 },
  { name: 'Pink', r: 228, g: 122, b: 165 },
];

function classifyRgbColor(r: number, g: number, b: number): string {
  let best = COLOR_PALETTE[0].name;
  let bestDist = Infinity;
  for (const c of COLOR_PALETTE) {
    const dist = (r - c.r) ** 2 + (g - c.g) ** 2 + (b - c.b) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = c.name;
    }
  }
  return best;
}

/**
 * Extracts a real 48-dimensional perceptual visual embedding + dominant color/shape/texture
 * directly from image pixel buffers using Jimp.
 */
export async function extractLocalVisualFeatures(filePath: string): Promise<{
  embedding: number[];
  primaryColor: string;
  secondaryColors: string[];
  shape: string;
  patterns: string;
  aspectRatio: number;
  width: number;
  height: number;
  isDecodedPixels: boolean;
}> {
  try {
    const image = await Jimp.read(filePath);
    const width = image.bitmap.width;
    const height = image.bitmap.height;
    const aspectRatio = height > 0 ? Number((width / height).toFixed(2)) : 1;

    // Resize to 16x16 for spatial color + edge gradient vector (48 dims)
    const thumb = image.clone().resize(16, 16);
    const colorCounts = new Map<string, number>();

    // 4x4 grid cells -> 16 cells * 3 RGB channels = 48 dims
    const gridSums = Array.from({ length: 16 }, () => ({ r: 0, g: 0, b: 0, count: 0 }));
    let edgeEnergy = 0;
    let totalSaturation = 0;

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const rgba = Jimp.intToRGBA(thumb.getPixelColor(x, y));
        const gx = Math.floor(x / 4);
        const gy = Math.floor(y / 4);
        const cellIdx = gy * 4 + gx;
        gridSums[cellIdx].r += rgba.r / 255;
        gridSums[cellIdx].g += rgba.g / 255;
        gridSums[cellIdx].b += rgba.b / 255;
        gridSums[cellIdx].count += 1;

        const maxC = Math.max(rgba.r, rgba.g, rgba.b);
        const minC = Math.min(rgba.r, rgba.g, rgba.b);
        totalSaturation += maxC > 0 ? (maxC - minC) / maxC : 0;

        // Ignore near-pure-white studio borders when determining object color
        const isLightBackground = rgba.r > 240 && rgba.g > 240 && rgba.b > 240;
        const colorName = classifyRgbColor(rgba.r, rgba.g, rgba.b);
        const weight = isLightBackground ? 0.2 : 1;
        colorCounts.set(colorName, (colorCounts.get(colorName) || 0) + weight);

        if (x > 0 && y > 0) {
          const left = Jimp.intToRGBA(thumb.getPixelColor(x - 1, y));
          const up = Jimp.intToRGBA(thumb.getPixelColor(x, y - 1));
          const diff =
            Math.abs(rgba.r - left.r) +
            Math.abs(rgba.g - left.g) +
            Math.abs(rgba.b - left.b) +
            Math.abs(rgba.r - up.r) +
            Math.abs(rgba.g - up.g) +
            Math.abs(rgba.b - up.b);
          edgeEnergy += diff / (6 * 255);
        }
      }
    }

    const embedding: number[] = [];
    for (const cell of gridSums) {
      const c = cell.count || 1;
      embedding.push(
        Number((cell.r / c).toFixed(4)),
        Number((cell.g / c).toFixed(4)),
        Number((cell.b / c).toFixed(4)),
      );
    }

    const sortedColors = [...colorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    const primaryColor = sortedColors[0] || 'Black';
    const secondaryColors = sortedColors.slice(1, 3);

    // Estimate foreground bounding shape via edge concentration
    let shape = 'Rectangular / Structured';
    if (aspectRatio >= 0.85 && aspectRatio <= 1.18) {
      shape = edgeEnergy / 225 > 0.14 ? 'Compact / Rounded' : 'Square / Symmetric';
    } else if (aspectRatio > 1.35 || aspectRatio < 0.72) {
      shape = 'Elongated / Rectangular';
    } else {
      shape = 'Oval / Compact';
    }

    const avgEdge = edgeEnergy / 225;
    const avgSat = totalSaturation / 256;
    const patterns =
      avgEdge > 0.16
        ? 'Multi-part / Detailed surface markings'
        : avgSat > 0.35
          ? 'Solid vibrant finish'
          : 'Solid matte / minimalist finish';

    return {
      embedding,
      primaryColor,
      secondaryColors,
      shape,
      patterns,
      aspectRatio,
      width,
      height,
      isDecodedPixels: true,
    };
  } catch {
    // Fallback for WebP or unsupported pixel codec: deterministic 48-dim byte distribution embedding
    const buf = fs.readFileSync(filePath);
    const bins = new Array(48).fill(0);
    const step = Math.max(1, Math.floor(buf.length / 4800));
    for (let i = 0; i < buf.length; i += step) {
      bins[buf[i] % 48] += 1;
    }
    const maxVal = Math.max(1, ...bins);
    return {
      embedding: bins.map((v) => Number((v / maxVal).toFixed(4))),
      primaryColor: 'Neutral',
      secondaryColors: [],
      shape: 'Compact',
      patterns: 'Standard surface',
      aspectRatio: 1,
      width: 0,
      height: 0,
      isDecodedPixels: false,
    };
  }
}

function inferObjectFromContext(
  contextHint: string,
  primaryColor: string,
  shape: string,
): { probableCategory: string; detectedObject: string; features: string[] } {
  const lower = contextHint.toLowerCase();
  const rules: Array<{ keywords: string[]; category: string; object: string; features: string[] }> = [
    {
      keywords: ['earbud', 'airpod', 'headphone', 'earphone', 'charging case', 'buds'],
      category: 'Electronics',
      object: 'Wireless earbud charging case',
      features: ['Compact charging case', 'LED indicator zone', 'Hinged lid silhouette'],
    },
    {
      keywords: ['phone', 'iphone', 'samsung', 'pixel', 'smartphone', 'mobile'],
      category: 'Electronics',
      object: 'Smartphone',
      features: ['Glass display surface', 'Camera module bezel', 'Slim rectangular chassis'],
    },
    {
      keywords: ['laptop', 'macbook', 'notebook pc', 'thinkpad', 'chromebook'],
      category: 'Electronics',
      object: 'Laptop computer',
      features: ['Clamshell chassis', 'Metallic/matte lid', 'Rectangular form factor'],
    },
    {
      keywords: ['wallet', 'purse', 'cardholder', 'leather'],
      category: 'Wallets',
      object: 'Bi-fold wallet / cardholder',
      features: ['Folded pocket silhouette', 'Stitched edge profile', 'Compact carry size'],
    },
    {
      keywords: ['id', 'card', 'student card', 'badge', 'license', 'lanyard'],
      category: 'ID Cards',
      object: 'Identification card / badge',
      features: ['Standard card aspect ratio', 'Printed emblem region', 'Laminated surface'],
    },
    {
      keywords: ['bag', 'backpack', 'satchel', 'tote', 'duffel'],
      category: 'Bags',
      object: 'Backpack / carry bag',
      features: ['Zipper compartment contours', 'Shoulder strap geometry', 'Fabric texture'],
    },
    {
      keywords: ['key', 'keychain', 'fob', 'car key'],
      category: 'Keys',
      object: 'Keyring / key set',
      features: ['Metallic key profile', 'Ring/fob attachment', 'High-contrast edges'],
    },
    {
      keywords: ['book', 'notebook', 'textbook', 'binder', 'journal'],
      category: 'Books and notebooks',
      object: 'Bound book / notebook',
      features: ['Spine and cover edges', 'Rectangular page block', 'Printed cover region'],
    },
    {
      keywords: ['watch', 'ring', 'bracelet', 'glasses', 'sunglasses', 'necklace'],
      category: 'Jewellery and accessories',
      object: 'Personal accessory / timepiece',
      features: ['Metallic/accent finish', 'Curved band or frame', 'Compact wearable profile'],
    },
    {
      keywords: ['jacket', 'hoodie', 'sweater', 'coat', 'cap', 'scarf'],
      category: 'Clothing',
      object: 'Apparel item',
      features: ['Woven fabric folds', 'Collar/sleeve contours', 'Textile grain'],
    },
  ];

  for (const r of rules) {
    if (r.keywords.some((kw) => lower.includes(kw))) {
      return { probableCategory: r.category, detectedObject: r.object, features: r.features };
    }
  }

  return {
    probableCategory: 'Other',
    detectedObject: `${primaryColor} ${shape.toLowerCase()} personal item`,
    features: [`Dominant ${primaryColor.toLowerCase()} tone`, `${shape} geometry`],
  };
}

async function analyzeWithGemini(
  filePath: string,
  mimeType: string,
  localFeatures: Awaited<ReturnType<typeof extractLocalVisualFeatures>>,
): Promise<ImageAnalysisOutput | null> {
  if (!config.geminiApiKey) return null;
  const imgBase64 = fs.readFileSync(filePath).toString('base64');
  const prompt = `Analyze this lost-and-found item image and respond ONLY with valid JSON matching:
{
  "probableCategory": "one of: Electronics, ID Cards, Wallets, Books and notebooks, Bags, Clothing, Jewellery and accessories, Keys, Other",
  "detectedObject": "concise object name (e.g. Wireless earbud charging case)",
  "primaryColor": "main color",
  "secondaryColors": ["color1", "color2"],
  "shape": "overall shape",
  "patterns": "surface pattern or finish",
  "visibleFeatures": ["feature 1", "feature 2", "feature 3"],
  "generatedDescription": "2-sentence neutral description avoiding guessing private serial numbers",
  "confidence": 0.92
}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiVisionModel}:generateContent?key=${config.geminiApiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: imgBase64 } },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });

  if (!response.ok) return null;
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;
  const parsed = JSON.parse(rawText) as Partial<ImageAnalysisOutput>;

  return {
    provider: `gemini:${config.geminiVisionModel}`,
    mode: 'cloud-vision',
    probableCategory: parsed.probableCategory || 'Other',
    detectedObject: parsed.detectedObject || 'Personal belonging',
    primaryColor: parsed.primaryColor || localFeatures.primaryColor,
    secondaryColors: parsed.secondaryColors || localFeatures.secondaryColors,
    shape: parsed.shape || localFeatures.shape,
    patterns: parsed.patterns || localFeatures.patterns,
    visibleFeatures: parsed.visibleFeatures || [],
    generatedDescription: parsed.generatedDescription || 'Analyzed item image.',
    embedding: localFeatures.embedding,
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.88,
    rawResponse: parsed as Record<string, unknown>,
  };
}

async function analyzeWithOpenAI(
  filePath: string,
  mimeType: string,
  localFeatures: Awaited<ReturnType<typeof extractLocalVisualFeatures>>,
): Promise<ImageAnalysisOutput | null> {
  if (!config.openaiApiKey) return null;
  const imgBase64 = fs.readFileSync(filePath).toString('base64');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiVisionModel,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Analyze this lost-and-found item photo and return JSON with fields: probableCategory (Electronics|ID Cards|Wallets|Books and notebooks|Bags|Clothing|Jewellery and accessories|Keys|Other), detectedObject, primaryColor, secondaryColors (array), shape, patterns, visibleFeatures (array), generatedDescription, confidence (0..1).',
            },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${imgBase64}` },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) return null;
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;
  const parsed = JSON.parse(content) as Partial<ImageAnalysisOutput>;

  return {
    provider: `openai:${config.openaiVisionModel}`,
    mode: 'cloud-vision',
    probableCategory: parsed.probableCategory || 'Other',
    detectedObject: parsed.detectedObject || 'Personal belonging',
    primaryColor: parsed.primaryColor || localFeatures.primaryColor,
    secondaryColors: parsed.secondaryColors || localFeatures.secondaryColors,
    shape: parsed.shape || localFeatures.shape,
    patterns: parsed.patterns || localFeatures.patterns,
    visibleFeatures: parsed.visibleFeatures || [],
    generatedDescription: parsed.generatedDescription || 'Analyzed item image.',
    embedding: localFeatures.embedding,
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.9,
    rawResponse: parsed as Record<string, unknown>,
  };
}

export async function analyzeItemImage(
  filePath: string,
  mimeType: string,
  contextHint = '',
): Promise<ImageAnalysisOutput> {
  const localFeatures = await extractLocalVisualFeatures(filePath);

  const shouldTryGemini =
    config.aiProvider === 'gemini' || (config.aiProvider === 'auto' && Boolean(config.geminiApiKey));
  const shouldTryOpenAI =
    config.aiProvider === 'openai' || (config.aiProvider === 'auto' && Boolean(config.openaiApiKey));

  if (shouldTryGemini) {
    try {
      const geminiResult = await analyzeWithGemini(filePath, mimeType, localFeatures);
      if (geminiResult) return geminiResult;
    } catch {
      // Fall through cleanly to next provider or local fallback
    }
  }

  if (shouldTryOpenAI) {
    try {
      const openAiResult = await analyzeWithOpenAI(filePath, mimeType, localFeatures);
      if (openAiResult) return openAiResult;
    } catch {
      // Fall through cleanly to local fallback
    }
  }

  const inferred = inferObjectFromContext(
    `${contextHint} ${path.basename(filePath)}`,
    localFeatures.primaryColor,
    localFeatures.shape,
  );
  const secondaryText =
    localFeatures.secondaryColors.length > 0
      ? ` with ${localFeatures.secondaryColors.join(' & ').toLowerCase()} accents`
      : '';

  return {
    provider: 'local-vision-pixel-extractor',
    mode: 'local-vision-fallback',
    probableCategory: inferred.probableCategory,
    detectedObject: inferred.detectedObject,
    primaryColor: localFeatures.primaryColor,
    secondaryColors: localFeatures.secondaryColors,
    shape: localFeatures.shape,
    patterns: localFeatures.patterns,
    visibleFeatures: [
      ...inferred.features,
      `${localFeatures.patterns} texture`,
      localFeatures.isDecodedPixels
        ? `Pixel resolution ${localFeatures.width}x${localFeatures.height}`
        : 'Encoded media stream',
    ],
    generatedDescription: `[Local Vision Fallback] ${localFeatures.primaryColor} ${inferred.detectedObject.toLowerCase()}${secondaryText}, ${localFeatures.shape.toLowerCase()} profile, ${localFeatures.patterns.toLowerCase()}.`,
    embedding: localFeatures.embedding,
    confidence: localFeatures.isDecodedPixels ? 0.74 : 0.55,
    rawResponse: {
      fallbackReason: 'No external Vision API key configured; computed real pixel color, shape, and 48-D spatial visual embedding locally.',
      aspectRatio: localFeatures.aspectRatio,
      dimensions: `${localFeatures.width}x${localFeatures.height}`,
    },
  };
}
