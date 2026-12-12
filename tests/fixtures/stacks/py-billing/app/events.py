import os

import pika


def publish(channel, body):
    conn = pika.BlockingConnection(pika.URLParameters(os.environ["RABBITMQ_URL"]))
    conn.channel().basic_publish(exchange="", routing_key=channel, body=str(body))
