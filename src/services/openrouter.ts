import { config } from "../config";

export interface OpenRouterToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export interface OpenRouterMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: {
      name: string;
      arguments: string;
    };
  }>;
  tool_call_id?: string;
}

export interface OpenRouterChatOptions {
  messages: OpenRouterMessage[];
  tools?: OpenRouterToolDefinition[];
  toolChoice?: "auto" | "none" | "required" | { type: "function"; function: { name: string } };
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface OpenRouterChatResult {
  message: {
    role: "assistant";
    content: string | null;
    tool_calls?: Array<{
      id: string;
      type: "function";
      function: {
        name: string;
        arguments: string;
      };
    }>;
  };
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  model: string;
  costEstimateUsd: number;
}

export class OpenRouterService {
  private get baseUrl(): string {
    return config.OPENROUTER_BASE_URL.replace(/\/$/, "");
  }

  private get apiKey(): string {
    return config.OPENROUTER_API_KEY;
  }

  private calculateCost(model: string, totalTokens: number): number {
    // Approximate cost estimation per 1k tokens
    const isClaude = model.includes("claude");
    const ratePer1k = isClaude ? 0.003 : 0.00015;
    return (totalTokens / 1000) * ratePer1k;
  }

  /**
   * Generates chat completion with automatic model fallback
   */
  async createChatCompletion(options: OpenRouterChatOptions): Promise<OpenRouterChatResult> {
    const primaryModel = options.model || config.OPENROUTER_DEFAULT_MODEL;
    const fallbackModel = config.OPENROUTER_FALLBACK_MODEL;

    // First attempt with primary model
    try {
      return await this.executeChatCall(primaryModel, options);
    } catch (primaryErr: any) {
      console.warn(
        `[OpenRouter] Primary model (${primaryModel}) failed: ${primaryErr?.message}. Trying fallback (${fallbackModel})...`
      );

      if (primaryModel === fallbackModel) {
        throw primaryErr;
      }

      // Retry with fallback model
      try {
        return await this.executeChatCall(fallbackModel, options);
      } catch (fallbackErr: any) {
        console.error(`[OpenRouter] Fallback model (${fallbackModel}) also failed:`, fallbackErr);
        throw fallbackErr;
      }
    }
  }

  private async executeChatCall(
    model: string,
    options: OpenRouterChatOptions
  ): Promise<OpenRouterChatResult> {
    const url = `${this.baseUrl}/chat/completions`;

    const body: Record<string, any> = {
      model,
      messages: options.messages,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 1500,
    };

    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools;
      body.tool_choice = options.toolChoice || "auto";
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        "HTTP-Referer": "https://seraa.ai",
        "X-Title": "Seraa AI WhatsApp Platform",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => "");
      throw new Error(`OpenRouter HTTP ${res.status}: ${errorText}`);
    }

    const data = await res.json();
    const choice = data?.choices?.[0];
    if (!choice || !choice.message) {
      throw new Error("OpenRouter response missing choice message");
    }

    const promptTokens = data?.usage?.prompt_tokens || 0;
    const completionTokens = data?.usage?.completion_tokens || 0;
    const totalTokens = data?.usage?.total_tokens || promptTokens + completionTokens;

    return {
      message: choice.message,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
      },
      model: data?.model || model,
      costEstimateUsd: this.calculateCost(model, totalTokens),
    };
  }

  /**
   * Generates text embedding for hybrid vector memory search
   */
  async createEmbedding(text: string): Promise<number[] | null> {
    if (!this.apiKey || this.apiKey === "mock-openrouter-key") {
      return null;
    }

    const url = `${this.baseUrl}/embeddings`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: config.OPENROUTER_EMBEDDING_MODEL,
          input: text.slice(0, 2000),
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) return null;
      const data = await res.json();
      return data?.data?.[0]?.embedding || null;
    } catch {
      return null;
    }
  }
}

export const openRouterService = new OpenRouterService();
