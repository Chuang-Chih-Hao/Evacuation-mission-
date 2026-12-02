"""Play one student through a normal rescue via the virtual joystick and the teacher console."""
import asyncio
import getpass
import json
import math
import os
from time import monotonic

from playwright.async_api import async_playwright, expect

SITE = os.getenv('GAME_URL', 'http://127.0.0.1:3917').rstrip('/')


async def until(predicate, label, timeout=30):
    deadline = monotonic() + timeout
    while not predicate():
        if monotonic() >= deadline:
            raise AssertionError('Timeout waiting for ' + label)
        await asyncio.sleep(0.15)


async def walk(page, state, station_id, yaw):
    player = state['teacher']['players'][0]
    route = await page.evaluate("""async ({x,z,id}) => {
        const {route, st} = await import('/js/world.js');
        return route({x,z}, st(id), false).points.slice(1);
    }""", {'x': player['x'], 'z': player['z'], 'id': station_id})
    box = await page.locator('#joy').bounding_box()
    assert box, 'Virtual joystick should be visible'
    cx, cy = box['x'] + box['width']/2, box['y'] + box['height']/2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    try:
        for point in route:
            start = monotonic()
            while True:
                player = state['teacher']['players'][0]
                dx, dz = point['x'] - player['x'], point['z'] - player['z']
                distance = math.hypot(dx, dz)
                if distance < 1.35:
                    break
                if monotonic() - start > 95:
                    raise AssertionError(f'Joystick did not reach {station_id}: {point}, at {player["x"]}, {player["z"]}')
                h = (dx*math.cos(yaw) - dz*math.sin(yaw)) / distance
                v = (dx*math.sin(yaw) + dz*math.cos(yaw)) / distance
                await page.mouse.move(cx + h*30, cy + v*30)
                await asyncio.sleep(0.18)
    finally:
        await page.mouse.up()
    await page.locator('#interact').click()


async def submit(page, state):
    await page.locator('#answerForm').wait_for()
    await until(lambda: state['teacher']['players'][0]['task'], 'task delivered')
    task = state['teacher']['players'][0]['task']
    await expect(page.locator('#drawerBody .question')).to_have_text(task['text'])
    if task.get('options'):
        await page.locator(f'[data-choice="{task["answer"]}"]').click()
    else:
        await page.locator('#answer').fill(str(task['answer']))
    await page.locator('#answerForm button[type=submit]').click()
    await until(lambda: (state['teacher']['players'][0]['task'] or {}).get('qid') != task['qid'], 'answer accepted')


async def classroom(browser, key):
    state = {}
    async def enter(role, touch=False):
        context = await browser.new_context(viewport={'width': 900, 'height': 680},
                                            reduced_motion='reduce', has_touch=touch)
        await context.add_init_script("localStorage.setItem('evac.low','1')")
        page = await context.new_page()
        def frame(raw):
            message = json.loads(raw)
            if message['type'] == 'state':
                state[role] = message['state']
        page.on('websocket', lambda ws: ws.on('framereceived', frame))
        await page.goto(SITE + '/' + role, wait_until='domcontentloaded', timeout=90000)
        return page

    host = await enter('teacher')
    await host.locator('#secret').fill(key)
    await host.locator('#entryForm button').click()
    await until(lambda: state.get('teacher'), 'teacher room', 60)
    await expect(host.locator('[data-op=start]')).to_be_disabled()
    student = await enter('student', touch=True)
    try:
        await student.locator('#roomCode').fill(state['teacher']['code'])
        await student.locator('#nick').fill('單人驗收')
        await student.locator('#entryForm button').click()
        await student.locator('#stage').wait_for(timeout=90000)
        await until(lambda: len(state['teacher']['players']) == 1, 'teacher sees the solo student')
        origin = state['teacher']['players'][0]
        yaw = math.atan2(origin['x'], origin['z'])
        await host.locator('[data-op=start]').click()
        await until(lambda: state['student']['status'] == 'playing', 'single-student start')
        await student.locator('[data-panel=team]').click()
        await expect(student.locator('#drawerBody')).to_contain_text('單人任務')
        assert not await student.locator('#trade').count()
        await student.locator('#close').click()
        await host.get_by_text('天氣與道路', exact=True).click()
        if state['teacher']['auto']:
            await host.locator('#auto').click()
            await until(lambda: not state['teacher']['auto'], 'controlled weather')
        async def phase(number):
            await host.locator('#phaseSelect').select_option(str(number))
            await host.locator('[data-op=phase]').click()
            await until(lambda: state['student']['stage'] == number, 'phase change')
        await phase(4)
        for station in ['rescue', 'npc']:
            await walk(student, state, station, yaw)
            await submit(student, state)
            await student.locator('#backField').click()
            print('PASS: ' + station, flush=True)
        await walk(student, state, 'base', yaw)
        await until(lambda: state['teacher']['rescues'] == 1, 'resident home')
        await phase(5)
        await student.locator('#interact').click()
        await submit(student, state)
        await submit(student, state)
        await student.locator('#backField').click()
        await student.locator('[data-panel=team]').click()
        await student.locator('[data-act=dispatch]').click()
        await until(lambda: state['teacher']['status'] == 'ended', 'airlift')
        assert len(state['teacher']['players']) == 1
        assert state['teacher']['players'][0]['evacuated']
        print('PASS: one teacher and one student, solo controls, physical rescue, two final decisions, airlift and results', flush=True)
    finally:
        await host.get_by_text('學習紀錄與房間管理', exact=True).click()
        await host.locator('[data-op=clear]').click()
        await host.locator('#accept').click()
        await until(lambda: not state['teacher']['players'], 'clean test roster')


async def run(key):
    async with async_playwright() as pw:
        options = {'args': ['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']}
        if os.getenv('CHROMIUM_PATH'):
            options['executable_path'] = os.environ['CHROMIUM_PATH']
        if os.getenv('BROWSER_PROXY'):
            options['proxy'] = {'server': os.environ['BROWSER_PROXY']}
        browser = await pw.chromium.launch(**options)
        try:
            await classroom(browser, key)
        finally:
            await browser.close()

if __name__ == '__main__':
    asyncio.run(run(os.getenv('TEACHER_KEY') or getpass.getpass('Teacher credential: ')))
