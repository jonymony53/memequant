import time
from research import CACHE,fetch,save,parallel
def refresh():
    from dashboard import collect
    markets=collect()[0]
    missing=[m for m in markets if not (CACHE/f'supply_{m}.json').exists()]
    def batch(ms):
        for row in fetch('tokens/multi/'+','.join(ms)):
            a=row['attributes']
            if a['address'] not in ms: continue
            price=float(a.get('price_usd') or 0)
            cap=float(a.get('market_cap_usd') or 0)
            total=float(a.get('normalized_total_supply') or 0)
            circulating=cap/price if cap and price else None
            if circulating or total:
                save(CACHE/f"supply_{a['address']}.json",dict(supply=circulating or total,basis='Umlaufmenge aus MC / Preis' if circulating else 'Gesamtmenge (FDV)',asof=int(time.time())))
    parallel([missing[i:i+30] for i in range(0,len(missing),30)],batch)
if __name__=='__main__': refresh()
