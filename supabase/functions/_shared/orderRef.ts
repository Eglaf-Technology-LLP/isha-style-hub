// The order number everyone sees: #2A9947D7 - the order id's first 8
// characters, in capitals. The same as orderRef() in src/lib/format.ts and
// order_ref() in the database, so a notification, email, invoice or label
// never writes one order two ways (client, 8 Dec 2026).
export const orderRef = (orderId: string) => `#${String(orderId).slice(0, 8).toUpperCase()}`;
