// Bundles standalone offline RoTax 2027 Pro HTML + live-formula .xlsx template + ZIP + cover PNGs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildRoTaxXlsx } from '../src/xlsx-writer.js';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

// 1. Build standalone single-file offline HTML (Pro pre-unlocked)
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const taxEngine = fs.readFileSync(path.join(root, 'src/tax-engine.js'), 'utf8')
  .replace(/^export\s+/gm, '');
const xlsxWriter = fs.readFileSync(path.join(root, 'src/xlsx-writer.js'), 'utf8')
  .replace(/^import\s+.*$/gm, '')
  .replace(/^export\s+/gm, '');
const pdfRenderer = fs.readFileSync(path.join(root, 'src/pdf-renderer.js'), 'utf8')
  .replace(/^import\s+.*$/gm, '')
  .replace(/^export\s+/gm, '');
const licenseJs = fs.readFileSync(path.join(root, 'src/license.js'), 'utf8')
  .replace(/^export\s+/gm, '');
const appJs = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8')
  .replace(/^import\s+.*$/gm, '');

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="./styles.css" />', `<style>\n${css}\n</style>`);
html = html.replace(
  '<script type="module" src="./src/app.js"></script>',
  `<script>\nwindow.__ROTAX_OFFLINE_PRO__ = true;\n${taxEngine}\n${xlsxWriter}\n${pdfRenderer}\n${licenseJs}\n${appJs}\n</script>`
);

const offlineHtmlPath = path.join(dist, 'RoTax-2027-Pro-Offline.html');
fs.writeFileSync(offlineHtmlPath, html, 'utf8');

// 2. Build pre-generated live-formula Excel workbook (€5,000/mo default, editable B2!)
const xlsxPath = path.join(dist, 'RoTax-2027-Template-Formule-Live.xlsx');
fs.writeFileSync(
  xlsxPath,
  buildRoTaxXlsx({
    monthlyRevenue: 5000,
    currency: 'EUR',
    fxRate: 5.0,
    monthlyExpensesRon: 1000,
    pfaAccountingMonthly: 150,
    srlAccountingMonthly: 500,
  })
);

// 3. Build README.txt for buyer ZIP
const readmeTxt = `RoTax 2027 Pro — Simulator Fiscal Romania 2027 (PFA vs SRL Micro vs Profit vs CIM)
================================================================================

Ce contine pachetul:
1. RoTax-2027-Template-Formule-Live.xlsx
   - Deschide direct in Microsoft Excel, LibreOffice Calc sau Google Sheets.
   - Modifica venitul lunar (celula B2 din foaia "Input"), cursul EUR/RON (B3) sau cheltuielile (B6)
     si toate calculele din "Comparatie_2027" se recalculeaza automat prin formule live.
   - Include 5 foi: Input, Comparatie_2027, Delta_2026_2027, Praguri_BreakEven, Calendar_ANAF_2027.

2. RoTax-2027-Pro-Offline.html
   - Dublu-click pentru a deschide aplicatia completa 100% offline in orice browser (Chrome, Firefox, Safari, Edge).
   - Versiunea Pro este deja activata (export Excel nelimitat + Raport PDF Contabil + grafic Break-Even).

3. Versiunea online (cu cheia ta de licenta Gumroad):
   - https://p-valentin.github.io/rotax-2027/

Notificare: Utilitar cu scop informativ bazat pe Codul Fiscal 2026-2027. Confirmati incadrarea finala cu un contabil CECCAR.
`;
const readmePath = path.join(dist, 'CITESTE-MA.txt');
fs.writeFileSync(readmePath, readmeTxt, 'utf8');

// 4. Zip them + generate Gumroad cover.png (1280x720) and thumbnail.png (600x600) using Python PIL
execFileSync('python3', [
  '-c',
  `
import zipfile, os
from PIL import Image, ImageDraw, ImageFont

dist = ${JSON.stringify(dist)}
zip_path = os.path.join(dist, 'RoTax-2027-Pro-v1.0.zip')
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for fn in ['RoTax-2027-Template-Formule-Live.xlsx', 'RoTax-2027-Pro-Offline.html', 'CITESTE-MA.txt']:
        z.write(os.path.join(dist, fn), fn)

def get_font(size, bold=False):
    candidates = [
        '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/TTF/DejaVuSans.ttf',
        '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/noto/NotoSans-Bold.ttf' if bold else '/usr/share/fonts/noto/NotoSans-Regular.ttf',
    ]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

# Cover 1280x720
img = Image.new('RGB', (1280, 720), '#0f172a')
d = ImageDraw.Draw(img)
d.rounded_rectangle([48, 48, 1232, 672], radius=24, fill='#111c33', outline='#10b981', width=3)
d.rounded_rectangle([84, 86, 360, 134], radius=12, fill='#064e3b')
d.text((104, 98), 'ACTUALIZAT COD FISCAL 2027', fill='#34d399', font=get_font(17, True))
d.text((84, 165), 'RoTax 2027 Pro', fill='#ffffff', font=get_font(68, True))
d.text((84, 255), 'PFA vs SRL Micro (1%) vs SRL Profit (16%) vs CIM', fill='#34d399', font=get_font(34, True))
d.text((84, 325), '• Salariu minim 4.325 lei  •  Dividende 16%  •  Plafon Micro 100.000 EUR', fill='#cbd5e1', font=get_font(23, False))
d.text((84, 370), '• Excel (.xlsx) 5 foi cu FORMULE LIVE + Calendar Plati ANAF 2027', fill='#cbd5e1', font=get_font(23, False))
d.text((84, 415), '• Aplicatie HTML 100% offline + Raport PDF pregatit pentru contabil', fill='#cbd5e1', font=get_font(23, False))
# Cards preview strip
boxes = [
    ('PFA Sistem Real', 'CASS max 72 SM', '#10b981'),
    ('SRL Micro 1%', 'Plafon 100k EUR', '#f59e0b'),
    ('SRL Profit 16%', '0 sau 1 salariat', '#6366f1'),
    ('Excel Live + PDF', '€12 O singura data', '#38bdf8'),
]
for i, (t1, t2, col) in enumerate(boxes):
    x0 = 84 + i * 282
    d.rounded_rectangle([x0, 500, x0 + 262, 620], radius=14, fill='#0f172a', outline=col, width=2)
    d.text((x0 + 18, 524), t1, fill='#ffffff', font=get_font(21, True))
    d.text((x0 + 18, 566), t2, fill=col, font=get_font(18, False))
img.save(os.path.join(dist, 'cover.png'))

# Thumbnail 600x600
th = Image.new('RGB', (600, 600), '#0f172a')
td = ImageDraw.Draw(th)
td.rounded_rectangle([24, 24, 576, 576], radius=24, fill='#111c33', outline='#10b981', width=4)
td.rounded_rectangle([54, 56, 234, 102], radius=10, fill='#064e3b')
td.text((70, 68), 'ROMANIA 2027', fill='#34d399', font=get_font(19, True))
td.text((54, 130), 'RoTax', fill='#ffffff', font=get_font(82, True))
td.text((54, 224), '2027 Pro', fill='#34d399', font=get_font(72, True))
td.text((54, 330), 'PFA vs SRL Micro', fill='#e2e8f0', font=get_font(32, True))
td.text((54, 376), 'vs Profit vs CIM', fill='#94a3b8', font=get_font(30, False))
td.rounded_rectangle([54, 456, 546, 536], radius=14, fill='#059669')
td.text((82, 480), 'Excel Formule Live + PDF · 100% Offline', fill='#ffffff', font=get_font(22, True))
th.save(os.path.join(dist, 'thumbnail.png'))
print('Bundle + cover + thumbnail created!')
`,
]);
