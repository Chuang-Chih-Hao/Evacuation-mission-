"""Run against a dedicated test room. Requires Chromium and Python Playwright."""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = os.environ.get('GAME_URL', 'http://127.0.0.1:3917').rstrip('/')
SECRET = os.environ['TEACHER_KEY']
SHOTS = os.environ.get('SCREENSHOTS')

async def until(check, label, seconds=40):
    for _ in range(seconds * 5):
        if check():
            return
        await asyncio.sleep(.2)
    raise AssertionError(label)

async def main():
    async with async_playwright() as pw:
        args = ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage']
        kwargs = dict(headless=True, executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'), args=args)
        if os.getenv('BROWSER_PROXY'):
            kwargs['proxy'] = {'server': os.environ['BROWSER_PROXY'], 'bypass': 'localhost,127.0.0.1'}
        browser = await pw.chromium.launch(**kwargs)
        sessions, errors = [], []
        async def client(role, index, viewport):
            context = await browser.new_context(viewport=viewport, ignore_https_errors=bool(os.getenv('BROWSER_PROXY')), reduced_motion='reduce', has_touch=role=='student' and index==3)
            page = await context.new_page()
            rec = {'state': None, 'events': [], 'role': role}
            def listen(ws):
                def frame(raw):
                    msg = json.loads(raw)
                    if msg['type'] == 'state':
                        rec['state'] = msg['state']
                    elif msg['type'] not in ('bank','motion'):
                        rec['events'].append(msg['type'])
                ws.on('framereceived', frame)
            page.on('websocket', listen)
            page.on('pageerror', lambda e: errors.append(str(e)))
            await page.goto(BASE + '/' + role, wait_until='domcontentloaded', timeout=90000)
            sessions.append(context)
            return page, rec
        teacher, seen = await client('teacher', 0, {'width': 1366, 'height': 768})
        await teacher.locator('#secret').fill(SECRET)
        await teacher.locator('#entryForm button').click()
        await teacher.locator('#code').wait_for(timeout=60000)
        await until(lambda: seen['state'] and len(seen['state']['code'])==6,'teacher room initialized')
        code = seen['state']['code']
        assert code.isdecimal() and len(code)==6
        print('Verified teacher admission and six-digit room code',flush=True)
        try:
            await classroom(browser,teacher,seen,code,client,errors)
        finally:
            if not teacher.is_closed() and seen['state'] and seen['state']['players']:
                try:
                    clear=teacher.locator('[data-op=clear]')
                    if not await clear.is_visible():
                        await teacher.get_by_text('學習紀錄與房間管理',exact=True).click(timeout=5000)
                    await clear.click(timeout=5000)
                    await teacher.locator('#accept').click(timeout=5000)
                    await until(lambda:not seen['state']['players'],'test-room cleanup',5)
                except Exception:
                    print('Could not confirm test-room cleanup',flush=True)
            await browser.close()

async def classroom(browser,teacher,seen,code,client,errors):
        async def join(i):
            p, rec = await client('student', i, {'width': 860, 'height': 540})
            await p.locator('#roomCode').fill(code)
            await p.locator('#nick').fill('測試隊員'+str(i+1))
            await p.locator('#avatar').select_option(str(i))
            await p.locator('#entryForm button').click()
            try:
                await p.locator('#stage').wait_for(timeout=80000)
            except Exception:
                detail=await p.locator('#loginMsg').text_content(timeout=3000)
                print('Admission diagnostic',i+1,rec['events'],detail,'roster size',len(seen['state']['players']),'page errors',errors[-3:],flush=True)
                raise
            print('Browser admitted student',i+1,flush=True)
            return p, rec
        pupils = []
        for i in range(4):
            pupils.append(await join(i))
        await until(lambda: seen['state'] and len(seen['state']['players'])==4,'four players')
        fifth, _ = await client('student', 4, {'width': 390,'height': 844})
        await fifth.locator('#roomCode').fill(code)
        await fifth.locator('#nick').fill('第五位')
        await fifth.locator('#entryForm button').click()
        await fifth.get_by_text('房間已有四名隊員',exact=True).first.wait_for()
        await fifth.context.close()
        print('PASS: one teacher and four isolated browsers, fifth rejected',flush=True)
        await teacher.locator('[data-op=start]').click()
        await until(lambda: seen['state']['status']=='playing','start')
        page, one = pupils[0]
        p = next(v for v in seen['state']['players'] if v['name']=='測試隊員1')
        def current():
            return next(v for v in seen['state']['players'] if v['id']==p['id'])
        await teacher.locator('[data-p="'+p['id']+'"]').click()
        await page.locator('#interact').click()
        await page.locator('#answerForm').wait_for()
        await until(lambda: current()['task'] is not None,'teacher sees question')
        q = current()['task']
        own = next(v for v in one['state']['players'] if v['id']==p['id'])
        assert 'answer' not in own['task']
        await page.locator('#answer').fill('99999')
        await page.locator('#answerForm button[type=submit]').click()
        await until(lambda: len(current()['answers'])>0,'wrong answer observed')
        await page.locator('[data-act=hint]').click()
        await until(lambda: current()['task']['hints']>0,'hint observed')
        await page.locator('#drawerBody .hintbox').wait_for()
        await page.locator('#answer').fill(str(q['answer']))
        await page.locator('#answerForm button[type=submit]').click()
        await until(lambda: current()['done']==1,'correct and reward observed')
        await page.locator('#backField').click()
        await teacher.locator('#item').select_option('bikeKey')
        before=current()['items'].get('bikeKey',0)
        await teacher.locator('[data-op=give]').click()
        await until(lambda: current()['items'].get('bikeKey',0)==before+1,'gift')
        await page.locator('[data-panel=bag]').click()
        await page.locator('[data-item=bikeKey]').click()
        await until(lambda: current()['vehicle']=='bike','bicycle use')
        await page.locator('#close').click()
        x,z=current()['x'],current()['z']
        await page.keyboard.down('ArrowRight')
        try:
            await until(lambda: abs(current()['x']-x)+abs(current()['z']-z)>1,'movement')
        finally:
            await page.keyboard.up('ArrowRight')
        await until(lambda: any(abs(v['x']-x)+abs(v['z']-z)>1 for v in pupils[1][1]['state']['players'] if v['id']==p['id']),'peer sync')
        await teacher.locator('[data-op=pause]').click()
        await until(lambda: one['state']['status']=='paused','class pause')
        elapsed=one['state']['elapsed']
        await asyncio.sleep(.8)
        assert one['state']['elapsed']==elapsed
        await page.reload(wait_until='domcontentloaded')
        await page.locator('#stage').wait_for()
        await until(lambda: current()['online'],'reconnect')
        assert current()['done']==1 and current()['vehicle']=='bike' and len(seen['state']['players'])==4
        print('PASS: tasks, retries, hints, server rewards, movement, pause, reconnect',flush=True)
        await teacher.locator('[data-op=resume]').click()
        touch,touch_state=pupils[3]
        await touch.set_viewport_size({'width':390,'height':844})
        await touch.locator('#joy').wait_for()
        touch_id=next(x['id'] for x in seen['state']['players'] if x['name']=='測試隊員4')
        def touch_player():
            return next(x for x in seen['state']['players'] if x['id']==touch_id)
        tx,tz=touch_player()['x'],touch_player()['z']
        pad=await touch.locator('#joy').bounding_box()
        x,y=pad['x']+pad['width']/2,pad['y']+pad['height']/2
        cdp=await touch.context.new_cdp_session(touch)
        await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        await cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+25,'y':y}]})
        try:
            await until(lambda: abs(touch_player()['x']-tx)+abs(touch_player()['z']-tz)>.25,'touch joystick movement')
        finally:
            await cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        await teacher.locator('#switchView').click()
        await teacher.locator('#watch').wait_for()
        assert await teacher.locator('#watch[data-renderer=cpu]').evaluate("c=>!!c.getContext('2d')")
        assert await page.locator('#world[data-renderer=cpu]').evaluate("c=>!!c.getContext('2d')")
        await teacher.locator('#game [data-quality]').select_option('low')
        await teacher.locator('#watch[data-renderer=low]').wait_for()
        await page.locator('#settings').click()
        await page.locator('#game [data-quality]').select_option('standard')
        await page.locator('#world[data-renderer=standard]').wait_for()
        await page.locator('#close').click()
        assert await teacher.locator('#watch').evaluate("c=>!!c.getContext('webgl2')")
        assert await page.locator('#world').evaluate("c=>!!c.getContext('webgl2')")
        if SHOTS:
            Path(SHOTS).mkdir(parents=True,exist_ok=True)
            await page.screenshot(path=SHOTS+'/field.png')
            await teacher.screenshot(path=SHOTS+'/teacher.png')
        for w,h in [(1920,1080),(1366,768),(1280,720),(1024,768),(768,1024),(390,844),(844,390)]:
            await page.set_viewport_size({'width':w,'height':h})
            await page.wait_for_timeout(140)
            assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth+2")
            assert await page.locator('#interact').is_visible()
            bounds=await page.locator('#interact').bounding_box()
            assert bounds['x']>=0 and bounds['y']+bounds['height']<=h+1
        await teacher.set_viewport_size({'width':390,'height':844})
        assert await teacher.evaluate("document.documentElement.scrollWidth <= innerWidth+2")
        await teacher.set_viewport_size({'width':1366,'height':768})
        await teacher.locator('#switchView').click()
        # A teacher publishes once for everyone. The student sees only the active radio report.
        assert not await page.locator('#ev, [data-op=event], [data-act=dispatch], #dest').count()
        await touch.locator('[data-panel=team]').click()
        assert not await touch.locator('[data-act=dispatch]').count()
        await touch.locator('#close').click()
        for kind in ('rain','bridge','delay','supply','fault','npc','storm'):
            await teacher.locator('#ev').select_option(kind)
            await teacher.locator('[data-op=event]').click()
            await until(lambda:(one['state'].get('incident') or {}).get('kind')==kind,'radio broadcast '+kind)
            brief = one['state']['incident']
            await expect(page.locator('#interact')).to_have_text('回報事件 E')
            assert brief['impact'] in await page.locator('#instruction').inner_text()
            if kind == 'bridge':
                await page.reload(wait_until='domcontentloaded')
                await expect(page.locator('#interact')).to_have_text('回報事件 E')
            await page.locator('#interact').click()
            await page.locator('#answerForm').wait_for()
            await until(lambda: (current().get('task') or {}).get('incidentId')==brief['id'],'teacher sees report')
            assert brief['purpose'] in await page.locator('.task-purpose').text_content()
            assert brief['reward'] in await page.locator('.task-purpose').text_content()
            task=current()['task']
            if kind == 'rain':
                await page.locator('#answer').fill('99999')
                await page.locator('#answerForm button[type=submit]').click()
                await until(lambda:current()['task']['tries']==1,'radio retry')
            await page.locator('#answer').fill(str(task['answer']))
            await page.locator('#answerForm button[type=submit]').click()
            await until(lambda:current()['reportDone'],'accepted event '+kind)
            await page.locator('#backField').wait_for()
            assert brief['next'] in await page.locator('#drawerBody').inner_text()
            await expect(teacher.locator('#eventStatus')).to_contain_text('1／4')
            await page.locator('#backField').click()
        print('PASS: teacher-only selection, all seven radio missions, retry, reconnect, rewards and teacher progress',flush=True)
        await teacher.get_by_text('學習紀錄與房間管理',exact=True).click()
        async with teacher.expect_download() as dl:
            await teacher.locator('[data-op=csv]').click()
        downloaded=await dl.value
        assert '學習紀錄' in downloaded.suggested_filename
        await teacher.locator('[data-op=clear]').click()
        await teacher.locator('#accept').click()
        await until(lambda: not seen['state']['players'],'clear')
        assert not errors,errors
        print('PASS: 3D WebGL, teacher spectating, seven viewports, touch joystick, CSV export, clear',flush=True)
asyncio.run(main())
