"""Two-machine acceptance test. Teacher and four student contexts meet on public Render."""
import asyncio
import json
import math
import re
import os
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

SITE=os.getenv('QA_LOCAL_ORIGIN','https://evacuation-mission.onrender.com')
if SITE != 'https://evacuation-mission.onrender.com' and urlsplit(SITE).hostname != '127.0.0.1':
    raise ValueError('Use the official site or loopback for verification')
NAMES=['港灣測試一','港灣測試二','港灣測試三','港灣測試四']

async def wait(check,label,timeout=90):
    for _ in range(timeout*4):
        answer=check()
        if answer:
            return answer
        await asyncio.sleep(.25)
    raise AssertionError('Timeout waiting for '+label)

async def page_for(browser,role,touch=False):
    ctx=await browser.new_context(viewport={'width':390 if touch else 1024,'height':844 if touch else 700},
        ignore_https_errors=bool(os.getenv('BROWSER_PROXY')),has_touch=touch,reduced_motion='reduce')
    await ctx.add_init_script("localStorage.setItem('evac.low','1')")
    page=await ctx.new_page()
    data={'state':None,'errors':[]}
    def connect(ws):
        def receive(raw):
            m=json.loads(raw)
            if m['type']=='state':data['state']=m['state']
            if m['type']=='error':print(role,'server response for',m.get('op'),m.get('message'),flush=True)
        ws.on('framereceived',receive)
    page.on('websocket',connect)
    page.on('pageerror',lambda e:data['errors'].append(str(e)))
    page.on('crash',lambda:print(role,'renderer crashed',flush=True))
    page.on('requestfailed',lambda req:print(role,'request failed',urlsplit(req.url).path, str(req.failure)[:70],flush=True))
    await page.goto(SITE+'/'+role,wait_until='domcontentloaded',timeout=75000)
    await page.wait_for_function("typeof document.querySelector('#entryForm')?.onsubmit === 'function'", timeout=60000)
    return page,data

def team(rec):
    return rec['state']['players'] if rec['state'] else []

def player(rec,index):
    return next((p for p in team(rec) if p['name']==NAMES[index]),None)

async def host(browser):
    page,rec=await page_for(browser,'teacher')
    await page.locator('#secret').fill(os.environ['TEACHER_KEY'])
    await page.locator('#entryForm button').click()
    room=await wait(lambda:rec['state'] and rec['state']['code'],'room creation')
    assert len(room)==6 and room.isdecimal()
    print('QA_PUBLIC_ROOM='+room,flush=True)
    try:
        await wait(lambda:len(team(rec))==4,'remote four browser admissions',240)
        print('PUBLIC_BROWSER_HOST: four independent student browsers admitted',flush=True)
        await page.locator('[data-op=start]').click()
        await wait(lambda:rec['state']['status']=='playing','start')
        p=player(rec,0);await page.locator('[data-p="'+p['id']+'"]').click()
        await page.get_by_text('題庫與差異化教學',exact=True).click()
        await page.locator('#bank').select_option('Q01-1')
        await page.locator('[data-op=assign]').click()
        await wait(lambda:player(rec,0)['done']>=1,'remote correction')
        assert [a['ok'] for a in player(rec,0)['answers']]==[False,True]
        assert player(rec,0)['summary']['hints']==1
        x,z=player(rec,0)['x'],player(rec,0)['z']
        await page.locator('#item').select_option('bikeKey')
        await page.locator('[data-op=give]').click()
        await wait(lambda:player(rec,0)['vehicle']=='bike','remote bicycle')
        await wait(lambda:abs(player(rec,0)['x']-x)+abs(player(rec,0)['z']-z)>1,'remote movement')
        await page.locator('[data-op=pause]').click()
        await wait(lambda:rec['state']['status']=='paused','pause')
        await asyncio.sleep(5)
        await page.locator('[data-op=resume]').click()
        await page.locator('#switchView').click()
        await wait(lambda:player(rec,0)['request']=='請求隊友救援','remote controls and refresh')
        assert await page.locator('#watch').evaluate("c=>!!c.getContext('webgl2')")
        await page.get_by_text('天氣與道路',exact=True).click()
        if rec['state']['auto']:
            await page.locator('#auto').click()
            await wait(lambda: not rec['state']['auto'],'teacher controls events')
        await page.locator('#level').select_option('2')
        await page.locator('[data-op=difficulty]').click()
        await wait(lambda:player(rec,0)['level']==2,'individual advanced level')
        await page.locator('#phaseSelect').select_option('2')
        await page.locator('[data-op=phase]').click()
        await wait(lambda:rec['state']['stage']==2,'route phase')
        await page.locator('[data-op=safe]').click()
        await wait(lambda:player(rec,0)['x']==0 and player(rec,0)['z']==0,'arrival at central junction')
        if not rec['state']['closed']:
            await page.locator('#road').click()
        await wait(lambda:player(rec,0)['done']>=2 and not rec['state']['closed'],'student opened bridge')
        assert player(rec,0)['answers'][-1]['topic']=='繞行時間比較'
        print('PUBLIC_BROWSER_FIELD_HOST_OK: teacher closed the bridge; the live dispatch response reopened it',flush=True)
        await page.get_by_text('學習紀錄與房間管理',exact=True).click()
        async with page.expect_download() as result:
            await page.locator('[data-op=csv]').click()
        assert '學習紀錄' in (await result.value).suggested_filename
        assert not rec['errors'],rec['errors']
        print('PUBLIC_BROWSER_HOST_OK: room, assignment, wrong/correct answers, hint, vehicle, coordinates, pause, spectate and CSV',flush=True)
    finally:
        if team(rec):
            b=page.locator('[data-op=clear]')
            if not await b.is_visible():
                await page.get_by_text('學習紀錄與房間管理',exact=True).click()
            await b.click();await page.locator('#accept').click()
            await wait(lambda:len(team(rec))==0,'test cleanup',15)

async def students(browser,room):
    pupils=[]
    for i,name in enumerate(NAMES):
        page,rec=await page_for(browser,'student',i==3)
        await page.locator('#roomCode').fill(room);await page.locator('#nick').fill(name)
        await page.locator('#avatar').select_option(str(i))
        await page.locator('#entryForm button').click()
        await wait(lambda:player(rec,i),'student '+str(i+1)+' join')
        pupils.append((page,rec));print('PUBLIC_BROWSER_STUDENT_ADMITTED',i+1,flush=True)
    page,rec=pupils[0];peer=pupils[1][1]
    await wait(lambda:player(rec,0).get('task') and player(rec,0)['task']['id']=='Q01-1','teacher assignment')
    assert 'answer' not in player(rec,0)['task']
    await page.locator('#answer').fill('480');await page.locator('#answerForm button[type=submit]').click()
    await wait(lambda:player(rec,0)['task']['tries']==1,'wrong answer')
    await page.locator('[data-act=hint]').click();await page.locator('#drawerBody .hintbox').wait_for()
    await page.locator('#answer').fill('8');await page.locator('#answerForm button[type=submit]').click()
    await wait(lambda:player(rec,0)['done']==1,'correct answer')
    await page.locator('#backField').click()
    await wait(lambda:player(rec,0)['items'].get('bikeKey',0)>0,'teacher item')
    await page.locator('[data-panel=bag]').click();await page.locator('[data-item=bikeKey]').click()
    await wait(lambda:player(rec,0)['vehicle']=='bike','ride')
    await page.locator('#close').click()
    x,z=player(rec,0)['x'],player(rec,0)['z']
    await page.keyboard.down('ArrowRight')
    try: await wait(lambda:abs(player(peer,0)['x']-x)+abs(player(peer,0)['z']-z)>.35,'independent peer sees movement')
    finally:
        await asyncio.sleep(.35);await page.keyboard.up('ArrowRight')
    await wait(lambda:rec['state']['status']=='paused','class pause')
    await page.reload(wait_until='domcontentloaded')
    await page.locator('#stage').wait_for()
    await wait(lambda:rec['state']['status']=='playing','teacher resume')
    assert player(rec,0)['done']==1 and player(rec,0)['vehicle']=='bike'
    for view,_ in pupils:
        assert await view.locator('#world').evaluate("c=>!!c.getContext('webgl2')")
    touch,ts=pupils[3];joy=touch.locator('#joy');await joy.wait_for()
    box=await joy.bounding_box();jx,jy=box['x']+box['width']/2,box['y']+box['height']/2
    tx,tz=player(ts,3)['x'],player(ts,3)['z']
    cd=await touch.context.new_cdp_session(touch)
    await cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':jx,'y':jy}]})
    await cd.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':jx+26,'y':jy}]})
    try:await wait(lambda:abs(player(peer,3)['x']-tx)+abs(player(peer,3)['z']-tz)>.35,'remote touch movement')
    finally:await cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    assert not any(r['errors'] for _,r in pupils),[r['errors'] for _,r in pupils]
    await page.locator('[data-panel=team]').click();await page.locator('[data-act=support]').click()
    print('PUBLIC_BROWSER_STUDENTS_OK: four WebGL worlds, assignment, retry, hint, reward, synchronized movement, pause, refresh and touch joystick',flush=True)
    await wait(lambda:rec['state']['stage']==2 and rec['state']['closed'] and player(rec,0)['metres']==0,'central bridge closure')
    await page.locator('#close').click()
    await page.locator('button[aria-label="開啟戰術地圖"]').click()
    await page.locator('#dest').select_option('bridge')
    await page.locator('#close').click()
    await page.locator('#interact').click()
    await wait(lambda:player(rec,0).get('task') and player(rec,0)['task']['id'].startswith('FIELD-BRIDGE'),'current detour task')
    q=player(rec,0)['task']
    m=re.search(r'共 (\d+) 公尺.*路程是 (\d+) 公尺.*預估時速 ([0-9.]+) 公里',q['text'])
    assert m and 'answer' not in q
    detour,direct,kph=map(float,m.groups())
    seconds=math.ceil(detour*3.6/kph)-math.ceil(direct*3.6/kph)
    await page.locator('#answer').fill(str(seconds))
    await page.locator('#answerForm button[type=submit]').click()
    await wait(lambda:not peer['state']['closed'] and player(rec,0)['done']>=2,'bridge opens on a separate student screen')
    print('PUBLIC_BROWSER_FIELD_STUDENTS_OK: real distances calculated and open bridge synchronized',flush=True)
    await page.locator('#lobby').wait_for(timeout=60000)
    print('PUBLIC_BROWSER_CLEANUP_OK',flush=True)

async def main():
    async with async_playwright() as pw:
        kw=dict(headless=True,executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'])
        if os.getenv('BROWSER_PROXY'):kw['proxy']={'server':os.environ['BROWSER_PROXY']}
        browser=await pw.chromium.launch(**kw)
        try:
            if os.getenv('QA_PUBLIC_ROOM'):await students(browser,os.environ['QA_PUBLIC_ROOM'])
            else:await host(browser)
        finally:await browser.close()
asyncio.run(main())
