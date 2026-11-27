from pathlib import Path
root=Path(__file__).parent
(root/'dist').mkdir(exist_ok=True)
script='\n'.join((root/name).read_text() for name in ['core.js','workbook-template.js','export.js','app.js'])
# Prevent embedded template values ever terminating the containing script.
script=script.replace('</script','<\\/script')
(root/'dist'/'index.html').write_text((root/'page.html').read_text().replace('/* APP_SCRIPT */',script))
print('Built standalone dist/index.html')
