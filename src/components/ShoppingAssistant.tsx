import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatINR } from '../lib/api';
import type { Product } from '../types';
import { ProductVisual } from './ProductVisual';

interface SuggestedFilters {
  q?: string;
  category?: string;
  maxPrice?: number;
  minRating?: number;
  sort?: string;
}

interface AssistantResponse {
  reply: string;
  products: Product[];
  suggestedFilters: SuggestedFilters | null;
  followUpPrompts: string[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  products?: Product[];
  suggestedFilters?: SuggestedFilters | null;
  followUpPrompts?: string[];
  error?: boolean;
  retryPrompt?: string;
}

const STARTER_PROMPTS = [
  'Best flagship phone under ₹80,000',
  'Lightweight laptop for travel & work',
  'Coffee & kitchen gifts under ₹15,000',
  'Top-rated running sneakers for daily training',
];

export function ShoppingAssistant() {
  const { navigate, addToCart } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, isOpen]);

  async function sendMessage(rawText: string) {
    const prompt = rawText.trim();
    if (!prompt || loading) return;

    const historyPayload = messages
      .filter((m) => !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: prompt,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const data = await apiFetch<AssistantResponse>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: prompt,
          history: historyPayload,
        }),
      });

      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: data.reply,
        products: data.products || [],
        suggestedFilters: data.suggestedFilters || null,
        followUpPrompts: data.followUpPrompts || [],
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'model',
          text: err?.message || 'Could not reach the shopping assistant right now.',
          error: true,
          retryPrompt: prompt,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  function applySuggestedCatalogFilters(filters: SuggestedFilters) {
    navigate('catalog', {
      filters: {
        q: filters.q || '',
        category: filters.category || 'all',
        maxPrice: filters.maxPrice ? String(filters.maxPrice) : '',
        minRating: filters.minRating ? String(filters.minRating) : '',
        sort: filters.sort || 'popular',
      },
    });
    setIsOpen(false);
  }

  function handleViewProduct(productId: string) {
    navigate('product', { productId });
    if (window.innerWidth < 640) {
      setIsOpen(false);
    }
  }

  function resetConversation() {
    if (loading) return;
    setMessages([]);
    setInput('');
  }

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open ClickKart Shopping Assistant"
          className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-teal-700 hover:bg-teal-800 active:scale-[0.98] text-white px-4 py-3 shadow-lg border border-teal-600 transition-all cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-yellow-400 shrink-0" />
          <span className="text-sm font-semibold tracking-tight">Ask ClickKart AI</span>
        </button>
      )}

      {isOpen && (
        <section
          aria-label="ClickKart AI Shopping Assistant"
          className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] right-3 left-3 sm:left-auto sm:right-6 md:bottom-6 sm:w-[410px] h-[min(76vh,610px)] z-50 bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-teal-700 text-white px-4 py-3 flex items-center justify-between border-b border-teal-800 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-teal-800 border border-teal-600 flex items-center justify-center shrink-0">
                <MessageSquareText className="w-4 h-4 text-yellow-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold leading-tight truncate">ClickKart Shopping Assistant</h2>
                <p className="text-[11px] text-teal-100 truncate">Find products by budget, specs, or occasion</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={resetConversation}
                  disabled={loading}
                  title="Start a new chat"
                  className="p-1.5 rounded-md text-teal-100 hover:text-white hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
                className="p-1.5 rounded-md text-teal-100 hover:text-white hover:bg-teal-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
                  <p className="text-sm font-semibold text-slate-900">
                    Tell me what you are shopping for.
                  </p>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    I search ClickKart&apos;s live inventory by price in INR, ratings, brand, and specs to surface exact matches.
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Try asking
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="w-full text-left px-3 py-2.5 rounded-lg bg-white border border-slate-200 hover:border-teal-600 hover:bg-teal-50/50 text-xs font-medium text-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <span>{prompt}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isLastModel = msg.role === 'model' && idx === messages.length - 1;
                return (
                  <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} gap-2`}>
                    <div
                      className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-teal-700 text-white rounded-br-xs'
                          : msg.error
                          ? 'bg-red-50 border border-red-200 text-red-800 rounded-bl-xs'
                          : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs shadow-xs'
                      }`}
                    >
                      <p>{msg.text}</p>
                      {msg.error && msg.retryPrompt && (
                        <button
                          type="button"
                          onClick={() => sendMessage(msg.retryPrompt!)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 underline cursor-pointer"
                        >
                          Try again
                        </button>
                      )}
                    </div>

                    {msg.products && msg.products.length > 0 && (
                      <div className="w-full space-y-2">
                        {msg.products.map((product) => (
                          <div
                            key={product.id}
                            className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center gap-2.5 hover:border-teal-500 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => handleViewProduct(product.id)}
                              className="w-14 h-14 rounded-md overflow-hidden bg-slate-100 shrink-0 cursor-pointer"
                            >
                              <ProductVisual src={product.images[0] || ''} alt={product.name} />
                            </button>
                            <div className="flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => handleViewProduct(product.id)}
                                className="text-xs font-semibold text-slate-900 hover:text-teal-700 text-left line-clamp-1 cursor-pointer"
                              >
                                {product.name}
                              </button>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                                <span className="truncate">{product.brandName}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5 text-slate-700 font-medium shrink-0">
                                  <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                                  {product.rating.toFixed(1)}
                                </span>
                              </div>
                              <div className="flex items-baseline gap-1.5 mt-1">
                                <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                                  {formatINR(product.discountedPrice)}
                                </span>
                                {product.discountPercent > 0 && (
                                  <span className="text-[11px] font-semibold text-teal-700">
                                    {product.discountPercent}% off
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-col gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleViewProduct(product.id)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 hover:border-teal-600 text-[11px] font-semibold text-slate-700 hover:text-teal-700 transition-colors cursor-pointer"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                disabled={product.stock <= 0}
                                onClick={() => addToCart(product, 1)}
                                className="px-2.5 py-1 rounded-md bg-yellow-400 hover:bg-yellow-500 disabled:bg-slate-200 disabled:text-slate-400 text-[11px] font-bold text-slate-950 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                Add
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.suggestedFilters && (
                      <button
                        type="button"
                        onClick={() => applySuggestedCatalogFilters(msg.suggestedFilters!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-50 hover:bg-teal-100 border border-teal-200 text-xs font-semibold text-teal-800 transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Open Matching Results in Catalog
                      </button>
                    )}

                    {isLastModel && !loading && msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.followUpPrompts.map((followUp) => (
                          <button
                            key={followUp}
                            type="button"
                            onClick={() => sendMessage(followUp)}
                            className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-600 hover:text-teal-700 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                          >
                            {followUp}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {loading && (
              <div className="flex items-start">
                <div className="bg-white border border-slate-200 rounded-xl rounded-bl-xs px-3.5 py-2.5 text-xs text-slate-600 inline-flex items-center gap-2 shadow-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                  <span>Searching ClickKart catalog...</span>
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              disabled={loading}
              placeholder="Ask for phones, laptops, gifts, budgets..."
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 focus:border-teal-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
