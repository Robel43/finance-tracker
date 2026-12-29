"""Builds Beta (dist/) or the GitHub Pages production project (dist-production/)."""
import json, pathlib, shutil, re, sys
from html.parser import HTMLParser
from urllib.parse import urlsplit
production = '--production' in sys.argv
out = pathlib.Path('dist-production' if production else 'dist')
shutil.rmtree(out, ignore_errors=True)
(out/'icons').mkdir(parents=True)
for f in ['app.js','lib.js','styles.css','interaction-ui.css','PlusJakartaSans.ttf','OFL.txt','manifest.webmanifest']:
    shutil.copy(f, out/f)
for f in ['index.html','sw.js']:
    shutil.copy(pathlib.Path('build-source')/f, out/f)
for n in ['192','512']:
    name=f'birrtrack-{n}-v2.png'
    shutil.copy(pathlib.Path('icons')/name if production else pathlib.Path('beta-icons')/f'{n}.png', out/'icons'/name)
m=json.loads((out/'manifest.webmanifest').read_text())
if production:
    # Keep the installed PWA's original identity, project path and production icons.
    assert m['id']==m['start_url']==m['scope']=='/finance-tracker/'
else:
    m.update(name='BirrTrack Beta', short_name='BirrTrack Beta', id='/', start_url='./', scope='./')
    for i in m['icons']: i['src']=i['src'].replace('/finance-tracker/', './')
(out/'manifest.webmanifest').write_text(json.dumps(m,indent=2))
h=(out/'index.html').read_text()
if not production:
    h=h.replace('<html lang="en">','<html lang="en" data-channel="beta">').replace('<title>BirrTrack</title>','<title>BirrTrack Beta</title>').replace('content="BirrTrack"','content="BirrTrack Beta"')
# Query-string cache busting alone is not enough when a CDN ignores query
# parameters or serves an old response. Publish a physically new filename
# for every revisioned asset and keep matching module references together.
rev = re.search(r'app\.js\?v=([A-Za-z0-9.-]+)"', h).group(1)
renames = {f'{base}.{ext}?v={rev}':f'{base}.{rev}.{ext}' for base,ext in [
    ('app','js'),('lib','js'),('styles','css'),('interaction-ui','css')]}
sw_text = (out/'sw.js').read_text()
app_text = (out/'app.js').read_text()
for old,new in renames.items():
    h=h.replace(old,new)
    sw_text=sw_text.replace(old,new)
    app_text=app_text.replace(old,new)
    if old.startswith('app.'):
        continue
    shutil.copy(out/old.split('?')[0],out/new)
(out/renames[f'app.js?v={rev}']).write_text(app_text)
(out/'sw.js').write_text(sw_text)
(out/'index.html').write_text(h)
# Do not make the HTML shell or update worker immutable.
(out/'_headers').write_text('/\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n/sw.js\n  Cache-Control: no-cache\n/app.js\n  Cache-Control: no-cache\n/lib.js\n  Cache-Control: no-cache\n' + ''.join('/'+name+'\n  Cache-Control: public, max-age=31536000, immutable\n' for name in renames.values()))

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
app_source = (out/renames[f'app.js?v={rev}']).read_text()
imports = re.findall(r"""from\s+['"](\./[^'"]+\.js(?:\?[^'"]*)?)['"]""", app_source)
app_ref = next(ref for ref in links.paths if urlsplit(ref).path == renames[f'app.js?v={rev}'])
for ref in imports:
    if ref != './'+renames[f'lib.js?v={rev}'] or ref not in offline:
        raise RuntimeError(f'Unversioned or uncached shared module: {ref}')
if not imports:
    raise RuntimeError('Could not validate static app imports')
for ref in links.paths + offline + imports + [i['src'] for i in m['icons']] :
    url = urlsplit(ref)
    if url.scheme or url.netloc:
        continue
    path = url.path.removeprefix('/finance-tracker/').lstrip('/') or 'index.html' if production else url.path.lstrip('/') or 'index.html'
    asset = out / path
    if asset.is_dir():
        asset = asset / 'index.html'
    if not asset.is_file() or not asset.stat().st_size:
        raise RuntimeError(f'Missing build asset: {ref}')
for ref in links.paths:
    if urlsplit(ref).path.endswith(('.css', '.js')) and ref not in [x.removeprefix('./') for x in offline]:
        raise RuntimeError(f'Versioned asset missing from offline cache: {ref}')
print(('Production' if production else 'Beta')+' asset validation passed.')
