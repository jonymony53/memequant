"""Erzeugt die eigenständige Analyse aus lokalen Daten, optional mit CoinGecko-Historie."""
import argparse
import csv
from wallet_filter import IGNORED
import json
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parent

def stamp(value):
    return int(datetime.fromisoformat(value.replace('Z','+00:00')).timestamp())

def save(path, text):
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(text)
    temp.replace(path)

def history(wallet, budget):
    source = ROOT / f'coingecko_{wallet}.json'
    cache = ROOT / f'history_{wallet}.json'
    page = json.loads(source.read_text())['trades']
    state = json.loads(cache.read_text()) if cache.exists() else {
        'data': page['data'], 'cursor': page['meta'].get('next_cursor')}
    if budget and state['data']:
        key = next((line.partition('=')[2].strip().strip('"').strip("'") for line in
                    (ROOT/'.env').read_text().splitlines() if line.startswith('COINGECKO_API_KEY=')), '')
        if not key:
            raise SystemExit('COINGECKO_API_KEY fehlt')
        cutoff = time.time() - 30*86400
        seen = {row['id'] for row in state['data']}
        for _ in range(budget):
            if not state['cursor'] or stamp(state['data'][-1]['attributes']['block_timestamp']) <= cutoff:
                break
            url = f'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/wallets/{wallet}/trades?'
            req = Request(url + urlencode({'cursor':state['cursor']}), headers={'x-cg-pro-api-key':key})
            try:
                with urlopen(req, timeout=40) as response:
                    more = json.load(response)
            except HTTPError as exc:
                raise SystemExit(f'CoinGecko HTTP {exc.code}. Bereits geladene Seiten sind gespeichert.')
            except (URLError,TimeoutError):
                raise SystemExit('CoinGecko nicht erreichbar. Bereits geladene Seiten sind gespeichert.')
            new = [r for r in more['data'] if r['id'] not in seen]
            cursor = more['meta'].get('next_cursor')
            if cursor and (not new or cursor == state['cursor']):
                raise SystemExit('Kein Fortschritt beim Seitenwechsel.')
            state['data'].extend(new)
            seen.update(r['id'] for r in new)
            state['cursor'] = cursor
            save(cache,json.dumps(state))
            time.sleep(.25)
        print(wallet[:6],len(seen),'Trade-Einträge seit',state['data'][-1]['attributes']['block_timestamp'])
    return {r['id']:r for r in state['data']+page['data']}.values()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seiten',type=int,default=0,help='Zusätzliche historische Seiten je Gruppenwallet')
    args=parser.parse_args()
    build(args.seiten)

def build(pages=0):
    with (ROOT/'paare_00-04_UTC.csv').open() as stream:
        pairs = list(csv.DictReader(stream))[:3]
    group = [pairs[0]['wallet_a']] + [r['wallet_b'] for r in pairs]
    rows = []
    for wallet in group + [p.stem[10:] for p in ROOT.glob('coingecko_*.json') if p.stem[10:] not in group]:
        if wallet in IGNORED:
            continue
        for row in history(wallet, pages if wallet in group else 0):
            t=row['attributes']
            if t['pool_dex']!='pump-fun' or t['kind'] not in ('buy','sell'):
                continue
            side = 'to' if t['kind']=='buy' else 'from'
            price = t.get('price_'+side+'_in_usd')
            rows.append([wallet,t[side+'_token_address'],stamp(t['block_timestamp']),t['kind'],
                         float(t['volume_in_usd']) if t.get('volume_in_usd') else None,
                         float(price) if price else None,t['tx_hash'],1])
    db=sqlite3.connect((ROOT/'pump_buys_2026-11-18.sqlite').as_uri()+'?mode=ro', uri=True)
    wallets, tokens, buys = {}, {}, []
    for wallet,mint,first,n,usd in db.execute("""SELECT wallet,mint,min(first),sum(n),sum(usd)
        FROM buys WHERE hour BETWEEN 0 AND 3 GROUP BY wallet,mint"""):
        if wallet in IGNORED:
            continue
        buys.append([wallets.setdefault(wallet,len(wallets)), tokens.setdefault(mint,len(tokens)),
                     stamp(first),n,round(usd,6)])
    events=ROOT/'creator_events.json'
    payload=dict(group=group,trades=rows,wallets=list(wallets),tokens=list(tokens),buys=buys,
                 creators=json.loads(events.read_text()) if events.exists() else {})
    snapshot=json.loads((ROOT/'pump_scan.json').read_text())
    for pool in snapshot['pools']:
        trades=[]
        for item in pool['trades']:
            t=item['attributes']
            if t['tx_from_address'] in IGNORED:
                continue
            if t['from_token_address']==pool['mint']:
                kind='sell'
            elif t['to_token_address']==pool['mint']:
                kind='buy'
            else:
                continue
            trades.append([t['tx_from_address'],stamp(t['block_timestamp']),kind,
                           float(t['volume_in_usd'] or 0),t['tx_hash']])
        pool['trades']=trades
        meta=ROOT/'research_data'/f"supply_{pool['mint']}.json"
        if meta.exists():
            pool.update(json.loads(meta.read_text()))
    payload['supply']={}
    for m in {row[1] for row in rows}:
        meta=ROOT/'research_data'/f'supply_{m}.json'
        if meta.exists():
            payload['supply'][m]=json.loads(meta.read_text())
    payload['snapshot']=snapshot
    html=(ROOT/'analyse.template').read_text()
    html=html.replace('</header>', '</header>'+(ROOT/'scanner.template').read_text()+
        '<div id="archive" hidden><button id="backScan">← Token-Scanner</button>')
    html=html.replace('</main>', '</div></main>')
    html=html.replace('\nload(false);', (ROOT/'scanner.js').read_text())
    html=html.replace('DATA_HERE',json.dumps(payload,separators=(',',':')).replace('<',r'\u003c'))
    html=html.replace('<script>', '<script>'+(ROOT/'lightweight-charts.js').read_text()+'</script><script>',1)
    save(ROOT/'scanner.html',html)
    import dashboard
    dashboard.build()
    print(len(rows),'Pump.fun-Einträge,',len(wallets),'Bitquery-Wallets',ROOT/'index.html')

if __name__=='__main__':
    main()
