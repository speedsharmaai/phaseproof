const express = require('express');
const { MongoClient } = require('mongodb');
const Redis = require('ioredis');
const { Kafka } = require('kafkajs');
const { Client } = require('@elastic/elasticsearch');
const { charge, reserve } = require('./payments');

const app = express();
const mongo = new MongoClient(process.env.MONGO_URL);
const redis = new Redis(process.env.REDIS_URL);
const kafka = new Kafka({ brokers: process.env.KAFKA_BROKERS.split(',') });
const search = new Client({ node: process.env.ELASTICSEARCH_URL });

app.post('/orders', async (req, res) => {
  await reserve(req.body.sku);
  res.json(await charge(req.body));
});

app.listen(process.env.PORT);
