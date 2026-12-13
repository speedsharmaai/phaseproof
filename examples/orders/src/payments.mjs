export const CHARGE_TIMEOUT_MS = 2000;

export class ChargeError extends Error {}

export function paymentsClient({ baseUrl, fetch = globalThis.fetch, timeoutMs = CHARGE_TIMEOUT_MS }) {
  const call = async (path, init) => {
    try {
      return await fetch(`${baseUrl}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new ChargeError(e?.name === 'TimeoutError' ? `payments timed out after ${timeoutMs} ms` : `payments unreachable: ${e?.message}`);
    }
  };
  return {
    async charge({ orderId, amountCents }) {
      const res = await call('/v1/charges', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': orderId },
        body: JSON.stringify({ order_id: orderId, amount_cents: amountCents, currency: 'USD' }),
      });
      if (!res.ok) throw new ChargeError(`payments answered ${res.status}`);
      const body = await res.json().catch(() => ({}));
      if (body.status !== 'succeeded') throw new ChargeError(`charge ${body.status ?? 'unknown'}`);
      return body;
    },
    async find(orderId) {
      const res = await call(`/v1/charges/ch_${encodeURIComponent(orderId)}`, { method: 'GET' });
      if (res.status === 404) return null;
      if (!res.ok) throw new ChargeError(`payments answered ${res.status}`);
      return res.json();
    },
  };
}
