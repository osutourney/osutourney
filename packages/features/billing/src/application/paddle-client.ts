export type PaddleClientConfig = {
  apiKey: string;
  apiUrl?: string;
};

export type CreateCheckoutTransactionInput = {
  priceId: string;
  guild_id: string;
  guild_ids?: string[];
  months?: number;
  user_id: number;
  actionId: number;
  /** How many units of the price are charged. */
  quantity: number;
  /** Our page that opens the payment form; its domain must be approved in Paddle. */
  checkoutPageUrl: string;
};

export type CreateCheckoutTransactionResult = {
  transactionId: string;
  checkoutUrl: string;
};

export function defaultPaddleApiUrl(apiUrl?: string): string {
  const value = apiUrl?.trim();
  if (value) return value.replace(/\/$/, '');
  return 'https://sandbox-api.paddle.com';
}

export class PaddleBillingClient {
  private readonly apiUrl: string;

  constructor(
    private readonly config: PaddleClientConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.apiUrl = defaultPaddleApiUrl(config.apiUrl);
  }

  async createCheckoutTransaction(
    input: CreateCheckoutTransactionInput,
  ): Promise<CreateCheckoutTransactionResult> {
    if (!input.priceId) throw new Error('Paddle priceId is required');
    const guildIds = input.guild_ids?.length ? input.guild_ids : [input.guild_id];
    const body: Record<string, unknown> = {
      items: [{ price_id: input.priceId, quantity: input.quantity }],
      checkout: { url: input.checkoutPageUrl },
      custom_data: {
        guild_id: guildIds[0],
        guild_ids: guildIds,
        months: input.months ?? 1,
        billing_action_id: String(input.actionId),
        user_id: String(input.user_id),
      },
    };

    const response = await this.fetchImpl(`${this.apiUrl}/transactions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Paddle create transaction failed (${response.status}): ${text.slice(0, 400)}`);
    }
    const json = await response.json() as {
      data?: {
        id?: string;
        checkout?: { url?: string };
      };
    };
    const transactionId = json.data?.id;
    const checkoutUrl = json.data?.checkout?.url;
    if (!transactionId || !checkoutUrl) {
      throw new Error('Paddle transaction response missing id or checkout.url');
    }
    return { transactionId: String(transactionId), checkoutUrl };
  }
}
