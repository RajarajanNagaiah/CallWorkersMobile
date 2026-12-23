// react-native-razorpay ships plain JS; these are the parts the app uses.
declare module "react-native-razorpay" {
  export interface RazorpayOptions {
    key: string;
    amount: number | string;
    currency?: string;
    name?: string;
    description?: string;
    image?: string;
    order_id?: string;
    prefill?: { name?: string; email?: string; contact?: string };
    notes?: Record<string, string>;
    theme?: { color?: string; hide_topbar?: boolean };
    timeout?: number;
    readonly?: { email?: boolean; contact?: boolean; name?: boolean };
    [key: string]: unknown;
  }
  export interface PaymentSuccessData {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }
  export interface PaymentErrorData {
    code: number;
    description: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: { payment_id?: string; order_id?: string };
  }
  const RazorpayCheckout: { open(options: RazorpayOptions): Promise<PaymentSuccessData> };
  export default RazorpayCheckout;
}
