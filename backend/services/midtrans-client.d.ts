declare module 'midtrans-client' {
  export interface MidtransClientConfig {
    isProduction: boolean;
    serverKey: string;
    clientKey?: string;
  }

  export interface SnapTransactionResponse {
    token: string;
    redirect_url: string;
  }

  export interface MidtransTransactionStatusResponse {
    transaction_id?: string;
    order_id: string;
    gross_amount: string;
    currency?: string;
    payment_type?: string;
    transaction_status: string;
    fraud_status?: string;
    status_code: string;
    status_message?: string;
    settlement_time?: string;
    expiry_time?: string;
    signature_key?: string;
  }

  export class Snap {
    constructor(config: MidtransClientConfig);
    httpClient: {
      request: (
        method: string,
        apiUrl: string,
        serverKey: string,
        parameter?: Record<string, unknown>,
        headers?: Record<string, string>
      ) => Promise<SnapTransactionResponse>;
    };
    apiConfig: {
      getSnapApiBaseUrl: () => string;
      get: () => MidtransClientConfig;
    };
    createTransaction(
      parameter: Record<string, unknown>
    ): Promise<SnapTransactionResponse>;
  }

  export class CoreApi {
    constructor(config: MidtransClientConfig);
    transaction: {
      status(orderIdOrTransactionId: string): Promise<MidtransTransactionStatusResponse>;
      cancel(orderIdOrTransactionId: string): Promise<MidtransTransactionStatusResponse>;
      expire(orderIdOrTransactionId: string): Promise<MidtransTransactionStatusResponse>;
    };
  }

  export class MidtransError extends Error {
    httpStatusCode?: number;
    ApiResponse?: {
      error_messages?: string[];
      status_message?: string;
      status_code?: string;
    };
    rawHttpClientData?: unknown;
  }

  const midtransClient: {
    Snap: typeof Snap;
    CoreApi: typeof CoreApi;
    MidtransError: typeof MidtransError;
  };

  export default midtransClient;
}
