"""Erweitert den lokalen Pump.fun-Datensatz mit begrenzten, wiederaufnehmbaren Abfragen."""
import argparse
import csv
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

from scanner import fetch, load_pool, ROOT
from wallet_filter import IGNORED

CACHE = ROOT / 'research_data'
CACHE.mkdir(exist_ok=True)
ADDRESS = re.compile(r'[1-9A-HJ-NP-Za-km-z]{32,44}')

def save(path, data):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':')))
    tmp.replace(path)

def parallel(jobs, fn):
    def run(job):
        try:
            fn(job)
            return True
        except (RuntimeError, ValueError, KeyError) as exc:
            print('Abruf fehlgeschlagen',str(exc)[:130],flush=True)
            return False
    with ThreadPoolExecutor(max_workers=6) as pool:
        results=list(pool.map(run,jobs))
    print(sum(results),'von',len(results),'Aufträgen verarbeitet',flush=True)

def discover(pages):
    found={}
    for page in pages:
        for p in fetch('dexes/pump-fun/pools?page='+str(page)):
            address=p['attributes']['address']
            if ADDRESS.fullmatch(address):
                found[address]=p
    def store(p):
        dest=CACHE/('pool_'+p['attributes']['address']+'.json')
        if not dest.exists():
            row=load_pool(p)
            row['fetched']=int(time.time())
            save(dest,row)
    parallel(found.values(),store)

def profiles(wallets):
    def get(job):
        w,kind=job
        path=CACHE/f'{kind}_{w}.json'
        if path.exists():
            return
        if kind=='pnl':
            payload=fetch(w+'/pnl?networks=solana','https://pro-api.coingecko.com/api/v3/onchain/wallets/')
        else:
            payload=fetch('wallets/'+w+'/trades')
        save(path,dict(fetched=int(time.time()),data=payload))
    parallel([(w,k) for w in set(wallets) if ADDRESS.fullmatch(w) and w not in IGNORED
              for k in ('pnl','trades')],get)

def enrich(limit):
    from collections import defaultdict
    from datetime import datetime
    buyers=defaultdict(set)
    last={}
    for path in [*ROOT.glob('history_*.json'),*CACHE.glob('trades_*.json')]:
        for item in json.loads(path.read_text())['data']:
            t=item['attributes']
            if t['pool_dex']!='pump-fun' or t['kind']!='buy':
                continue
            pool=t['pool_address']
            buyers[pool].add(t['tx_from_address'])
            last[pool]=max(last.get(pool,0),int(datetime.fromisoformat(t['block_timestamp']).timestamp()))
    def store(pool):
        dest=CACHE/f'chart_{pool}.json'
        if dest.exists():
            return
        path='pools/'+pool
        info=fetch(path)
        a=info['attributes']
        mint=info['relationships']['base_token']['data']['id'].split('_',1)[1]
        params=urlencode(dict(aggregate=1,limit=1000,currency='usd',token='base',before_timestamp=last[pool]+600))
        bars=fetch(path+'/ohlcv/second?'+params)['attributes']['ohlcv_list']
        trades=fetch(path+'/trades?trading_period=30d')
        save(dest,dict(name=a['name'],mint=mint,pool=pool,bars=bars,created=a['pool_created_at'],
                       trades=trades,fetched=int(time.time()),seconds=1))
    parallel(sorted(buyers,key=lambda p:(-len(buyers[p]),-last[p]))[:limit],store)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--pages',type=int,nargs='+')
    parser.add_argument('--wallet',nargs='+')
    parser.add_argument('--charts',type=int)
    parser.add_argument('--profiles',type=int,default=0,help='Zusätzliche Käufer nach Saldo, Kaufgröße und Tokenanzahl')
    args=parser.parse_args()
    if args.charts:
        enrich(args.charts)
    if args.pages:
        discover(args.pages)
    if args.wallet:
        profiles(args.wallet)

    import dashboard
    if args.profiles>0:
        data=dashboard.build()
        candidates=[w for w in data['summary'] if not (CACHE/f'trades_{w}.json').exists()
                    and not (ROOT/f'history_{w}.json').exists()]
        def balance(w):
            return sum(p['pnl'] for p in data['positions'][w].values() if p['source']=='Saldo')
        orders=[sorted(candidates,key=key,reverse=True) for key in
                (balance,lambda w:data['summary'][w]['typical'],lambda w:data['summary'][w]['n'])]
        choices=list(dict.fromkeys(w for triple in zip(*orders) for w in triple))
        profiles(choices[:args.profiles])
    from supply import refresh
    refresh()
    dashboard.build()
