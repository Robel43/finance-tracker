"""Builds the Beta site into dist/. Deploy it on a DIFFERENT origin from production."""
import json, pathlib, shutil, re
from html.parser import HTMLParser
from urllib.parse import urlsplit
out = pathlib.Path('dist'); shutil.rmtree(out, ignore_errors=True); (out/'icons').mkdir(parents=True)
for f in ['index.html','app.js','lib.js','styles.css','interaction-ui.css','PlusJakartaSans.ttf','OFL.txt','sw.js','manifest.webmanifest']: shutil.copy(f, out/f)
for n in ['192','512']: shutil.copy(f'beta-icons/{n}.png', out/f'icons/birrtrack-{n}-v2.png')
m = json.loads((out/'manifest.webmanifest').read_text())
m.update(name='BirrTrack Beta', short_name='BirrTrack Beta', id='/', start_url='./', scope='./')
for i in m['icons']: i['src'] = i['src'].replace('/finance-tracker/', './')
(out/'manifest.webmanifest').write_text(json.dumps(m, indent=2))
h = (out/'index.html').read_text().replace('<html lang="en">', '<html lang="en" data-channel="beta">')
h = h.replace('<title>BirrTrack</title>', '<title>BirrTrack Beta</title>').replace('content="BirrTrack"', 'content="BirrTrack Beta"')
(out/'index.html').write_text(h)

# A missing asset on Pages can return index.html with HTTP 200. Check the
# actual output directory rather than relying on that response status.
class AssetLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'link' and a.get('href'):
            self.paths.append(a['href'])
        if tag == 'script' and a.get('src'):
            self.paths.append(a['src'])

links = AssetLinks()
links.feed((out/'index.html').read_text())
sw = (out/'sw.js').read_text()
assets = re.search(r'const ASSETS = \[([\s\S]*?)\];', sw)
if not assets:
    raise RuntimeError('Cannot validate service-worker offline assets')
offline = re.findall(r"'([^']+)'", assets.group(1))
# Static imports must use the same revision as the app entry point. Otherwise
# an earlier service worker can serve a cached library with missing exports.
app_source = (out/'app.js').read_text()
imports = re.findall(r"""from\s+['"](\./[^'"]+\.js(?:\?[^'"]*)?)['"]""", app_source)
app_ref = next(ref for ref in links.paths if urlsplit(ref).path == 'app.js')
for ref in imports:
    if not urlsplit(ref).query or urlsplit(ref).query != urlsplit(app_ref).query or ref not in offline:
        raise RuntimeError(f'Unversioned or uncached shared module: {ref}')
if not imports:
    raise RuntimeError('Could not validate static app imports')
for ref in links.paths + offline + imports + [i['src'] for i in m['icons']] :
    url = urlsplit(ref)
    if url.scheme or url.netloc:
        continue
    path = url.path.lstrip('/') or 'index.html'
    asset = out / path
    if asset.is_dir():
        asset = asset / 'index.html'
    if not asset.is_file() or not asset.stat().st_size:
        raise RuntimeError(f'Missing Beta build asset: {ref}')
for ref in links.paths:
    if urlsplit(ref).path.endswith(('.css', '.js')) and ref not in [x.removeprefix('./') for x in offline]:
        raise RuntimeError(f'Versioned asset missing from offline cache: {ref}')
print('Beta asset validation passed.')
