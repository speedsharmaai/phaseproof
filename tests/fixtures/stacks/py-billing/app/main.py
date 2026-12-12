import os

import psycopg2
import redis
from fastapi import FastAPI

from app.events import publish
from app.tax import tax_for

app = FastAPI()
db = psycopg2.connect(host=os.environ["POSTGRES_HOST"])
cache = redis.Redis.from_url(os.environ["REDIS_URL"])


@app.post("/invoices")
def create_invoice(total: int):
    publish("invoice.created", total)
    return {"tax": tax_for(total)}
