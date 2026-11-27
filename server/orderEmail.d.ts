export type OrderEmailItem = {
  name_snapshot?: string;
  name?: string;
  price_paise_snapshot?: number;
  price_paise?: number;
  quantity?: number;
  qty?: number;
};

export type OrderEmail = {
  email?: string;
  name?: string;
  orderNumber?: string | null;
  totalPaise?: number;
  items?: OrderEmailItem[];
  address?: Record<string, unknown> | null;
};

export function smtpTransportOptions(): {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
} | null;

export function buildOrderEmail(order: OrderEmail): { subject: string; text: string; html: string };

export function sendOrderConfirmation(order: OrderEmail): Promise<boolean>;
