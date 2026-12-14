"""Lokale Pump.fun-Analyse. Standalone-HTML ohne API-Zugangsdaten."""
from collections import defaultdict, Counter
from datetime import datetime
from itertools import combinations
from statistics import median, mean
from decimal import Decimal
import json

from research import CACHE, ROOT, save
from wallet_filter import IGNORED

def read(path):
    return json.loads(path.read_text())

def ts(iso):
    return int(datetime.fromisoformat(iso.replace('Z','+00:00')).timestamp())

def avg(values):
    values=[x for x in values if x is not None]
    return round(mean(values),3) if values else None

def number(value):
    return None if value is None else float(value)

def collect():
    markets={}
    trades={}
    pnl={}
    labels={}
    providers={}
    def profile(wallet, attrs):
        if wallet in IGNORED:
            return
        providers[wallet]=number(attrs.get('total_realized_pnl_usd'))
        for token in attrs.get('token_stats',[]):
            if token.get('network')=='solana':
                mint=token['address']
                labels[mint]=token.get('symbol')
                pnl[wallet,mint]=number(token.get('realized_pnl_usd'))

    def record(row,market=None):
        a=row['attributes']
        if not market and a['pool_dex']!='pump-fun':
            return
        wallet=a.get('tx_from_address')
        if not wallet or wallet in IGNORED:
            return
        if market:
            mint=market['mint']
        else:
            mint=a['to_token_address' if a['kind']=='buy' else 'from_token_address']
        if mint not in (a['from_token_address'],a['to_token_address']):
            return
        buy=a['to_token_address']==mint
        side='to' if buy else 'from'
        markets.setdefault(mint,dict(name=labels.get(mint) or mint[:7],bars=[],start=None,step=1))
        trades[row['id']]=(wallet,mint,ts(a['block_timestamp']),buy,number(a['volume_in_usd']),
                          number(a['price_'+side+'_in_usd']),a['tx_hash'],a[side+'_token_amount'],a['block_number'])

    for path in sorted(CACHE.glob('pnl_*.json')):
        profile(path.stem[4:],read(path)['data']['attributes'])
    for path in sorted(ROOT.glob('coingecko_*.json')):
        wallet=path.stem[10:]
        if wallet in IGNORED:
            continue
        d=read(path)
        if 'pnl' in d:
            profile(wallet,d['pnl']['data']['attributes'])
        for row in d.get('trades',{}).get('data',[]):
            record(row)
    for path in [*sorted(ROOT.glob('history_*.json')),*sorted(CACHE.glob('trades_*.json'))]:
        for row in read(path)['data']:
            record(row)
    pools=read(ROOT/'pump_scan.json')['pools']
    for path in [*sorted(CACHE.glob('pool_*.json')),*sorted(CACHE.glob('chart_*.json'))]:
        pools.append(read(path))
    for pool in pools:
        mint=pool['mint']
        markets[mint]=dict(name=pool['name'].split(' / ')[0],bars=sorted(pool['bars']),
                           start=ts(pool['created']) if pool.get('created') else None,step=pool.get('seconds',60))
        for row in pool['trades']:
            record(row,pool)
    for mint,market in markets.items():
        path=CACHE/f'supply_{mint}.json'
        if path.exists():
            market.update(read(path))
    return markets,trades,pnl,providers

def closed_result(rows):
    # Nur vollständig ausgeglichene, beobachtete Swaps, ohne Gebühren außerhalb des Trades.
    balance=Decimal(0)
    net=0
    for t,buy,usd,price,tx,amount,slot in rows:
        if amount is None or usd is None:
            return None
        balance+=Decimal(amount)*(1 if buy else -1)
        if balance<0:
            return None
        net+=usd*(-1 if buy else 1)
    return net if not balance else None

def build():
    markets,trades,pnl,providers=collect()
    positions=defaultdict(list)
    buyers=defaultdict(set)
    totals=Counter()
    for wallet,mint,*event in trades.values():
        positions[wallet,mint].append(event)
        totals[mint]+=event[2] or 0
        if event[1]:
            buyers[mint].add(wallet)
    changes={m:{bar[0]:100*(bar[4]/bar[1]-1) for bar in market['bars'] if bar[1]>0}
             for m,market in markets.items()}
    wallets=defaultdict(dict)
    for (wallet,mint),rows in positions.items():
        rows.sort(key=lambda r:(r[0],r[-1]))
        buys=[r for r in rows if r[1]]
        if not buys:
            continue
        first=buys[0][0]
        exit_time=next((r[0] for r in rows if not r[1] and r[0]>=first),None)
        volume=sum(r[2] or 0 for r in buys)
        start=markets[mint]['start']
        value=closed_result(rows)
        source='Saldo'
        if value is None:
            value=pnl.get((wallet,mint))
            source='CG'
        wallets[wallet][mint]=dict(first=first,change=changes[mint].get(first-first%markets[mint]['step']),entry=first-start if start and first>=start else None,
            exit=exit_time-first if exit_time else None,usd=volume,buys=len(buys),
            share=100*volume/totals[mint] if totals[mint] else None,
            pnl=value,source=source if value is not None else None,rows=[r[:5] for r in rows])

    summary={}
    for wallet,positions_by_mint in wallets.items():
        items=list(positions_by_mint.values())
        volume=sum(p['usd'] for p in items)
        sizes=[p['usd']/p['buys'] for p in items]
        summary[wallet]=dict(n=len(items),usd=volume,typical=median(sizes),
            size=volume/sum(p['buys'] for p in items),provider=providers.get(wallet),
            entry=avg(p['entry'] for p in items),exit=avg(p['exit'] for p in items),
            share=avg(p['share'] for p in items),change=avg(p['change'] for p in items))
    # Kein Mindestvolumen. Nur Wallets mit mindestens drei Mints können drei Treffer haben.
    common=Counter()
    for addresses in buyers.values():
        common.update(combinations(sorted(w for w in addresses if len(wallets[w])>=3),2))
    peers=defaultdict(list)
    groups={}
    for (a,b),count in common.items():
        if count<3:
            continue
        shared=wallets[a].keys() & wallets[b].keys()
        lags=[wallets[b][m]['first']-wallets[a][m]['first'] for m in shared]
        score=count/(len(wallets[a])+len(wallets[b])-count)
        near=sum(abs(t)<=5 for t in lags)
        for w,other,direction in [(a,b,1),(b,a,-1)]:
            peers[w].append([other,count,near,round(score,5),median(lags)*direction])
        if score>=.5 or near>=3:
            groups[a,b]=shared
    for w in peers:
        peers[w].sort(key=lambda row:(row[1],row[2],row[3]),reverse=True)
    # Erweiterung um Adressen, die mindestens die Hälfte der gemeinsamen Coins mitkaufen.
    clusters=set()
    covered=set()
    for (a,b),shared in sorted(groups.items(),key=lambda item:-len(item[1])):
        if (a,b) in covered:
            continue
        members=[a,b]
        candidates=set(p[0] for p in peers[a]) & set(p[0] for p in peers[b])
        core=shared
        for c in sorted(candidates,key=lambda x:(-len(shared & wallets[x].keys()),x)):
            overlap=core & wallets[c].keys()
            if len(overlap)>=max(3,len(shared)*.5) and all(tuple(sorted([c,w])) in groups for w in members):
                members.append(c)
                core=overlap

        clusters.add(tuple(sorted(members)))
        covered.update(combinations(sorted(members),2))
    result=dict(markets=markets,positions=wallets,summary=summary,peers=peers,
                groups=sorted(clusters),count=len(trades),times=[min(r[2] for r in trades.values()),max(r[2] for r in trades.values())])
    if (CACHE/'baseline.json').exists():
        base=read(CACHE/'baseline.json')
        new=set(buyers)-set(base['mints'])
        seen=set().union(*(buyers[m] for m in new))
        matches=[]
        eligible=0
        for i,group in enumerate(base['groups'],1):
            if not set(group)<=seen:
                continue
            eligible+=1
            shared=sorted(new.intersection(*(wallets[w].keys() for w in group)))
            if shared:
                fast=sum(max(t)-min(t)<=5 for t in
                         ([wallets[w][m]['first'] for w in group] for m in shared))
                matches.append(dict(id=i,ws=group,ms=shared,fast=fast))
        result['test']=dict(new=sorted(new),fresh=sorted(seen-set(base['wallets'])),
            repeat=len(seen.intersection(base['wallets'])),groups=len(base['groups']),
            eligible=eligible,matches=matches)
        print('Neue Mints',len(new),'Neue Käufer',len(result['test']['fresh']),
              'Wiederkehrende Käufer',result['test']['repeat'],'Gruppen',eligible,len(matches))
    payload=json.dumps(result,separators=(',',':'),allow_nan=False).replace('<',r'\u003c')
    print(len(markets),'Mints',len(trades),'Trades',len(wallets),'Käufer',len(clusters),'Gruppen',
          sum(s['provider'] is not None for s in summary.values()),'PnL-Profile',flush=True)
    if (ROOT/'dashboard.template').exists():
        html=(ROOT/'dashboard.template').read_text().replace('CHART_LIB',(ROOT/'lightweight-charts.js').read_text())
        html=html.replace('APP_CODE',(ROOT/'dashboard.js').read_text()).replace('APP_DATA',payload)
        tmp=ROOT/'dashboard.tmp'
        tmp.write_text(html)
        tmp.replace(ROOT/'index.html')
    return result

if __name__=='__main__':
    build()
