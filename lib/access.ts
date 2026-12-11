export function licence(paid: number, overdue: boolean, canceled: boolean, recoverableInstallments = true) {
  if (paid >= 6000) return "Owned";
  if (canceled) return "Canceled";
  if (overdue) return "Payment overdue";
  return paid >= 2000 && recoverableInstallments ? "Installment access" : "Awaiting payment";
}

export const canExport = (status: ReturnType<typeof licence>) =>
  status === "Owned" || status === "Installment access";

export function dollars(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(cents / 100);
}


export function orderLicence(order: {
  paid: number; overdue: boolean; canceled: boolean; cancel_pending: boolean;
  plan: "upfront" | "installments"; schedule_end_at: string | null;
}) {
  const activeTerm = order.plan === "installments" &&
    (!order.schedule_end_at || new Date(order.schedule_end_at).getTime() > Date.now());
  return licence(order.paid, order.overdue, order.canceled || order.cancel_pending, activeTerm);
}
