const axios = require('axios');

const payments = axios.create({ baseURL: process.env.PAYMENTS_API_URL, headers: { authorization: process.env.PAYMENTS_API_KEY } });

exports.charge = async (order) => {
  const created = await payments.post('/v1/charges', { amount: order.total, currency: order.currency });
  return payments.get(`/v1/charges/${created.data.id}`);
};

exports.reserve = (sku) => axios.post(`${process.env.WAREHOUSE_URL}/reserve`, { sku });
