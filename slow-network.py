import sys,asyncio,json
from playwright.async_api import async_playwright
URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8766/index.html'
PROFILES={'Slow 4G':(1.6e6/8,750e3/8,150),'Weak 3G':(400e3/8,400e3/8,400),'Good 4G':(9e6/8,4.5e6/8,60)}
async def once(ctx,label,cond):
    pg=await ctx.new_page();cdp=await ctx.new_cdp_session(pg)
    await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{'offline':False,'downloadThroughput':cond[0],'uploadThroughput':cond[1],'latency':cond[2]})
    t=await pg.evaluate("0");import time;s=time.time()
    await pg.goto(URL,wait_until='load',timeout=120000)
    await pg.wait_for_function("typeof go==='function'&&document.querySelector('#frame')",timeout=120000)
    d=time.time()-s;await pg.close();return round(d,1)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for name,cond in PROFILES.items():
            ctx=await b.new_context(viewport={'width':390,'height':844})
            cold=await once(ctx,name,cond);warm=await once(ctx,name,cond)
            print(f'{name:8s} first visit {cold:5.1f} s   repeat visit {warm:5.1f} s');await ctx.close()
        await b.close()
asyncio.run(main())
