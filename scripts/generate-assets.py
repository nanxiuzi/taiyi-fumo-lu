import math
import os
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)

SCALE = 4  # 4x supersampling for crisp anti-aliased ink outlines


def new_canvas(w, h):
    return Image.new("RGBA", (w * SCALE, h * SCALE), (0, 0, 0, 0))


def s(v):
    return int(round(v * SCALE))


def sp(pts):
    return [(s(x), s(y)) for x, y in pts]


def add_glow(img, color, radius=4, alpha_mult=0.55):
    """Add soft outer glow around non-transparent pixels."""
    alpha = img.split()[3]
    glow = Image.new("RGBA", img.size, color + (0,))
    glow.putalpha(alpha.point(lambda a: int(a * alpha_mult)))
    glow = glow.filter(ImageFilter.GaussianBlur(radius * SCALE))
    return Image.alpha_composite(glow, img)


def draw_ink_ellipse(d, box, fill, outline=(18, 22, 26, 255), width=2.2):
    d.ellipse([s(box[0]), s(box[1]), s(box[2]), s(box[3])], fill=fill, outline=outline, width=s(width))


def draw_ink_poly(d, pts, fill, outline=(18, 22, 26, 255), width=2.2):
    d.polygon(sp(pts), fill=fill)
    if outline and width > 0:
        d.line(sp(pts + [pts[0]]), fill=outline, width=s(width), joint="curve")


def draw_ink_rect(d, box, fill, outline=(18, 22, 26, 255), width=2.0, radius=0):
    rect = [s(box[0]), s(box[1]), s(box[2]), s(box[3])]
    if radius > 0:
        d.rounded_rectangle(rect, radius=s(radius), fill=fill, outline=outline, width=s(width))
    else:
        d.rectangle(rect, fill=fill, outline=outline, width=s(width))


def draw_taoist_frame(frame_idx):
    """128x128 Qinglan Taoist Priest, 4-frame walk cycle."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    phase = frame_idx * (math.pi / 2)
    bob = math.sin(phase * 2) * 2.2
    leg_l = math.sin(phase) * 5.0
    leg_r = -leg_l
    arm_swing = math.cos(phase) * 3.5
    sash_sway = math.sin(phase) * 5.0

    cx, cy = 64, 66 + bob

    # Subtle ground aura shadow
    d.ellipse([s(cx - 24), s(106), s(cx + 24), s(118)], fill=(12, 28, 30, 120))

    # Flowing vermilion waist sash ribbons behind
    draw_ink_poly(
        d,
        [
            (cx - 10, cy + 12),
            (cx - 22 + sash_sway, cy + 36),
            (cx - 14 + sash_sway, cy + 40),
            (cx - 4, cy + 16),
        ],
        fill=(188, 56, 38, 255),
        width=1.8,
    )
    draw_ink_poly(
        d,
        [
            (cx + 8, cy + 12),
            (cx + 20 + sash_sway * 0.8, cy + 34),
            (cx + 12 + sash_sway * 0.8, cy + 38),
            (cx + 3, cy + 16),
        ],
        fill=(165, 45, 32, 255),
        width=1.8,
    )

    # Boots (walking motion)
    draw_ink_ellipse(d, (cx - 14, cy + 30 + leg_l, cx - 3, cy + 42 + leg_l), fill=(26, 34, 38, 255), width=2)
    draw_ink_ellipse(d, (cx + 3, cy + 30 + leg_r, cx + 14, cy + 42 + leg_r), fill=(26, 34, 38, 255), width=2)

    # Outer dark teal Taoist robe
    draw_ink_poly(
        d,
        [
            (cx - 18, cy - 12),
            (cx + 18, cy - 12),
            (cx + 27, cy + 32),
            (cx + 8, cy + 36),
            (cx - 8, cy + 36),
            (cx - 27, cy + 32),
        ],
        fill=(28, 88, 86, 255),
        width=2.5,
    )

    # Inner lighter jade-cream robe placket
    draw_ink_poly(
        d,
        [
            (cx - 10, cy - 12),
            (cx + 10, cy - 12),
            (cx + 12, cy + 33),
            (cx - 12, cy + 33),
        ],
        fill=(232, 222, 196, 255),
        width=1.8,
    )

    # Crossed collar & gold trim
    d.line(sp([(cx - 10, cy - 12), (cx + 7, cy + 8)]), fill=(235, 200, 120, 255), width=s(3.2))
    d.line(sp([(cx + 10, cy - 12), (cx - 5, cy + 6)]), fill=(235, 200, 120, 255), width=s(2.4))
    # Gold hem embroidery
    d.line(sp([(cx - 24, cy + 28), (cx - 8, cy + 32), (cx + 8, cy + 32), (cx + 24, cy + 28)]), fill=(235, 200, 120, 255), width=s(2.2))

    # Cinnabar red waist belt & jade pendant
    draw_ink_rect(d, (cx - 19, cy + 6, cx + 19, cy + 14), fill=(201, 74, 52, 255), width=2.0, radius=2)
    draw_ink_ellipse(d, (cx - 5, cy + 5, cx + 5, cy + 15), fill=(235, 200, 120, 255), width=1.8)
    draw_ink_ellipse(d, (cx - 2.5, cy + 7.5, cx + 2.5, cy + 12.5), fill=(107, 192, 160, 255), width=1.0)

    # Left wide sleeve & glowing yellow talisman
    draw_ink_poly(
        d,
        [
            (cx - 17, cy - 9),
            (cx - 33, cy + 4 + arm_swing),
            (cx - 26, cy + 18 + arm_swing),
            (cx - 12, cy + 6),
        ],
        fill=(34, 104, 100, 255),
        width=2.2,
    )
    # Talisman held in left hand
    tx, ty = cx - 34, cy + 2 + arm_swing
    draw_ink_rect(d, (tx - 6, ty - 11, tx + 6, ty + 11), fill=(252, 224, 132, 255), outline=(201, 74, 52, 255), width=1.8, radius=1.5)
    d.line(sp([(tx, ty - 7), (tx, ty + 7)]), fill=(201, 74, 52, 255), width=s(1.8))
    d.line(sp([(tx - 3, ty - 2), (tx + 3, ty - 2)]), fill=(201, 74, 52, 255), width=s(1.5))

    # Right wide sleeve & peach-wood sword
    draw_ink_poly(
        d,
        [
            (cx + 17, cy - 9),
            (cx + 33, cy + 3 - arm_swing),
            (cx + 26, cy + 17 - arm_swing),
            (cx + 12, cy + 6),
        ],
        fill=(34, 104, 100, 255),
        width=2.2,
    )
    # Peach-wood / jade sword pointing up-right
    sx, sy = cx + 31, cy + 6 - arm_swing
    draw_ink_poly(
        d,
        [
            (sx - 2, sy),
            (sx + 13, sy - 30),
            (sx + 16, sy - 34),
            (sx + 16, sy - 27),
            (sx + 3, sy + 2),
        ],
        fill=(210, 248, 232, 255),
        outline=(43, 107, 89, 255),
        width=1.8,
    )
    # Sword crossguard & pommel
    d.line(sp([(sx - 5, sy - 2), (sx + 6, sy + 4)]), fill=(235, 200, 120, 255), width=s(3.2))
    d.line(sp([(sx - 1, sy + 1), (sx - 5, sy + 9)]), fill=(120, 68, 42, 255), width=s(3.0))

    # Head
    draw_ink_ellipse(d, (cx - 15, cy - 40, cx + 15, cy - 11), fill=(246, 224, 198, 255), width=2.4)
    # Hair & Taoist topknot crown (混元巾 / 道冠)
    draw_ink_poly(
        d,
        [
            (cx - 16, cy - 28),
            (cx - 14, cy - 42),
            (cx, cy - 47),
            (cx + 14, cy - 42),
            (cx + 16, cy - 28),
            (cx + 12, cy - 34),
            (cx - 12, cy - 34),
        ],
        fill=(24, 28, 32, 255),
        width=2.0,
    )
    # Topknot bun + gold hairpin
    draw_ink_ellipse(d, (cx - 7, cy - 53, cx + 7, cy - 40), fill=(26, 30, 34, 255), width=2.0)
    draw_ink_rect(d, (cx - 6, cy - 49, cx + 6, cy - 43), fill=(235, 200, 120, 255), width=1.5, radius=2)
    d.line(sp([(cx - 14, cy - 46), (cx + 14, cy - 46)]), fill=(245, 214, 130, 255), width=s(2.4))

    # Determined eyes & eyebrows
    d.line(sp([(cx - 10, cy - 29), (cx - 3, cy - 27)]), fill=(24, 24, 28, 255), width=s(2.0))
    d.line(sp([(cx + 10, cy - 29), (cx + 3, cy - 27)]), fill=(24, 24, 28, 255), width=s(2.0))
    d.ellipse([s(cx - 8), s(cy - 26), s(cx - 4), s(cy - 22)], fill=(20, 22, 26, 255))
    d.ellipse([s(cx + 4), s(cy - 26), s(cx + 8), s(cy - 22)], fill=(20, 22, 26, 255))
    # Subtle cinnabar forehead mark
    d.ellipse([s(cx - 1.5), s(cy - 33), s(cx + 1.5), s(cy - 29)], fill=(201, 74, 52, 255))

    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_zombie_frame(frame_idx):
    """128x128 Qing Dynasty Jiangshi Zombie, 2-frame hop cycle."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    hop = -7 if frame_idx == 1 else 2
    talisman_tilt = 3 if frame_idx == 1 else -2
    cx, cy = 64, 68 + hop

    # Shadow
    sw = 20 if frame_idx == 1 else 25
    d.ellipse([s(cx - sw), s(108), s(cx + sw), s(118)], fill=(10, 18, 22, 130))

    # Stiff boots
    draw_ink_rect(d, (cx - 13, cy + 28, cx - 3, cy + 40), fill=(24, 26, 34, 255), width=2, radius=3)
    draw_ink_rect(d, (cx + 3, cy + 28, cx + 13, cy + 40), fill=(24, 26, 34, 255), width=2, radius=3)

    # Dark indigo-black Qing mandarin robe
    draw_ink_poly(
        d,
        [
            (cx - 19, cy - 12),
            (cx + 19, cy - 12),
            (cx + 24, cy + 32),
            (cx - 24, cy + 32),
        ],
        fill=(32, 38, 62, 255),
        width=2.5,
    )
    # Embroidered Mandarin Rank Square (补子)
    draw_ink_rect(d, (cx - 10, cy - 2, cx + 10, cy + 16), fill=(205, 164, 78, 255), outline=(145, 44, 34, 255), width=1.8, radius=1)
    draw_ink_rect(d, (cx - 6, cy + 2, cx + 6, cy + 12), fill=(46, 56, 86, 255), outline=(235, 200, 120, 255), width=1.2)
    # Gold bottom wave trim
    d.line(sp([(cx - 22, cy + 26), (cx + 22, cy + 26)]), fill=(215, 178, 92, 255), width=s(2.4))

    # Outstretched stiff arms with long nails
    arm_y = cy - 4 + (-3 if frame_idx == 1 else 2)
    draw_ink_poly(d, [(cx - 18, cy - 8), (cx - 40, arm_y), (cx - 38, arm_y + 11), (cx - 16, cy + 4)], fill=(38, 46, 74, 255), width=2.2)
    draw_ink_poly(d, [(cx + 18, cy - 8), (cx + 40, arm_y), (cx + 38, arm_y + 11), (cx + 16, cy + 4)], fill=(38, 46, 74, 255), width=2.2)
    # Pale greenish hands
    draw_ink_ellipse(d, (cx - 46, arm_y + 1, cx - 36, arm_y + 11), fill=(154, 178, 152, 255), width=1.8)
    draw_ink_ellipse(d, (cx + 36, arm_y + 1, cx + 46, arm_y + 11), fill=(154, 178, 152, 255), width=1.8)

    # Pale corpse head
    draw_ink_ellipse(d, (cx - 16, cy - 40, cx + 16, cy - 10), fill=(166, 188, 164, 255), width=2.4)
    # Dark sunken eyes & fangs
    d.ellipse([s(cx - 10), s(cy - 26), s(cx - 4), s(cy - 20)], fill=(22, 28, 28, 255))
    d.ellipse([s(cx + 4), s(cy - 26), s(cx + 10), s(cy - 20)], fill=(22, 28, 28, 255))
    d.ellipse([s(cx - 8), s(cy - 24), s(cx - 6), s(cy - 22)], fill=(150, 240, 170, 255))
    d.ellipse([s(cx + 6), s(cy - 24), s(cx + 8), s(cy - 22)], fill=(150, 240, 170, 255))
    # Mouth
    d.line(sp([(cx - 6, cy - 16), (cx + 6, cy - 16)]), fill=(40, 32, 38, 255), width=s(2.0))

    # Qing conical official hat (顶戴花翎)
    draw_ink_poly(
        d,
        [(cx - 26, cy - 35), (cx, cy - 54), (cx + 26, cy - 35), (cx + 18, cy - 31), (cx - 18, cy - 31)],
        fill=(28, 30, 40, 255),
        width=2.4,
    )
    # Red tassel dome on top
    draw_ink_poly(d, [(cx - 13, cy - 42), (cx, cy - 53), (cx + 13, cy - 42)], fill=(196, 52, 42, 255), width=1.6)
    draw_ink_ellipse(d, (cx - 4, cy - 58, cx + 4, cy - 50), fill=(235, 200, 120, 255), width=1.6)

    # Yellow cinnabar talisman stuck on forehead
    draw_ink_poly(
        d,
        [
            (cx - 5, cy - 35),
            (cx + 5, cy - 35),
            (cx + 6 + talisman_tilt, cy - 13),
            (cx - 4 + talisman_tilt, cy - 13),
        ],
        fill=(248, 214, 114, 255),
        outline=(180, 56, 36, 255),
        width=1.8,
    )
    d.line(sp([(cx + talisman_tilt * 0.4, cy - 32), (cx + talisman_tilt * 0.7, cy - 17)]), fill=(198, 52, 36, 255), width=s(1.8))

    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_ghost_frame(frame_idx):
    """128x128 Jade Lantern Ghost, 2-frame ethereal float."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    bob = -5 if frame_idx == 1 else 3
    sway = 5 if frame_idx == 1 else -4
    cx, cy = 64, 62 + bob

    # Ethereal misty lower tail
    draw_ink_poly(
        d,
        [
            (cx - 20, cy - 8),
            (cx + 20, cy - 8),
            (cx + 24, cy + 22),
            (cx + 8 + sway, cy + 44),
            (cx - 2 + sway, cy + 34),
            (cx - 14 + sway, cy + 46),
            (cx - 24, cy + 20),
        ],
        fill=(44, 96, 108, 225),
        outline=(20, 44, 52, 235),
        width=2.2,
    )
    # Inner pale jade shroud
    draw_ink_poly(
        d,
        [
            (cx - 11, cy - 8),
            (cx + 11, cy - 8),
            (cx + 13, cy + 24),
            (cx + sway * 0.6, cy + 36),
            (cx - 13, cy + 24),
        ],
        fill=(132, 212, 194, 220),
        outline=(44, 102, 98, 220),
        width=1.6,
    )

    # Flowing sleeves
    draw_ink_poly(d, [(cx - 16, cy - 6), (cx - 34, cy + 12 + bob * 0.5), (cx - 24, cy + 22), (cx - 12, cy + 8)], fill=(54, 118, 126, 230), width=2.0)
    draw_ink_poly(d, [(cx + 16, cy - 6), (cx + 34, cy + 6 - bob * 0.5), (cx + 26, cy + 18), (cx + 12, cy + 8)], fill=(54, 118, 126, 230), width=2.0)

    # Head & flowing ink hair
    draw_ink_ellipse(d, (cx - 17, cy - 42, cx + 17, cy - 8), fill=(20, 34, 42, 245), width=2.0)
    draw_ink_ellipse(d, (cx - 13, cy - 36, cx + 13, cy - 10), fill=(214, 240, 234, 255), width=2.0)
    # Glowing jade spirit eyes
    d.ellipse([s(cx - 8), s(cy - 25), s(cx - 3), s(cy - 20)], fill=(18, 42, 46, 255))
    d.ellipse([s(cx + 3), s(cy - 25), s(cx + 8), s(cy - 20)], fill=(18, 42, 46, 255))
    d.ellipse([s(cx - 6.5), s(cy - 23.5), s(cx - 4.5), s(cy - 21.5)], fill=(120, 255, 220, 255))
    d.ellipse([s(cx + 4.5), s(cy - 23.5), s(cx + 6.5), s(cy - 21.5)], fill=(120, 255, 220, 255))

    # Glowing jade spirit lantern held on right
    lx, ly = cx + 34, cy + 16 - bob * 0.6
    d.line(sp([(cx + 31, cy + 6), (lx, ly - 10)]), fill=(180, 155, 105, 255), width=s(1.6))
    d.ellipse([s(lx - 15), s(ly - 15), s(lx + 15), s(ly + 15)], fill=(107, 232, 198, 95))
    draw_ink_rect(d, (lx - 8, ly - 10, lx + 8, ly + 10), fill=(158, 250, 224, 255), outline=(42, 98, 88, 255), width=1.8, radius=5)
    draw_ink_rect(d, (lx - 6, ly - 12, lx + 6, ly - 8), fill=(48, 56, 62, 255), width=1.2)
    draw_ink_rect(d, (lx - 6, ly + 8, lx + 6, ly + 12), fill=(48, 56, 62, 255), width=1.2)

    im = add_glow(im, (107, 215, 185), radius=2.5, alpha_mult=0.32)
    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_guard_frame(frame_idx):
    """128x128 Underworld Armored Guard, 2-frame march."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    step = 4 if frame_idx == 1 else -4
    bob = -2 if frame_idx == 1 else 2
    cx, cy = 62, 66 + bob

    d.ellipse([s(cx - 26), s(106), s(cx + 26), s(118)], fill=(10, 18, 20, 140))

    # Tattered dark cape behind
    draw_ink_poly(
        d,
        [(cx - 22, cy - 16), (cx + 22, cy - 16), (cx + 30, cy + 32), (cx + 12, cy + 26), (cx, cy + 36), (cx - 14, cy + 28), (cx - 30, cy + 34)],
        fill=(32, 44, 48, 255),
        width=2.2,
    )

    # Armored boots
    draw_ink_rect(d, (cx - 15, cy + 24 + step, cx - 4, cy + 39 + step), fill=(44, 52, 56, 255), width=2.0, radius=3)
    draw_ink_rect(d, (cx + 4, cy + 24 - step, cx + 15, cy + 39 - step), fill=(44, 52, 56, 255), width=2.0, radius=3)

    # Heavy bronze-iron lamellar torso
    draw_ink_poly(
        d,
        [(cx - 22, cy - 16), (cx + 22, cy - 16), (cx + 20, cy + 24), (cx - 20, cy + 24)],
        fill=(56, 68, 72, 255),
        width=2.6,
    )
    # Shoulder pauldrons
    draw_ink_ellipse(d, (cx - 31, cy - 18, cx - 13, cy - 2), fill=(76, 86, 84, 255), width=2.2)
    draw_ink_ellipse(d, (cx + 13, cy - 18, cx + 31, cy - 2), fill=(76, 86, 84, 255), width=2.2)
    # Bronze chest plate & lamellar lines
    draw_ink_rect(d, (cx - 14, cy - 10, cx + 14, cy + 12), fill=(92, 98, 86, 255), outline=(188, 162, 102, 255), width=1.8, radius=3)
    for y_off in (-3, 4, 15, 20):
        d.line(sp([(cx - 16, cy + y_off), (cx + 16, cy + y_off)]), fill=(30, 38, 42, 255), width=s(1.6))

    # Crescent Halberd Polearm on right
    hx = cx + 30
    hy = cy - 4 + (-3 if frame_idx == 1 else 3)
    d.line(sp([(hx, hy - 40), (hx, hy + 44)]), fill=(78, 56, 42, 255), width=s(3.8))
    # Spear tip + crescent blade
    draw_ink_poly(d, [(hx, hy - 54), (hx + 5, hy - 36), (hx - 5, hy - 36)], fill=(198, 226, 222, 255), width=1.8)
    draw_ink_poly(d, [(hx + 2, hy - 42), (hx + 18, hy - 34), (hx + 16, hy - 18), (hx + 2, hy - 24)], fill=(182, 214, 210, 255), width=1.8)
    # Red tassel on halberd
    draw_ink_poly(d, [(hx - 3, hy - 36), (hx - 9, hy - 24), (hx + 1, hy - 26)], fill=(196, 56, 42, 255), width=1.4)

    # Helmeted head with shadowed face & glowing jade eyes
    draw_ink_ellipse(d, (cx - 16, cy - 42, cx + 16, cy - 14), fill=(52, 62, 66, 255), width=2.4)
    # Helmet crest & horns
    draw_ink_poly(d, [(cx - 14, cy - 36), (cx - 24, cy - 50), (cx - 9, cy - 42)], fill=(198, 170, 104, 255), width=1.8)
    draw_ink_poly(d, [(cx + 14, cy - 36), (cx + 24, cy - 50), (cx + 9, cy - 42)], fill=(198, 170, 104, 255), width=1.8)
    draw_ink_rect(d, (cx - 12, cy - 29, cx + 12, cy - 19), fill=(12, 18, 20, 255), width=1.6, radius=3)
    # Glowing jade eyes
    d.ellipse([s(cx - 8), s(cy - 26), s(cx - 3), s(cy - 22)], fill=(116, 245, 194, 255))
    d.ellipse([s(cx + 3), s(cy - 26), s(cx + 8), s(cy - 22)], fill=(116, 245, 194, 255))

    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_boss_shanxiao(frame_idx):
    """128x128 Shanxiao Mountain Demon King (青岚山 Boss), 2-frame idle + roar."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    roar = frame_idx == 1
    cy = 66 + (-4 if roar else 2)
    cx = 64

    # Demonic red aura ring
    d.ellipse([s(cx - 46), s(cy - 36), s(cx + 46), s(cy + 46)], fill=(185, 36, 28, 45 if not roar else 85))

    # Wild ink-black mane spikes
    mane_pts = []
    for i in range(12):
        ang = (i / 12) * math.pi * 2
        r = 46 if i % 2 == 0 else 33
        mane_pts.append((cx + math.cos(ang) * r, cy - 6 + math.sin(ang) * r * 0.92))
    draw_ink_poly(d, mane_pts, fill=(32, 24, 28, 255), width=2.4)

    # Hulking crimson-dark torso
    draw_ink_ellipse(d, (cx - 34, cy - 22, cx + 34, cy + 36), fill=(78, 30, 32, 255), width=2.8)
    # Tattered vermilion-gold battle sash
    draw_ink_poly(d, [(cx - 28, cy + 12), (cx + 28, cy + 12), (cx + 32, cy + 34), (cx, cy + 28), (cx - 32, cy + 34)], fill=(198, 62, 42, 255), width=2.2)
    d.line(sp([(cx - 26, cy + 16), (cx + 26, cy + 16)]), fill=(240, 204, 118, 255), width=s(3.0))

    # Massive clawed arms
    lift = -10 if roar else 4
    draw_ink_poly(d, [(cx - 30, cy - 6), (cx - 54, cy + lift), (cx - 46, cy + 22 + lift), (cx - 26, cy + 16)], fill=(96, 36, 36, 255), width=2.4)
    draw_ink_poly(d, [(cx + 30, cy - 6), (cx + 54, cy + lift), (cx + 46, cy + 22 + lift), (cx + 26, cy + 16)], fill=(96, 36, 36, 255), width=2.4)
    # Sharp golden-ivory claws
    for side in (-1, 1):
        bx = cx + side * 50
        by = cy + 16 + lift
        for k in (-6, 0, 6):
            draw_ink_poly(d, [(bx, by + k - 2), (bx + side * 11, by + k + 4), (bx, by + k + 3)], fill=(245, 224, 174, 255), width=1.4)

    # Fierce demon head
    draw_ink_ellipse(d, (cx - 22, cy - 42, cx + 22, cy - 4), fill=(92, 34, 34, 255), width=2.6)
    # Curved ox-demon horns
    draw_ink_poly(d, [(cx - 16, cy - 36), (cx - 38, cy - 58), (cx - 24, cy - 38), (cx - 10, cy - 34)], fill=(232, 202, 138, 255), width=2.2)
    draw_ink_poly(d, [(cx + 16, cy - 36), (cx + 38, cy - 58), (cx + 24, cy - 38), (cx + 10, cy - 34)], fill=(232, 202, 138, 255), width=2.2)
    # Glowing fiery crimson eyes
    draw_ink_poly(d, [(cx - 14, cy - 26), (cx - 4, cy - 22), (cx - 12, cy - 18)], fill=(255, 214, 92, 255), outline=(180, 28, 20, 255), width=1.5)
    draw_ink_poly(d, [(cx + 14, cy - 26), (cx + 4, cy - 22), (cx + 12, cy - 18)], fill=(255, 214, 92, 255), outline=(180, 28, 20, 255), width=1.5)
    # Roaring fanged mouth
    mh = 12 if roar else 6
    draw_ink_ellipse(d, (cx - 12, cy - 16, cx + 12, cy - 16 + mh), fill=(26, 8, 10, 255), width=1.8)
    draw_ink_poly(d, [(cx - 8, cy - 15), (cx - 5, cy - 9), (cx - 2, cy - 15)], fill=(252, 240, 214, 255), width=1.0)
    draw_ink_poly(d, [(cx + 8, cy - 15), (cx + 5, cy - 9), (cx + 2, cy - 15)], fill=(252, 240, 214, 255), width=1.0)

    im = add_glow(im, (220, 72, 48), radius=2.5, alpha_mult=0.35)
    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_boss_corpse(frame_idx):
    """128x128 Millennial Corpse King (千年尸王 · 义庄 Boss), 2-frame."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    atk = frame_idx == 1
    cx, cy = 64, 68 + (-5 if atk else 2)

    # Violet-jade miasma aura
    d.ellipse([s(cx - 44), s(cy - 34), s(cx + 44), s(cy + 44)], fill=(120, 68, 168, 55 if not atk else 90))

    # Imperial black-gold dragon corpse robe
    draw_ink_poly(
        d,
        [(cx - 28, cy - 18), (cx + 28, cy - 18), (cx + 36, cy + 40), (cx - 36, cy + 40)],
        fill=(32, 28, 52, 255),
        width=2.8,
    )
    draw_ink_rect(d, (cx - 14, cy - 4, cx + 14, cy + 20), fill=(198, 158, 68, 255), outline=(92, 42, 122, 255), width=2.0, radius=2)
    d.line(sp([(cx - 32, cy + 32), (cx + 32, cy + 32)]), fill=(235, 200, 120, 255), width=s(3.2))

    # Bronze chains & long corpse arms
    lift = -10 if atk else 2
    draw_ink_poly(d, [(cx - 26, cy - 8), (cx - 52, cy + lift), (cx - 48, cy + 16 + lift), (cx - 22, cy + 8)], fill=(44, 38, 68, 255), width=2.4)
    draw_ink_poly(d, [(cx + 26, cy - 8), (cx + 52, cy + lift), (cx + 48, cy + 16 + lift), (cx + 22, cy + 8)], fill=(44, 38, 68, 255), width=2.4)
    draw_ink_ellipse(d, (cx - 58, cy + 2 + lift, cx - 44, cy + 16 + lift), fill=(142, 168, 146, 255), width=2.0)
    draw_ink_ellipse(d, (cx + 44, cy + 2 + lift, cx + 58, cy + 16 + lift), fill=(142, 168, 146, 255), width=2.0)

    # Head & Imperial Mian Crown (冕冠)
    draw_ink_ellipse(d, (cx - 19, cy - 42, cx + 19, cy - 8), fill=(154, 178, 156, 255), width=2.5)
    # Glowing violet eyes
    d.ellipse([s(cx - 11), s(cy - 28), s(cx - 4), s(cy - 22)], fill=(196, 118, 255, 255))
    d.ellipse([s(cx + 4), s(cy - 28), s(cx + 11), s(cy - 22)], fill=(196, 118, 255, 255))
    # Imperial flat crown board
    draw_ink_rect(d, (cx - 28, cy - 52, cx + 28, cy - 43), fill=(36, 30, 48, 255), outline=(235, 200, 120, 255), width=2.2, radius=2)
    for px in (-20, -10, 0, 10, 20):
        d.line(sp([(cx + px, cy - 43), (cx + px, cy - 32)]), fill=(235, 200, 120, 255), width=s(1.6))
        d.ellipse([s(cx + px - 2), s(cy - 33), s(cx + px + 2), s(cy - 29)], fill=(116, 224, 188, 255))

    im = add_glow(im, (156, 98, 220), radius=2.5, alpha_mult=0.35)
    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_boss_tree(frame_idx):
    """128x128 Ancient Scholar-Tree Demoness (古槐妖姥 · 兰若寺 Boss), 2-frame."""
    im = new_canvas(128, 128)
    d = ImageDraw.Draw(im)

    lash = frame_idx == 1
    cx, cy = 64, 68 + (-3 if lash else 2)

    # Spectral emerald-crimson mist
    d.ellipse([s(cx - 46), s(cy - 36), s(cx + 46), s(cy + 44)], fill=(48, 138, 108, 52 if not lash else 85))

    # Writhing gnarled roots / tentacles
    for side in (-1, 1):
        reach = 56 if lash else 46
        draw_ink_poly(
            d,
            [(cx + side * 18, cy + 4), (cx + side * reach, cy - 12), (cx + side * (reach - 4), cy + 2), (cx + side * 22, cy + 20)],
            fill=(56, 40, 36, 255),
            width=2.2,
        )
        draw_ink_poly(
            d,
            [(cx + side * 14, cy + 20), (cx + side * (reach - 6), cy + 36), (cx + side * (reach - 14), cy + 42), (cx + side * 10, cy + 32)],
            fill=(48, 34, 32, 255),
            width=2.2,
        )

    # Gnarled dark trunk & crimson ghost silk
    draw_ink_poly(
        d,
        [(cx - 24, cy - 16), (cx + 24, cy - 16), (cx + 32, cy + 40), (cx - 32, cy + 40)],
        fill=(54, 42, 38, 255),
        width=2.6,
    )
    draw_ink_poly(
        d,
        [(cx - 14, cy - 14), (cx + 14, cy - 14), (cx + 18, cy + 36), (cx - 18, cy + 36)],
        fill=(152, 42, 48, 255),
        width=2.0,
    )

    # Crown of twisted branches & glowing spirit lanterns
    for bx, by in [(-28, -34), (-14, -48), (0, -52), (14, -48), (28, -34)]:
        d.line(sp([(cx, cy - 26), (cx + bx, cy + by)]), fill=(46, 34, 30, 255), width=s(4.2))
        draw_ink_ellipse(d, (cx + bx - 5, cy + by - 5, cx + bx + 5, cy + by + 5), fill=(124, 245, 192, 255), outline=(34, 88, 72, 255), width=1.4)

    # Ghostly pale mask-like face embedded in trunk
    draw_ink_ellipse(d, (cx - 17, cy - 36, cx + 17, cy - 4), fill=(218, 224, 212, 255), width=2.4)
    # Glowing emerald-gold eyes & crimson lips
    draw_ink_poly(d, [(cx - 12, cy - 24), (cx - 4, cy - 21), (cx - 10, cy - 18)], fill=(92, 248, 186, 255), width=1.4)
    draw_ink_poly(d, [(cx + 12, cy - 24), (cx + 4, cy - 21), (cx + 10, cy - 18)], fill=(92, 248, 186, 255), width=1.4)
    d.ellipse([s(cx - 5), s(cy - 14), s(cx + 5), s(cy - 9)], fill=(186, 38, 42, 255))

    im = add_glow(im, (96, 218, 168), radius=2.5, alpha_mult=0.32)
    return im.resize((128, 128), Image.Resampling.LANCZOS)


def draw_talisman():
    """64x32 glowing horizontal cinnabar thunder talisman."""
    im = new_canvas(64, 32)
    d = ImageDraw.Draw(im)

    draw_ink_rect(d, (6, 6, 58, 26), fill=(252, 222, 128, 255), outline=(196, 62, 38, 255), width=2.2, radius=3)
    draw_ink_rect(d, (10, 9, 54, 23), fill=(255, 234, 158, 255), outline=(210, 82, 48, 200), width=1.2, radius=2)
    # Cinnabar rune calligraphy
    d.line(sp([(14, 16), (50, 16)]), fill=(201, 52, 34, 255), width=s(2.4))
    for x in (20, 30, 40):
        d.line(sp([(x, 11), (x, 21)]), fill=(201, 52, 34, 255), width=s(2.0))
    draw_ink_poly(d, [(48, 11), (56, 16), (48, 21)], fill=(255, 244, 188, 255), outline=(201, 52, 34, 255), width=1.5)

    im = add_glow(im, (255, 188, 86), radius=2.4, alpha_mult=0.55)
    return im.resize((64, 32), Image.Resampling.LANCZOS)


def draw_sword():
    """64x128 ornate vertical Taiyi flying immortal sword."""
    im = new_canvas(64, 128)
    d = ImageDraw.Draw(im)

    cx = 32
    # Glowing jade-cyan blade
    draw_ink_poly(
        d,
        [(cx, 8), (cx + 9, 26), (cx + 7, 86), (cx - 7, 86), (cx - 9, 26)],
        fill=(196, 252, 236, 255),
        outline=(42, 126, 108, 255),
        width=2.2,
    )
    # Center ridge
    d.line(sp([(cx, 14), (cx, 84)]), fill=(255, 255, 245, 255), width=s(2.4))
    # Gold cloud crossguard
    draw_ink_poly(
        d,
        [(cx - 18, 84), (cx - 10, 92), (cx + 10, 92), (cx + 18, 84), (cx + 12, 80), (cx - 12, 80)],
        fill=(238, 200, 112, 255),
        outline=(118, 78, 30, 255),
        width=2.0,
    )
    # Grip & pommel
    draw_ink_rect(d, (cx - 4, 92, cx + 4, 110), fill=(92, 48, 36, 255), width=1.8, radius=1)
    draw_ink_ellipse(d, (cx - 6, 108, cx + 6, 118), fill=(238, 200, 112, 255), width=1.8)
    # Vermilion tassel
    draw_ink_poly(d, [(cx, 118), (cx - 5, 126), (cx + 5, 126)], fill=(201, 62, 44, 255), width=1.4)

    im = add_glow(im, (118, 240, 204), radius=3.0, alpha_mult=0.55)
    return im.resize((64, 128), Image.Resampling.LANCZOS)


def make_strip(frames, path):
    w, h = frames[0].size
    strip = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        strip.paste(f, (i * w, 0))
    strip.save(path, "PNG")
    print(f"Saved {os.path.basename(path)} ({strip.size[0]}x{strip.size[1]}, {len(frames)} frames)")


def main():
    make_strip([draw_taoist_frame(i) for i in range(4)], os.path.join(OUT_DIR, "taoist.png"))
    make_strip([draw_zombie_frame(i) for i in range(2)], os.path.join(OUT_DIR, "zombie.png"))
    make_strip([draw_ghost_frame(i) for i in range(2)], os.path.join(OUT_DIR, "ghost.png"))
    make_strip([draw_guard_frame(i) for i in range(2)], os.path.join(OUT_DIR, "guard.png"))
    make_strip([draw_boss_shanxiao(i) for i in range(2)], os.path.join(OUT_DIR, "boss.png"))
    make_strip([draw_boss_corpse(i) for i in range(2)], os.path.join(OUT_DIR, "boss_corpse.png"))
    make_strip([draw_boss_tree(i) for i in range(2)], os.path.join(OUT_DIR, "boss_tree.png"))

    draw_talisman().save(os.path.join(OUT_DIR, "talisman.png"), "PNG")
    print("Saved talisman.png (64x32)")
    draw_sword().save(os.path.join(OUT_DIR, "sword.png"), "PNG")
    print("Saved sword.png (64x128)")


if __name__ == "__main__":
    main()
