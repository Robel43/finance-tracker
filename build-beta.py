"""Builds the Beta site into dist/. Deploy it on a DIFFERENT origin from production."""
import json, pathlib, shutil
out = pathlib.Path('dist'); shutil.rmtree(out, ignore_errors=True); (out/'icons').mkdir(parents=True)
for f in ['index.html','app.js','lib.js','styles.css','PlusJakartaSans.ttf','OFL.txt','sw.js','manifest.webmanifest']: shutil.copy(f, out/f)
for n in ['192','512']: shutil.copy(f'beta-icons/{n}.png', out/f'icons/birrtrack-{n}-v2.png')
m = json.loads((out/'manifest.webmanifest').read_text())
m.update(name='BirrTrack Beta', short_name='BirrTrack Beta', id='/', start_url='./', scope='./')
for i in m['icons']: i['src'] = i['src'].replace('/finance-tracker/', './')
(out/'manifest.webmanifest').write_text(json.dumps(m, indent=2))
h = (out/'index.html').read_text().replace('<html lang="en">', '<html lang="en" data-channel="beta">')
h = h.replace('<title>BirrTrack</title>', '<title>BirrTrack Beta</title>').replace('content="BirrTrack"', 'content="BirrTrack Beta"')
(out/'index.html').write_text(h)
