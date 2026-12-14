"""Liest die Pump.fun-Erstellung einer Mint über einen Solana-Archiv-RPC."""
import base64
import hashlib
import json
import os
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

MINT = "GJ9MSC5M8KGbT9hC8eDitsvP9saLBAnZZPYWhCk9pump"
PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
EVENT = hashlib.sha256(b"event:CreateEvent").digest()[:8]

def rpc(method, params):
    body = json.dumps(dict(jsonrpc="2.0", id=1, method=method, params=params)).encode()
    req = Request(os.getenv("SOLANA_RPC_URL") or "https://api.mainnet-beta.solana.com", data=body,
                  headers={"Content-Type": "application/json"})
    for attempt in range(4):
        try:
            with urlopen(req, timeout=40) as response:
                data = json.load(response)
            break
        except HTTPError as exc:
            if exc.code != 429 or attempt == 3:
                raise SystemExit(f"RPC HTTP {exc.code} bei {method}")
            time.sleep(2**(attempt+1))
        except URLError:
            raise SystemExit("Keine Verbindung zum Solana-RPC.")
    if "error" in data:
        raise SystemExit(f"RPC-Fehler bei {method}: {data['error']}")
    return data["result"]

def address(raw):
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    n = int.from_bytes(raw, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = alphabet[r] + out
    return "1"*(len(raw)-len(raw.lstrip(b'\0'))) + out

def creation(logs, mint=MINT):
    stack = []
    for line in logs:
        if line.startswith("Program ") and " invoke [" in line:
            stack.append(line.split()[1])
        elif line.startswith("Program ") and (line.endswith(" success") or " failed:" in line):
            if stack:
                stack.pop()
        elif stack and stack[-1] == PROGRAM and line.startswith("Program data: "):
            data = base64.b64decode(line.split()[-1])
            if not data.startswith(EVENT):
                continue
            offset = 8
            for _ in range(3):  # name, symbol, URI
                offset += 4 + int.from_bytes(data[offset:offset+4], "little")
            if len(data)>=offset+136 and address(data[offset:offset+32])==mint:
                return dict(creator=address(data[offset+96:offset+128]),
                            launch_user=address(data[offset+64:offset+96]),
                            timestamp=int.from_bytes(data[offset+128:offset+136],"little",signed=True))

def find_launch(mint):
    before = None
    oldest = []
    while True:
        params = dict(limit=1000, commitment="finalized")
        if before:
            params["before"] = before
        page = rpc("getSignaturesForAddress",[mint,params])
        if not page:
            break
        oldest = (oldest + [row["signature"] for row in page if row["err"] is None])[-12:]
        before = page[-1]["signature"]
        if len(page)<1000:
            break
        time.sleep(1)
    for signature in reversed(oldest):
        tx = rpc("getTransaction",[signature,{"encoding":"json","maxSupportedTransactionVersion":0}])
        if tx and tx.get("meta") and tx["meta"]["err"] is None:
            event = creation(tx["meta"].get("logMessages") or [], mint)
            if event:
                event.update(mint=mint, signature=signature, launch_utc=datetime.fromtimestamp(
                    event["timestamp"],timezone.utc).isoformat())
                return event
        time.sleep(1)
    return None

def main():
    event = find_launch(MINT)
    if event:
        print(json.dumps(event, indent=2))
        return
    raise SystemExit("Kein passendes CreateEvent in den ältesten verfügbaren Transaktionen. Launch bleibt unbestätigt.")

if __name__ == "__main__":
    main()
