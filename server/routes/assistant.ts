import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router } from 'express';
import { asyncHandler, rateLimit } from '../auth.ts';
import { query } from '../db.ts';
import { mapProductRow } from './catalog.ts';

export const assistantRouter = Router();

assistantRouter.use(rateLimit(25, 60_000));

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

interface AssistantModelPayload {
  reply?: string;
  recommendedProductIds?: string[];
  suggestedFilters?: {
    q?: string;
    category?: string;
    maxPrice?: number;
    minRating?: number;
    sort?: string;
  };
  followUpPrompts?: string[];
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: any) {
      lastErr = err;
      const status = Number(err?.status || err?.code || 0);
      const retryable = status >= 500 || status === 0;
      if (!retryable || attempt === 1) {
        throw err;
      }
      await sleep(400 * (attempt + 1));
    }
  }
  throw lastErr;
}

assistantRouter.post(
  '/chat',
  asyncHandler(async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI shopping assistant is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
    };

    if (typeof body.message !== 'string' || !body.message.trim()) {
      res.status(400).json({ error: 'Please enter a message to search for products.' });
      return;
    }

    const cleanMessage = body.message.trim().slice(0, 500);

    const sanitizedHistory: ChatHistoryTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (item: any): item is ChatHistoryTurn =>
              item &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .slice(-6)
          .map((item) => ({
            role: item.role,
            text: item.text.trim().slice(0, 500),
          }))
      : [];

    const [categories, catalogRows] = await Promise.all([
      query<{ id: string; name: string; slug: string }>('SELECT id, name, slug FROM categories ORDER BY sort_order ASC'),
      query<any>(
        `SELECT p.id, p.name, p.category_id, c.name AS category_name, p.subcategory,
                b.name AS brand_name, p.discounted_price, p.original_price, p.discount_percent,
                p.rating, p.stock, p.tags_json, p.specs_json, p.colors_json, p.sizes_json,
                p.is_deal, p.is_trending, p.is_new
         FROM products p
         JOIN sellers s ON s.id = p.seller_id
         JOIN categories c ON c.id = p.category_id
         JOIN brands b ON b.id = p.brand_id
         WHERE p.status = 'active' AND s.status = 'approved'
         ORDER BY p.sales_count DESC, p.rating DESC
         LIMIT 60`
      ),
    ]);

    const catalogContext = catalogRows.map((p) => ({
      id: p.id,
      name: p.name,
      categoryId: p.category_id,
      category: p.category_name,
      subcategory: p.subcategory,
      brand: p.brand_name,
      priceINR: Number(p.discounted_price),
      originalPriceINR: Number(p.original_price),
      discountPercent: Number(p.discount_percent),
      rating: Number(p.rating),
      inStock: Number(p.stock) > 0,
      stock: Number(p.stock),
      deal: Number(p.is_deal) === 1,
      trending: Number(p.is_trending) === 1,
      isNew: Number(p.is_new) === 1,
      tags: JSON.parse(p.tags_json || '[]'),
      colors: JSON.parse(p.colors_json || '[]'),
      sizes: JSON.parse(p.sizes_json || '[]'),
      specs: JSON.parse(p.specs_json || '{}'),
    }));

    const systemInstruction = [
      'You are the ClickKart Shopping Assistant for an Indian online marketplace ("Shop Smart. Shop Everything.").',
      'Help customers quickly find products, compare options, pick gifts, or filter by budget in INR (₹).',
      'STRICT GROUNDING RULES:',
      '1. Recommend ONLY products present in the LIVE CATALOG JSON below. Never invent product IDs, names, brands, or prices.',
      '2. Include up to 4 most relevant product IDs in recommendedProductIds, ordered best match first. Prefer in-stock items.',
      '3. Keep "reply" helpful, direct, plain text (no markdown bold, bullets, or asterisks), 1 to 3 concise sentences.',
      '4. If nothing matches well, say so honestly in "reply", return an empty recommendedProductIds array, and suggest nearby categories or broader prompts.',
      '5. When useful, fill "suggestedFilters" so the customer can open matching results in the catalog:',
      `   - category must be one of the category IDs: ${categories.map((c) => `${c.id} (${c.name})`).join(', ')}`,
      '   - sort must be one of: popular, price_asc, price_desc, rating, discount, newest',
      '6. Provide 2 to 3 short followUpPrompts (under 8 words each) for the user to click next.',
      '',
      `LIVE CATALOG JSON (${catalogContext.length} items):`,
      JSON.stringify(catalogContext),
    ].join('\n');

    const contents = [
      ...sanitizedHistory.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: 'user',
        parts: [{ text: cleanMessage }],
      },
    ];

    try {
      const response = await generateWithRetry(ai, {
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Helpful plain-text shopping response (1-3 sentences, no markdown).',
              },
              recommendedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 4 matching product IDs from the live catalog.',
              },
              suggestedFilters: {
                type: Type.OBJECT,
                properties: {
                  q: { type: Type.STRING, description: 'Optional keyword query for catalog filter.' },
                  category: { type: Type.STRING, description: 'Optional category ID from catalog.' },
                  maxPrice: { type: Type.NUMBER, description: 'Optional max price in INR.' },
                  minRating: { type: Type.NUMBER, description: 'Optional min rating (e.g. 4).' },
                  sort: {
                    type: Type.STRING,
                    description: 'One of popular, price_asc, price_desc, rating, discount, newest.',
                  },
                },
              },
              followUpPrompts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 3 short follow-up questions under 8 words each.',
              },
            },
            required: ['reply', 'recommendedProductIds', 'followUpPrompts'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      let parsed: AssistantModelPayload = {};
      try {
        parsed = JSON.parse(rawText) as AssistantModelPayload;
      } catch {
        parsed = { reply: rawText, recommendedProductIds: [], followUpPrompts: [] };
      }

      const validIds = Array.from(
        new Set(
          (Array.isArray(parsed.recommendedProductIds) ? parsed.recommendedProductIds : []).filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
      ).slice(0, 4);

      let products: ReturnType<typeof mapProductRow>[] = [];
      if (validIds.length > 0) {
        const matchedRows = await query<any>(
          `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating,
                  c.name AS category_name, b.name AS brand_name
           FROM products p
           JOIN sellers s ON s.id = p.seller_id
           JOIN categories c ON c.id = p.category_id
           JOIN brands b ON b.id = p.brand_id
           WHERE p.id = ANY($1::text[]) AND p.status = 'active' AND s.status = 'approved'`,
          [validIds]
        );

        const byId = new Map(matchedRows.map((row) => [row.id, mapProductRow(row)]));
        products = validIds
          .map((id) => byId.get(id))
          .filter((item): item is ReturnType<typeof mapProductRow> => Boolean(item));
      }

      const validCategoryIds = new Set(categories.map((c) => c.id));
      const validSorts = new Set(['popular', 'price_asc', 'price_desc', 'rating', 'discount', 'newest']);
      const rawFilters = parsed.suggestedFilters;
      const suggestedFilters =
        rawFilters && typeof rawFilters === 'object'
          ? {
              q: typeof rawFilters.q === 'string' && rawFilters.q.trim() ? rawFilters.q.trim().slice(0, 60) : undefined,
              category:
                typeof rawFilters.category === 'string' && validCategoryIds.has(rawFilters.category)
                  ? rawFilters.category
                  : undefined,
              maxPrice:
                typeof rawFilters.maxPrice === 'number' && Number.isFinite(rawFilters.maxPrice) && rawFilters.maxPrice > 0
                  ? Math.round(rawFilters.maxPrice)
                  : undefined,
              minRating:
                typeof rawFilters.minRating === 'number' &&
                Number.isFinite(rawFilters.minRating) &&
                rawFilters.minRating >= 1 &&
                rawFilters.minRating <= 5
                  ? rawFilters.minRating
                  : undefined,
              sort: typeof rawFilters.sort === 'string' && validSorts.has(rawFilters.sort) ? rawFilters.sort : undefined,
            }
          : undefined;

      const hasAnySuggestedFilter = Boolean(
        suggestedFilters &&
          (suggestedFilters.q ||
            suggestedFilters.category ||
            suggestedFilters.maxPrice ||
            suggestedFilters.minRating ||
            suggestedFilters.sort)
      );

      const followUpPrompts = (Array.isArray(parsed.followUpPrompts) ? parsed.followUpPrompts : [])
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim().slice(0, 60))
        .slice(0, 3);

      res.json({
        reply:
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : 'Here are the closest matches from our catalog.',
        products,
        suggestedFilters: hasAnySuggestedFilter ? suggestedFilters : null,
        followUpPrompts,
      });
    } catch (err: any) {
      console.error('ClickKart assistant error:', err);
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || '');

      if (status === 403 || status === 400 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        res.status(502).json({
          error: 'The Gemini API key could not be verified. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Assistant quota is temporarily busy. Please wait a moment and try again.',
        });
        return;
      }

      res.status(500).json({
        error: 'Unable to reach the shopping assistant right now. Please try again.',
      });
    }
  })
);
