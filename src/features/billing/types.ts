export type PaymentStatus = "UNPAID" | "PAYMENT_REQUESTED" | "PAID";
export interface Bill {
  id: string;
  sessionId: string;
  /** Table and session a merged bill is shown as; dishes ordered for the bill go there. */
  representativeTableId?: string;
  representativeSessionId?: string;
  status: PaymentStatus;
  requestedAt?: string;
  paidAt?: string;
  amount?: number;
  requestedAmount?: number;
  currentAmount?: number;
  payos?: { paymentId: string; qrCode?: string; checkoutUrl?: string; orderCode: number } | null;
}
