// Prices are worked in thousandths so 3.335 is the integer 3335, never a float that is nearly 3.335.
const toThousandths = (price) => {
  const t = Math.round(Number(price) * 1000);
  if (!Number.isFinite(t) || t < 0 || Math.abs(t - Number(price) * 1000) > 1e-6) throw new RangeError(`bad price: ${price}`);
  return t;
};

export const thousandthsToCents = (t) => Math.floor((t + 5) / 10);

export function orderTotalCents(items) {
  if (!Array.isArray(items) || items.length === 0) throw new RangeError('an order needs at least one item');
  let thousandths = 0;
  for (const { qty, price } of items) {
    if (!Number.isInteger(qty) || qty < 1) throw new RangeError(`bad quantity: ${qty}`);
    thousandths += toThousandths(price) * qty;
  }
  return thousandthsToCents(thousandths);
}

export const formatCents = (cents) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
