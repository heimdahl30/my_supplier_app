'use client';

import React, { useState } from 'react';
import axios from 'axios';
import api from '@/services/api';

interface AssistantResponse {
    answer: string;
    toolsUsed: string[];
}

const SAMPLE_PROMPTS = [
    'Which items have stock under 5kg?',
    'What is our store revenue and how many pending refund disputes do we have?',
    'Check stock for paneer and show overall store stats',
];

export default function StoreAssistantCard() {
    const [question, setQuestion] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<AssistantResponse | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleAsk = async (promptText?: string) => {
        const query = (promptText ?? question).trim();
        if (!query || isLoading) return;

        if (promptText) setQuestion(promptText);
        setIsLoading(true);
        setError(null);

        try {
            const { data } = await api.post<AssistantResponse>('/ai/store-assistant', {
                question: query,
            });
            setResult(data);
        } catch (err) {
            const message = axios.isAxiosError(err)
                ? err.response?.data?.error || err.message
                : 'Unable to query Store Assistant right now.';
            setError(message);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        handleAsk();
    };

    return (
        <div className="mb-6 rounded-2xl border border-indigo-200/80 bg-linear-to-br from-indigo-50/70 via-white to-slate-50 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        AI Operations Agent
                    </span>
                    <span className="text-xs text-slate-500">
                        Multi-tool PostgreSQL queries (searchProducts + getStoreStats)
                    </span>
                </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about low-stock products, revenue, or pending refund disputes..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
                <button
                    type="submit"
                    disabled={isLoading || !question.trim()}
                    className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                    {isLoading ? 'Querying DB...' : 'Ask Agent'}
                </button>
            </form>

            {/* Quick 1-click sample prompts for fast testing & demos */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((sample) => (
                    <button
                        key={sample}
                        type="button"
                        disabled={isLoading}
                        onClick={() => handleAsk(sample)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
                    >
                        {sample}
                    </button>
                ))}
            </div>

            {error && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {error}
                </div>
            )}

            {result && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-line">
                        {result.answer}
                    </p>

                    {result.toolsUsed.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                            <span className="text-[11px] font-medium text-slate-400">
                                Tools called:
                            </span>
                            {Array.from(new Set(result.toolsUsed)).map((tool) => (
                                <span
                                    key={tool}
                                    className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700"
                                >
                                    {tool}()
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
