declare module "@paystack/inline-js" {
  export interface PaystackTransaction {
    reference: string;
    [key: string]: unknown;
  }

  export interface PaystackError {
    message?: string;
  }

  export interface PaystackResumeOptions {
    onSuccess?: (transaction: PaystackTransaction) => void;
    onCancel?: () => void;
    onError?: (error: PaystackError) => void;
  }

  export default class Paystack {
    resumeTransaction(
      accessCode: string,
      options?: PaystackResumeOptions
    ): void;
  }
}
