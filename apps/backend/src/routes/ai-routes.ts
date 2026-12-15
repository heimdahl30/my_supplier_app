import { Router } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import db from '../db/db.ts';
import { strictActionLimiter } from '../middlewares/rateLimiter.ts';
import { eq } from 'drizzle-orm';
import { orders } from '../db/schema.ts';
import authenticateToken from '../middlewares/auth.ts';
import requireAdmin from '../middlewares/admin.ts';

const aiRouter = Router();

interface SuggestedItem {
    productId: number;
    quantity: number;
    reason: string;
}

interface SmartBasketAIResponse {
    summary: string;
    items: SuggestedItem[];
}

// POST /api/v1/ai/smart-basket
aiRouter.post('/smart-basket', strictActionLimiter, async (req, res) => {
    const { prompt } = req.body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 3) {
        return res.status(400).json({
            error: 'Please enter a meal idea, grocery goal, or budget prompt (e.g., "Ingredients for paneer butter masala").',
        });
    }

    if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
            error: 'AI Smart Basket service is currently unconfigured.',
        });
    }

    try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        // 1. Fetch live in-stock products from PostgreSQL so Gemini only picks real catalog items
        const allProducts = await db.query.products.findMany();
        const availableProducts = allProducts.filter((p) => Number(p.stockKg) > 0);

        if (availableProducts.length === 0) {
            return res.status(200).json({
                summary: 'No items are currently in stock in the store.',
                items: [],
                totalEstimatedPrice: 0,
            });
        }

        const compactCatalog = availableProducts.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            pricePerUnit: Number(p.pricePerKg),
            availableStock: Number(p.stockKg),
        }));

        // 2. Call Gemini 2.5 Flash with Structured JSON Outputs
        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: `You are a helpful grocery shopping assistant for Fresh Marketplace.
User request: "${prompt.trim()}"

Available store catalog (JSON):
${JSON.stringify(compactCatalog)}

Rules:
1. Pick ONLY products from the available store catalog above using their exact numeric "id".
2. Never invent products or IDs that are not in the catalog.
3. Keep quantities realistic (whole integers >= 1) and never exceed "availableStock".
4. If the user specifies a budget (e.g., "under ₹500"), ensure the sum of (pricePerUnit * quantity) stays within that budget.
5. Provide a brief 1-sentence summary explaining your basket choices.`,
            config: {
                responseMimeType: 'application/json',
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        summary: {
                            type: Type.STRING,
                            description: 'Short 1-sentence explanation of the curated basket.',
                        },
                        items: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    productId: { type: Type.INTEGER },
                                    quantity: { type: Type.INTEGER },
                                    reason: {
                                        type: Type.STRING,
                                        description:
                                            'Short reason why this item fits the user request.',
                                    },
                                },
                                required: ['productId', 'quantity', 'reason'],
                            },
                        },
                    },
                    required: ['summary', 'items'],
                },
            },
        });

        const rawText = response.text || '{"summary":"Here are your suggested items.","items":[]}';
        const parsed: SmartBasketAIResponse = JSON.parse(rawText);

        // 3. Server-Side Validation Guardrail: Verify every returned ID & cap at real database stock
        const productMap = new Map(availableProducts.map((p) => [p.id, p]));
        const validatedItems = [];
        let totalEstimatedPrice = 0;

        for (const suggestion of parsed.items || []) {
            const dbProduct = productMap.get(suggestion.productId);
            if (!dbProduct) continue; // Ignore any hallucinated ID

            const maxAllowed = Math.floor(Number(dbProduct.stockKg));
            const safeQty = Math.max(1, Math.min(suggestion.quantity || 1, maxAllowed));
            const unitPrice = Number(dbProduct.pricePerKg);

            totalEstimatedPrice += unitPrice * safeQty;
            validatedItems.push({
                productId: dbProduct.id,
                name: dbProduct.name,
                category: dbProduct.category,
                pricePerKg: unitPrice,
                quantity: safeQty,
                reason: suggestion.reason,
            });
        }

        return res.status(200).json({
            summary: parsed.summary,
            items: validatedItems,
            totalEstimatedPrice: Number(totalEstimatedPrice.toFixed(2)),
        });
    } catch (error) {
        console.error('Gemini Smart Basket failure:', error);
        return res.status(500).json({
            error: 'AI Smart Basket encountered an issue generating suggestions. Please try again.',
        });
    }
});

// POST /api/v1/ai/triage-dispute
aiRouter.post('/triage-dispute', authenticateToken, requireAdmin, async (req, res) => {
    const { orderId } = req.body;

    if (!orderId || isNaN(Number(orderId))) {
        return res.status(400).json({ error: 'Valid numeric orderId is required.' });
    }

    if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'Gemini AI service is not configured.' });
    }

    try {
        const orderRecord = await db.query.orders.findFirst({
            where: eq(orders.id, Number(orderId)),
            with: {
                orderItems: {
                    with: { product: true },
                },
            },
        });

        if (!orderRecord) {
            return res.status(404).json({ error: 'Order record not found.' });
        }

        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

        // Build ordered item summary for context
        const orderedSummary = orderRecord.orderItems
            .map((item) => `${item.product?.name || 'Item'} (qty: ${item.quantityKg})`)
            .join(', ');

        // Build multimodal parts array (Text prompt + any Base64 evidence images)
        const contentParts: Array<
            { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [
            {
                text: `You are a supply-chain quality auditor reviewing a customer refund dispute for Fresh Marketplace.
Order #${orderRecord.id} | Total Paid: ₹${orderRecord.totalPrice}
Items Ordered: ${orderedSummary || 'Not listed'}
Customer Complaint: "${orderRecord.refundReason || 'No text reason provided'}"
Attached Evidence Photos Count: ${orderRecord.refundEvidenceUrls?.length || 0}

Inspect any attached photo(s) carefully alongside the complaint and ordered items.
Determine:
1. verdict: "Approve Full Refund", "Partial Refund", or "Manual Audit / Reject"
2. confidence: "High", "Medium", or "Low"
3. visualFindings: 1 concise sentence describing what you observe in the photo(s) (or noting no valid photo was attached).
4. recommendedAction: 1 concise sentence advising the manager on next steps.`,
            },
        ];

        // Extract mimeType and raw Base64 payload from stored data URLs
        for (const url of orderRecord.refundEvidenceUrls || []) {
            const match = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
            if (match) {
                contentParts.push({
                    inlineData: {
                        mimeType: match[1],
                        data: match[2],
                    },
                });
            }
        }

        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: contentParts,
            config: {
                responseMimeType: 'application/json',
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        verdict: { type: Type.STRING },
                        confidence: { type: Type.STRING },
                        visualFindings: { type: Type.STRING },
                        recommendedAction: { type: Type.STRING },
                    },
                    required: ['verdict', 'confidence', 'visualFindings', 'recommendedAction'],
                },
            },
        });

        const triage = JSON.parse(response.text || '{}');
        return res.status(200).json(triage);
    } catch (error) {
        console.error('Gemini Dispute Vision Triage failure:', error);
        return res.status(500).json({
            error: 'AI Vision Triage failed to analyze dispute evidence.',
        });
    }
});

export default aiRouter;
