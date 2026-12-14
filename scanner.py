"""CoinGecko Pump.fun pool sample. Keep each complete snapshot for offline analysis."""
import argparse
import re
import json
import subprocess
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent
BASE = 'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/'

def fetch(path, base=BASE):
    key = next((line.partition('=')[2].strip().strip('"').strip("'") for line in
                (ROOT/'.env').read_text().splitlines() if line.startswith('COINGECKO_API_KEY=')), '')
    if not key or '\n' in key:
        raise SystemExit('CoinGecko-Key fehlt')
    result = subprocess.run(['curl','-fsS','--max-time','40','--retry','2','-H','@-',base+path],
                            input='x-cg-pro-api-key: '+key+'\n',text=True,capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr[:160])
    return json.loads(result.stdout)['data']

def load_pool(pool):
    attrs = pool['attributes']
    rel = pool['relationships']
    if rel['dex']['data']['id'] != 'pump-fun':
        raise ValueError('Falscher Handelsplatz')
    mint = rel['base_token']['data']['id'].split('_',1)[1]
    path = 'pools/'+attrs['address']
    trades = fetch(path+'/trades')
    bars = fetch(path+'/ohlcv/minute?aggregate=1&limit=1000&currency=usd&token=base')['attributes']['ohlcv_list']
    print(attrs['name'],len(trades),len(bars),flush=True)
    return dict(name=attrs['name'],mint=mint,pool=attrs['address'],created=attrs.get('pool_created_at'),bars=bars,trades=trades)

def scan(pools, append=False):
    with ThreadPoolExecutor(max_workers=4) as workers:
        data=list(workers.map(load_pool,pools))
    target=ROOT/'pump_scan.json'
    now = int(time.time())
    for item in data:
        item['fetched'] = now
    if append and target.exists():
        previous = json.loads(target.read_text())
        updated = {item['pool'] for item in data}
        for item in previous['pools']:
            if item['pool'] not in updated:
                item.setdefault('fetched', previous['timestamp'])
                data.append(item)
    temp=target.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(timestamp=int(time.time()),pools=data)))
    temp.replace(target)

if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--mint',help='Zusätzlichen Pump.fun-Pool per Mint abrufen')
    args = parser.parse_args()
    if args.mint:
        if not re.fullmatch('[1-9A-HJ-NP-Za-km-z]{32,44}',args.mint):
            raise SystemExit('Ungültige Mint-Adresse')
        pools = fetch('tokens/'+args.mint+'/pools')
        matches = [p for p in pools if p['relationships']['dex']['data']['id']=='pump-fun'
                   and p['relationships']['base_token']['data']['id']=='solana_'+args.mint]
        if not matches:
            raise SystemExit('Kein Pump.fun-Pool für diese Mint in der Antwort.')
        scan(matches, append=True)
    else:
        scan(fetch('dexes/pump-fun/pools?page=1'), append=True)
    import analyse
    analyse.build()

