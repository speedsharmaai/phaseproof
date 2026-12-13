import os

import requests
from openai import OpenAI

LEDGER = os.environ["LEDGER_URL"]
assistant = OpenAI(api_key=os.environ["OPENAI_API_KEY"])


def tax_for(total):
    reply = requests.get(os.environ["TAX_API_URL"] + "/rates", params={"amount": total})
    requests.post(LEDGER + "/entries", json={"total": total})
    return reply.json()["rate"]
