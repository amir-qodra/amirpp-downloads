import os, glob
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display

W, H = 1080, 1080
BG = (11, 18, 32)
BG2 = (18, 26, 43)
GREEN = (49, 224, 122)
GREEN2 = (18, 161, 80)
BLUE = (27, 116, 255)
WHITE = (240, 245, 252)
MUTED = (159, 176, 201)

fonts = glob.glob('/usr/share/fonts/truetype/noto/NotoSansArabic-*.ttf')
def pick(names):
    for n in names:
        for f in fonts:
            if n in os.path.basename(f):
                return f
    return fonts[0]

F_BOLD = pick(['Bold.ttf'])
F_SEMI = pick(['SemiBold.ttf'])
F_REG = pick(['Regular.ttf'])
F_LAT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
F_LAT_R = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'

def ar(text):
    return text

def font(path, size):
    return ImageFont.truetype(path, size)

def center(d, y, text, f, fill, shadow=False):
    t = ar(text)
    bb = d.textbbox((0, 0), t, font=f)
    x = (W - (bb[2] - bb[0])) // 2
    if shadow:
        d.text((x + 3, y + 3), t, font=f, fill=(0, 0, 0))
    d.text((x, y), t, font=f, fill=fill)

def center_lat(d, y, text, f, fill):
    bb = d.textbbox((0, 0), text, font=f)
    d.text(((W - (bb[2] - bb[0])) // 2, y), text, font=f, fill=fill)

def base():
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    # gradient-ish top glow
    for i in range(240):
        c = (int(11 + i * 0.05), int(18 + i * 0.08), int(32 + i * 0.12))
        d.ellipse([W // 2 - 520 + i, -260 + i, W // 2 + 520 - i, 240 - i], fill=c)
    # accent bar
    d.rounded_rectangle([W // 2 - 60, 78, W // 2 + 60, 88], radius=6, fill=GREEN)
    return img, d

def logo(d, cy=150):
    d.rounded_rectangle([W // 2 - 46, cy - 46, W // 2 + 46, cy + 46], radius=16, fill=(9, 14, 24), outline=(36, 50, 74), width=2)
    f = font(F_LAT, 34)
    t = 'A++'
    bb = d.textbbox((0, 0), t, font=f)
    d.text(((W - (bb[2] - bb[0])) // 2, cy - (bb[3] - bb[1]) // 2 - 8), t, font=f, fill=GREEN)

def card(d, x0, y0, x1, y1, fill=BG2, outline=(36, 50, 74)):
    d.rounded_rectangle([x0, y0, x1, y1], radius=26, fill=fill, outline=outline, width=2)

def slide1():
    img, d = base()
    logo(d, 190)
    center_lat(d, 300, 'Amir++ Sender', font(F_LAT, 82), WHITE)
    center(d, 420, 'إرسال جماعي على ماسنجر وواتساب وانستجرام', font(F_SEMI, 40), MUTED)
    center(d, 520, 'من جهازك - بسرعة وأمان', font(F_REG, 34), GREEN)
    return img

def slide2():
    img, d = base()
    center(d, 120, 'كل عملائك في حملة واحدة', font(F_BOLD, 62), WHITE)
    rows = ['اكتب ٣ صيغ مختلفة للرسالة', 'حدد الأرقام أو اسحبها من واتساب', 'اضغط إرسال وسيبه يشتغل']
    y = 300
    for i, r in enumerate(rows, 1):
        card(d, 90, y, W - 90, y + 150)
        d.ellipse([W - 190, y + 45, W - 130, y + 105], fill=GREEN2)
        f = font(F_BOLD, 34)
        n = str(i)
        bb = d.textbbox((0, 0), n, font=f)
        d.text((W - 160 - (bb[2] - bb[0]) // 2, y + 60), n, font=f, fill=WHITE)
        t = ar(r)
        fb = font(F_SEMI, 36)
        bb2 = d.textbbox((0, 0), t, font=fb)
        d.text((W - 220 - (bb2[2] - bb2[0]), y + 52), t, font=fb, fill=WHITE)
        y += 190
    return img

def slide3():
    img, d = base()
    center(d, 110, 'بتوصل ولا لأ؟ بتعرف بالظبط', font(F_BOLD, 58), WHITE)
    # fake dashboard
    card(d, 90, 260, W - 90, 720)
    stats = [('اتبعت', '1,240', GREEN), ('وصل', '1,196', WHITE), ('رد', '87', BLUE)]
    x = 150
    for label, val, col in stats:
        center_at = x
        f1 = font(F_BOLD, 54)
        t = val
        bb = d.textbbox((0, 0), t, font=f1)
        d.text((center_at, 330), t, font=f1, fill=col)
        fb = font(F_REG, 30)
        tb = ar(label)
        bb2 = d.textbbox((0, 0), tb, font=fb)
        d.text((center_at + (bb[2] - bb[0] - (bb2[2] - bb2[0])) // 2, 410), tb, font=fb, fill=MUTED)
        x += 260
    # bars
    heights = [90, 130, 170, 210, 250, 200, 160]
    bx = 150
    for i, h in enumerate(heights):
        col = GREEN if i % 2 == 0 else GREEN2
        d.rounded_rectangle([bx, 690 - h, bx + 70, 690], radius=12, fill=col)
        bx += 105
    center(d, 760, 'إحصائيات وسجل لكل رسالة', font(F_SEMI, 38), MUTED)
    return img

def slide4():
    img, d = base()
    center(d, 120, 'بيتباع كمنتج', font(F_BOLD, 66), WHITE)
    center(d, 230, 'حساب لكل مشتري - لوحة تحكم كاملة', font(F_REG, 36), MUTED)
    y = 360
    packs = [('1,000 رسالة', '350 جنيه'), ('2,200 رسالة', '500 جنيه'), ('10,000 رسالة', '1,999 جنيه'), ('غير محدود', '5,500 جنيه')]
    for name, price in packs:
        card(d, 90, y, W - 90, y + 130)
        f1 = font(F_SEMI, 36)
        t = ar(name)
        bb = d.textbbox((0, 0), t, font=f1)
        d.text((W - 150 - (bb[2] - bb[0]), y + 44), t, font=f1, fill=WHITE)
        f2 = font(F_BOLD, 40)
        p = ar(price)
        bb2 = d.textbbox((0, 0), p, font=f2)
        d.text((140, y + 40), p, font=f2, fill=GREEN)
        y += 155
    return img

def slide5():
    img, d = base()
    logo(d, 200)
    center(d, 320, 'ابدأ النهاردة', font(F_BOLD, 84), WHITE)
    card(d, 120, 460, W - 120, 620, fill=(15, 28, 24), outline=GREEN2)
    center_lat(d, 505, 'messenger-campaigns.ameer-71694.workers.dev', font(F_LAT_R, 30), GREEN)
    center(d, 680, 'أول ٢٠٠ رسالة مجانية', font(F_SEMI, 42), WHITE)
    center(d, 770, 'ويندوز - أندرويد - آيفون', font(F_REG, 32), MUTED)
    return img

os.makedirs('/workspace/mc/promo', exist_ok=True)
slides = [slide1, slide2, slide3, slide4, slide5]
for i, fn in enumerate(slides, 1):
    img = fn()
    p = f'/workspace/mc/promo/s{i}.png'
    img.save(p)
    print('saved', p)
