"""Check the painted title against the preview at common classroom viewport sizes."""
import asyncio
import os
from playwright.async_api import async_playwright

VIEWPORTS = [
    (1852, 892), (1920, 1080), (2560, 1440), (1366, 768), (1280, 720),
    (1024, 768), (833, 900), (832, 900), (768, 1024), (844, 390),
    (390, 844), (320, 568),
]

MEASURE = """() => {
    const title = document.querySelector('.intro .eng');
    const preview = document.querySelector('.islandPreview').getBoundingClientRect();
    const column = title.getBoundingClientRect();
    const lines = [...title.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
        .map(n => {
            const range = document.createRange();
            range.selectNodeContents(n);
            return range.getBoundingClientRect();
        });
    const beside = preview.left >= column.right;
    const gap = beside ? preview.left - Math.max(...lines.map(r => r.right))
        : preview.top - document.querySelector('.intro').getBoundingClientRect().bottom;
    return {
        gap, lineOverflow: Math.max(...lines.map(r => r.right - column.right)),
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        visible: lines.length === 2 && lines.every(r => r.width > 0)
            && preview.width > 0 && preview.height > 0,
    };
}"""

async def run():
    async with async_playwright() as pw:
        options = {'args': ['--enable-unsafe-swiftshader', '--use-angle=swiftshader',
                            '--no-sandbox', '--disable-dev-shm-usage']}
        if os.getenv('CHROMIUM_PATH'):
            options['executable_path'] = os.environ['CHROMIUM_PATH']
        if os.getenv('BROWSER_PROXY'):
            options['proxy'] = {'server': os.environ['BROWSER_PROXY']}
        browser = await pw.chromium.launch(**options)
        try:
            page = await browser.new_page(reduced_motion='reduce')
            await page.goto(os.getenv('GAME_URL', 'http://127.0.0.1:3917'),
                            wait_until='domcontentloaded')
            await page.evaluate('document.fonts.ready')
            failures = []
            for w, h in VIEWPORTS:
                await page.set_viewport_size({'width': w, 'height': h})
                for fallback in ('', 'system-ui, sans-serif'):
                    await page.locator('.intro .eng').evaluate(
                        '(el, family) => el.style.fontFamily = family', fallback)
                    metrics = await page.evaluate(MEASURE)
                    if (not metrics['visible'] or metrics['gap'] < 12
                            or metrics['lineOverflow'] > 1 or metrics['pageOverflow'] > 1):
                        failures.append((w, h, fallback or 'default', metrics))
            assert not failures, failures
            print(f'PASS: {len(VIEWPORTS)} viewports, two title fonts, clearance and overflow')
        finally:
            await browser.close()

if __name__ == '__main__':
    asyncio.run(run())
