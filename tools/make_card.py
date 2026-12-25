# Makes social-card.png (1200x630) from a real result. usage: python3 tools/make_card.py <result-screenshot.png> social-card.png
# The sky image is cropped from the screenshot; the rows are the values that result showed (SN 2011fe, 24 Dec 2026).
import sys
from PIL import Image, ImageDraw, ImageFont
shot, out = sys.argv[1], sys.argv[2]
W, H = 1200, 630
F = '/usr/share/fonts/opentype/inter/'
def font(w, s): return ImageFont.truetype(F + f'Inter-{w}.otf', s)
img = Image.new('RGB', (W, H), '#ffffff'); d = ImageDraw.Draw(img)
text, dim, link, accent, good, line = '#212529', '#5c636a', '#2a6fa8', '#c2410c', '#1a7f37', '#dee2e6'
# top bar like the site
d.rectangle([0, 0, W, 8], fill=accent)
# left column
x0 = 64
S = 4  # draw the site's own icon.svg shapes at 4x, then shrink (64-unit viewBox -> 56 px)
logo = Image.new('RGBA', (64 * S, 64 * S), (0, 0, 0, 0)); ld = ImageDraw.Draw(logo)
ld.rounded_rectangle([0, 0, 64 * S - 1, 64 * S - 1], 14 * S, fill='#141b31')
ld.ellipse([(32 - 19) * S, (32 - 19) * S, (32 + 19) * S, (32 + 19) * S], outline='#8fb4ff', width=4 * S)
ld.polygon([(x * S, y * S) for x, y in [(32, 19), (35.6, 28.4), (45, 32), (35.6, 35.6), (32, 45), (28.4, 35.6), (19, 32), (28.4, 28.4)]], fill='#ffffff')
ld.ellipse([(47 - 4) * S, (17 - 4) * S, (47 + 4) * S, (17 + 4) * S], fill='#3ecf8e')
logo = logo.resize((56, 56), Image.LANCZOS)
img.paste(logo, (x0, 70), logo)
d.text((x0 + 72, 74), 'OmniSky', font=font('Bold', 44), fill=text)
d.text((x0, 168), 'Is my object', font=font('Bold', 50), fill=text)
d.text((x0, 228), 'already known?', font=font('Bold', 50), fill=text)
d.rectangle([x0, 300, x0 + 150, 304], fill=accent)
for i, s in enumerate(['One check across 27 archives:', 'SIMBAD, VSX, Gaia DR3 and DR4, TNS,', 'SkyBoT, NED, the NASA Exoplanet', 'Archive and more.']):
    d.text((x0, 326 + i * 34), s, font=font('Regular', 25), fill=dim)
d.text((x0, 480), 'Up to 200 names or positions · CSV report', font=font('Regular', 21), fill=dim)
d.text((x0, 540), 'omnisky.tech', font=font('SemiBold', 30), fill=link)
# right: a real result (SN 2011fe, checked 24 Dec 2026)
px, py, pw = 600, 64, 536
d.rounded_rectangle([px, py, px + pw, py + 502], 12, fill='#ffffff', outline=line, width=2)
sky = Image.open(shot).convert('RGB').crop((940, 21, 1107, 188)).resize((118, 118))
img.paste(sky, (px + pw - 140, py + 22))
d.text((px + 24, py + 22), 'SN 2011fe', font=font('Bold', 30), fill=text)
d.text((px + 24, py + 62), 'co115', font=font('Regular', 18), fill=dim)
v1, v2 = 'Known variable + In SIMBAD', '+ On TNS + In NED'
d.text((px + 24, py + 92), v1, font=font('SemiBold', 20), fill=text)
d.text((px + 24, py + 118), v2, font=font('SemiBold', 20), fill=text)
rows = [('SIMBAD', 'SN 2011fe', 'type SN*; 0.0″'), ('VSX', 'SN 2011fe', 'SN Ia; 0.9″'), ('Gaia DR3', None, 'no match'),
        ('TNS', 'SN 2011fe', 'SN Ia, found 2011-08-24'), ('NED', 'SN 2011fe', 'SN, z=0.0008; 1.0″'), ('ZTF alerts', None, 'no match')]
y = py + 166
for name, hit, info in rows:
    d.line([px + 24, y - 10, px + pw - 24, y - 10], fill=line, width=1)
    d.text((px + 24, y), name, font=font('SemiBold', 19), fill=text)
    if hit:
        d.text((px + 160, y), hit, font=font('Regular', 19), fill=link)
        w = d.textlength(hit, font=font('Regular', 19))
        d.line([px + 160, y + 23, px + 160 + w, y + 23], fill=link, width=1)
        d.text((px + 168 + w, y + 1), info, font=font('Regular', 17), fill=dim)
    else:
        d.text((px + 160, y), info, font=font('Regular', 19), fill=dim)
    y += 52
d.text((px + 24, py + 470), '+ 21 more archives checked', font=font('Regular', 16), fill=dim)
img.save(out, optimize=True)
print(out, img.size)
