"""Generate the synthetic timetable images for extraction tests (Task 027a).

Every name, course code and room is invented. The images and their truth files
are committed under tests/extraction/fixtures/images/, so tests never run this
script. Run it only to change or add a fixture, then commit the new files:

    uv run --with pillow==13.0.0 --with numpy==2.5.5 --with opencv-python-headless==5.1.0.95 \
        python scripts/make_extraction_fixtures.py

Rendering depends on the fonts and FreeType build, so regenerated images can
differ by a few pixels between machines. That is why the images are committed.
It needs the DejaVu and Inter fonts (Ubuntu: fonts-dejavu-core, fonts-inter).

`tuning` holds the formats the extraction parser is developed against.
`heldout` holds formats written after the feasibility spike froze its parser;
code must never be tuned against them, so their score stays an honest
estimate of how extraction does on layouts nobody planned for.
"""

import json
import random
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = (
    Path(__file__).resolve().parents[1] / "tests" / "extraction" / "fixtures" / "images"
)
FONT_DIRS = [
    Path("/usr/share/fonts/truetype/dejavu"),
    Path("/usr/share/fonts/opentype/inter"),
]


def _font_path(name):
    for d in FONT_DIRS:
        if (d / name).exists():
            return str(d / name)
    sys.exit(f"font {name} not found; install fonts-dejavu-core and fonts-inter")


SANS = _font_path("DejaVuSans.ttf")
SANS_B = _font_path("DejaVuSans-Bold.ttf")
SERIF = _font_path("DejaVuSerif.ttf")
INTER = _font_path("Inter-Regular.otf")
INTER_B = _font_path("Inter-Bold.otf")


def font(path, size):
    return ImageFont.truetype(path, size)


DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
SHORT = ["MON", "TUE", "WED", "THU", "FRI", "SAT"]

# Periods for the grid formats. "LUNCH" is a non-class column.
PERIODS = [
    ("09:00", "09:50"),
    ("09:50", "10:40"),
    ("10:50", "11:40"),
    ("11:40", "12:30"),
    "LUNCH",
    ("13:20", "14:10"),
    ("14:10", "15:00"),
    ("15:00", "15:50"),
]
SUBJECTS = {
    "CS201": "Data Structures",
    "CS203": "Database Systems",
    "MA201": "Discrete Mathematics",
    "EC205": "Digital Logic",
    "HS201": "Professional Ethics",
    "CS291": "Data Structures Lab",
    "CS293": "Database Lab",
}
ROOM_OF = {
    "CS201": "LH-101",
    "CS203": "LH-204",
    "MA201": "LH-101",
    "EC205": "A-312",
    "HS201": "LH-204",
    "CS291": "CSL-2",
    "CS293": "CSL-1",
}
# weekday index -> list of (period index, span, code); period indexes skip LUNCH (4)
GRID = {
    0: [(0, 1, "CS201"), (1, 1, "MA201"), (2, 1, "EC205"), (5, 2, "CS291")],
    1: [(0, 1, "CS203"), (2, 1, "CS201"), (3, 1, "HS201"), (5, 1, "MA201")],
    2: [(1, 1, "EC205"), (2, 1, "CS203"), (3, 1, "MA201"), (5, 2, "CS293")],
    3: [(0, 1, "MA201"), (1, 1, "CS201"), (5, 1, "EC205"), (6, 1, "HS201")],
    4: [(0, 1, "CS201"), (2, 2, "CS203"), (6, 1, "MA201"), (7, 1, "EC205")],
    5: [(0, 1, "HS201"), (1, 1, "CS203")],
}


def grid_truth():
    out = []
    for d, cells in GRID.items():
        for p, span, code in cells:
            start = PERIODS[p][0]
            end = PERIODS[p + span - 1][1]
            out.append(
                {
                    "weekday": d + 1,
                    "start": start,
                    "end": end,
                    "subject": code,
                    "subject_name": SUBJECTS[code],
                    "classroom": ROOM_OF[code],
                }
            )
    return out


def draw_grid(with_rooms=True, legend=False):
    cw, ch, lw, hh = 190, 104, 170, 84
    w = lw + cw * len(PERIODS) + 40
    h = 140 + hh + ch * len(DAYS) + (360 if legend else 40)
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    d.text(
        (20, 30),
        "B.Tech CSE - Semester 3 - Section B - Time Table 2026-27",
        font=font(SANS_B, 30),
        fill="black",
    )
    x0, y0 = 20, 120
    f_head, f_cell, f_room = font(SANS_B, 21), font(SANS_B, 24), font(SANS, 20)
    # header
    d.rectangle(
        [x0, y0, x0 + lw, y0 + hh], outline="black", width=2, fill=(220, 230, 245)
    )
    d.text((x0 + 30, y0 + 28), "Day / Time", font=f_head, fill="black")
    for i, p in enumerate(PERIODS):
        x = x0 + lw + i * cw
        d.rectangle(
            [x, y0, x + cw, y0 + hh], outline="black", width=2, fill=(220, 230, 245)
        )
        if p == "LUNCH":
            continue
        d.text((x + 22, y0 + 28), f"{p[0]} - {p[1]}", font=f_head, fill="black")
    lunch_x = x0 + lw + 4 * cw
    for r, day in enumerate(DAYS):
        y = y0 + hh + r * ch
        d.rectangle(
            [x0, y, x0 + lw, y + ch], outline="black", width=2, fill=(245, 245, 245)
        )
        d.text((x0 + 30, y + 38), day, font=f_head, fill="black")
        for i in range(len(PERIODS)):
            if i == 4:
                continue
            x = x0 + lw + i * cw
            d.rectangle([x, y, x + cw, y + ch], outline="black", width=2)
        for p, span, code in GRID[r]:
            x = x0 + lw + p * cw
            d.rectangle(
                [x, y, x + cw * span, y + ch], outline="black", width=2, fill="white"
            )
            cx = x + cw * span / 2
            tw = d.textlength(code, font=f_cell)
            if with_rooms:
                d.text((cx - tw / 2, y + 22), code, font=f_cell, fill="black")
                rw = d.textlength(ROOM_OF[code], font=f_room)
                d.text(
                    (cx - rw / 2, y + 60), ROOM_OF[code], font=f_room, fill=(40, 40, 40)
                )
            else:
                d.text((cx - tw / 2, y + 38), code, font=f_cell, fill="black")
    # lunch column, merged
    d.rectangle(
        [lunch_x, y0, lunch_x + cw, y0 + hh + ch * len(DAYS)],
        outline="black",
        width=2,
        fill=(250, 240, 220),
    )
    for k, ch_ in enumerate("LUNCH"):
        d.text(
            (lunch_x + cw / 2 - 10, y0 + 180 + k * 60), ch_, font=f_cell, fill="black"
        )
    if legend:
        ly = y0 + hh + ch * len(DAYS) + 40
        d.text(
            (x0, ly),
            "Course Code    Course Title                    Faculty              Venue",
            font=font(SANS_B, 22),
            fill="black",
        )
        for k, (code, name) in enumerate(SUBJECTS.items()):
            yy = ly + 40 + k * 40
            d.text((x0, yy), code, font=font(SANS, 22), fill="black")
            d.text((x0 + 200, yy), name, font=font(SANS, 22), fill="black")
            d.text(
                (x0 + 640, yy),
                f"Dr. Faculty {chr(65 + k)}",
                font=font(SANS, 22),
                fill="black",
            )
            d.text((x0 + 900, yy), ROOM_OF[code], font=font(SANS, 22), fill="black")
    return img


def photo(img):
    """Phone photo of a printout: perspective, rotation, uneven light, blur, noise, JPEG."""
    a = np.array(img).astype(np.float32)
    pad = 80
    a = cv2.copyMakeBorder(
        a, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(150, 140, 125)
    )
    h2, w2 = a.shape[:2]
    src = np.float32([[0, 0], [w2, 0], [w2, h2], [0, h2]])
    j = 0.03
    dst = np.float32(
        [
            [w2 * j, h2 * 0.01],
            [w2 * (1 - 0.01), h2 * j],
            [w2 * (1 - j / 2), h2],
            [0, h2 * (1 - j)],
        ]
    )
    M = cv2.getPerspectiveTransform(src, dst)
    a = cv2.warpPerspective(a, M, (w2, h2), borderValue=(150, 140, 125))
    R = cv2.getRotationMatrix2D((w2 / 2, h2 / 2), 2.5, 1.0)
    a = cv2.warpAffine(a, R, (w2, h2), borderValue=(150, 140, 125))
    yy, xx = np.mgrid[0:h2, 0:w2]
    light = 0.75 + 0.3 * (1 - np.hypot((xx - w2 * 0.35) / w2, (yy - h2 * 0.3) / h2))
    a = a * light[..., None] * np.array([1.0, 0.97, 0.9])
    a = cv2.GaussianBlur(a, (0, 0), 1.3)
    a = a + np.random.normal(0, 7, a.shape)
    a = np.clip(a, 0, 255).astype(np.uint8)
    im = Image.fromarray(a)
    im = im.resize((1400, int(1400 * h2 / w2)), Image.LANCZOS)
    return im


def whatsapp(img):
    im = img.resize((img.width // 2, img.height // 2), Image.BILINEAR)
    return im


def transposed():
    """Days as columns, 12-hour dotted times without am/pm, full names, 'Room 204'."""
    rows = [
        ("8.30 - 9.20", "08:30", "09:20"),
        ("9.20 - 10.10", "09:20", "10:10"),
        ("10.30 - 11.20", "10:30", "11:20"),
        ("11.20 - 12.10", "11:20", "12:10"),
        ("12.10 - 1.00", "12:10", "13:00"),
        ("2.00 - 2.50", "14:00", "14:50"),
        ("2.50 - 3.40", "14:50", "15:40"),
    ]
    subj = [
        "Operating Systems",
        "Computer Networks",
        "Software Engineering",
        "Linear Algebra",
        "Economics",
    ]
    rooms = ["Room 204", "Room 118", "Room 305", "Room 204", "Room 010"]
    plan = {
        0: [(0, 0), (1, 1), (3, 2)],
        1: [(0, 3), (2, 0), (5, 4)],
        2: [(1, 2), (2, 1), (4, 3), (6, 0)],
        3: [(0, 1), (3, 4), (5, 2)],
        4: [(2, 3), (3, 0), (4, 1)],
    }
    days = DAYS[:5]
    cw, ch, lw, hh = 250, 100, 190, 70
    w, h = lw + cw * 5 + 60, 110 + hh + ch * len(rows) + 40
    img = Image.new("RGB", (w, h), (252, 252, 248))
    d = ImageDraw.Draw(img)
    d.text(
        (30, 25),
        "Department of Computer Science - IV Semester Class Timetable",
        font=font(INTER_B, 30),
        fill=(20, 20, 60),
    )
    x0, y0 = 30, 100
    fh, fc, fr = font(INTER_B, 22), font(INTER, 20), font(INTER, 18)
    d.rectangle(
        [x0, y0, x0 + lw, y0 + hh], outline=(90, 90, 90), width=1, fill=(30, 60, 110)
    )
    d.text((x0 + 50, y0 + 22), "Time", font=fh, fill="white")
    for i, day in enumerate(days):
        x = x0 + lw + i * cw
        d.rectangle(
            [x, y0, x + cw, y0 + hh], outline=(90, 90, 90), width=1, fill=(30, 60, 110)
        )
        d.text((x + 70, y0 + 22), day, font=fh, fill="white")
    for r, (label, _, _) in enumerate(rows):
        y = y0 + hh + r * ch
        d.rectangle(
            [x0, y, x0 + lw, y + ch],
            outline=(150, 150, 150),
            width=1,
            fill=(235, 240, 248),
        )
        d.text((x0 + 25, y + 38), label, font=fh, fill="black")
        for i in range(5):
            x = x0 + lw + i * cw
            d.rectangle([x, y, x + cw, y + ch], outline=(150, 150, 150), width=1)
    truth = []
    for di, cells in plan.items():
        for r, s in cells:
            x = x0 + lw + di * cw
            y = y0 + hh + r * ch
            d.text((x + 15, y + 20), subj[s], font=fc, fill="black")
            d.text((x + 15, y + 56), rooms[s], font=fr, fill=(80, 80, 80))
            truth.append(
                {
                    "weekday": di + 1,
                    "start": rows[r][1],
                    "end": rows[r][2],
                    "subject": subj[s],
                    "subject_name": subj[s],
                    "classroom": rooms[s],
                }
            )
    return img, truth


def dark_list():
    """Phone screenshot of a dark-mode app: per-day sections with class cards."""
    items = {
        0: [
            ("09:00 AM", "09:50 AM", "Data Structures", "LH-101"),
            ("11:00 AM", "12:30 PM", "Probability & Statistics", "B-210"),
        ],
        1: [
            ("10:00 AM", "10:50 AM", "Digital Logic", "A-312"),
            ("02:00 PM", "04:00 PM", "Electronics Lab", "EL-3"),
        ],
        2: [("09:00 AM", "09:50 AM", "Data Structures", "LH-101")],
    }
    W, H = 1080, 2340
    img = Image.new("RGB", (W, H), (18, 18, 22))
    d = ImageDraw.Draw(img)
    d.text((60, 60), "9:41", font=font(INTER_B, 36), fill="white")
    d.text((60, 150), "My Timetable", font=font(INTER_B, 64), fill="white")
    y = 280
    truth = []
    for di, cls in items.items():
        d.text((60, y), DAYS[di].upper(), font=font(INTER_B, 34), fill=(140, 170, 255))
        y += 70
        for s, e, sub, room in cls:
            d.rounded_rectangle([50, y, W - 50, y + 210], radius=28, fill=(36, 36, 44))
            d.text(
                (90, y + 28), f"{s} – {e}", font=font(INTER, 34), fill=(200, 200, 210)
            )
            d.text((90, y + 82), sub, font=font(INTER_B, 44), fill="white")
            d.text(
                (90, y + 145),
                f"Room {room}",
                font=font(INTER, 32),
                fill=(160, 160, 170),
            )
            y += 240

            def to24(t):
                hh, mm = map(int, t[:5].split(":"))
                if t.endswith("PM") and hh != 12:
                    hh += 12
                return f"{hh:02d}:{mm:02d}"

            truth.append(
                {
                    "weekday": di + 1,
                    "start": to24(s),
                    "end": to24(e),
                    "subject": sub,
                    "subject_name": sub,
                    "classroom": room,
                }
            )
        y += 30
    return img, truth


def grid(
    header_lines,
    rows_labels,
    cells,
    cw,
    ch,
    lw,
    hh,
    title,
    f_head,
    f_cell,
    extra=None,
    fill=(255, 255, 255),
):
    ncol = len(header_lines)
    w = lw + cw * ncol + 40
    h = 110 + hh + ch * len(rows_labels) + (extra[0] if extra else 30)
    img = Image.new("RGB", (w, h), fill)
    d = ImageDraw.Draw(img)
    d.text((20, 25), title, font=font(SANS_B, 26), fill="black")
    x0, y0 = 20, 90
    d.rectangle([x0, y0, x0 + lw, y0 + hh], outline="black", width=1)
    for i, lines in enumerate(header_lines):
        x = x0 + lw + i * cw
        d.rectangle([x, y0, x + cw, y0 + hh], outline="black", width=1)
        for k, ln in enumerate(lines):
            tw = d.textlength(ln, font=f_head)
            d.text(
                (x + cw / 2 - tw / 2, y0 + 8 + k * (f_head.size + 6)),
                ln,
                font=f_head,
                fill="black",
            )
    for r, lab in enumerate(rows_labels):
        y = y0 + hh + r * ch
        d.rectangle([x0, y, x0 + lw, y + ch], outline="black", width=1)
        d.text((x0 + 12, y + ch / 2 - 12), lab, font=f_head, fill="black")
        for i in range(ncol):
            d.rectangle(
                [x0 + lw + i * cw, y, x0 + lw + (i + 1) * cw, y + ch],
                outline="black",
                width=1,
            )
    for (r, c, span), lines in cells.items():
        x, y = x0 + lw + c * cw, y0 + hh + r * ch
        d.rectangle([x, y, x + cw * span, y + ch], outline="black", width=1, fill=fill)
        for k, ln in enumerate(lines):
            tw = d.textlength(ln, font=f_cell)
            d.text(
                (x + cw * span / 2 - tw / 2, y + 8 + k * (f_cell.size + 5)),
                ln,
                font=f_cell,
                fill="black",
            )
    if extra:
        extra[1](d, x0, y0 + hh + ch * len(rows_labels) + 30)
    return img


def tuning(out):
    """The formats the parser is developed against."""
    np.random.seed(7)
    fixtures = {}
    g = draw_grid()
    g.save(out / "f1_grid_clean.png")
    fixtures["f1_grid_clean.png"] = {
        "format": "grid, days as rows, portal screenshot",
        "classes": grid_truth(),
    }
    photo(g).save(out / "f2_grid_photo.jpg", quality=70)
    fixtures["f2_grid_photo.jpg"] = {
        "format": "f1 printed and photographed (tilt, perspective, blur, noise, uneven light)",
        "classes": grid_truth(),
    }
    whatsapp(g).save(out / "f3_grid_whatsapp.jpg", quality=35)
    fixtures["f3_grid_whatsapp.jpg"] = {
        "format": "f1 forwarded on WhatsApp (half size, JPEG q35)",
        "classes": grid_truth(),
    }
    t_img, t_truth = transposed()
    t_img.save(out / "f4_transposed.png")
    fixtures["f4_transposed.png"] = {
        "format": "grid, days as columns, 12-hour dotted times without am/pm, full names",
        "classes": t_truth,
    }
    dl_img, dl_truth = dark_list()
    dl_img.save(out / "f5_dark_app_list.png")
    fixtures["f5_dark_app_list.png"] = {
        "format": "dark-mode phone app list, 12-hour AM/PM",
        "classes": dl_truth,
    }
    lg = draw_grid(with_rooms=False, legend=True)
    lg.save(out / "f6_codes_with_legend.png")
    fixtures["f6_codes_with_legend.png"] = {
        "format": "grid with codes only; names and rooms in a legend below",
        "classes": grid_truth(),
    }
    return fixtures


def heldout(out):
    """Written after the spike parser was frozen: formats it was not tuned on."""
    np.random.seed(11)
    fixtures = {}

    # H1: two-line "9:00 AM / to / 9:55 AM" headers, three-line cells with faculty initials
    times = [
        ("9:00 AM", "9:55 AM", "09:00", "09:55"),
        ("9:55 AM", "10:50 AM", "09:55", "10:50"),
        ("11:05 AM", "12:00 PM", "11:05", "12:00"),
        ("12:00 PM", "12:55 PM", "12:00", "12:55"),
        ("1:45 PM", "2:40 PM", "13:45", "14:40"),
        ("2:40 PM", "3:35 PM", "14:40", "15:35"),
    ]
    subs = [
        ("Machine Learning", "R-401", "(PKS)"),
        ("Compiler Design", "R-402", "(AMR)"),
        ("Cloud Computing", "R-110", "(SN)"),
        ("Soft Skills", "SEM-HALL", "(VR)"),
    ]
    plan = {
        0: [(0, 0), (1, 1), (4, 2)],
        1: [(2, 3), (3, 0)],
        2: [(0, 1), (5, 2)],
        3: [(1, 0), (2, 2), (4, 1)],
        4: [(0, 3), (3, 1)],
    }
    cells, truth = {}, []
    for r, items in plan.items():
        for c, s in items:
            cells[(r, c, 1)] = list(subs[s])
            truth.append(
                {
                    "weekday": r + 1,
                    "start": times[c][2],
                    "end": times[c][3],
                    "subject": subs[s][0],
                    "subject_name": subs[s][0],
                    "classroom": subs[s][1],
                }
            )
    img = grid(
        [(a, "to", b) for a, b, _, _ in times],
        DAYS[:5],
        cells,
        200,
        110,
        160,
        100,
        "M.Tech AI - Sem I - Weekly Schedule",
        font(SANS, 18),
        font(SANS, 18),
    )
    img.save(out / "h1_multiline_headers.png")
    fixtures["h1_multiline_headers.png"] = {
        "format": "two-line AM/PM headers ('9:00 AM / to / 9:55 AM'), 3-line cells with faculty initials",
        "classes": truth,
    }

    # H2: period numbers only; timings in a separate table below
    pt = [
        ("I", "08:45", "09:40"),
        ("II", "09:40", "10:35"),
        ("III", "10:50", "11:45"),
        ("IV", "11:45", "12:40"),
        ("V", "13:30", "14:25"),
        ("VI", "14:25", "15:20"),
    ]
    subs2 = [
        ("Thermodynamics", "M-12"),
        ("Fluid Mechanics", "M-14"),
        ("Machine Drawing", "D-HALL"),
        ("Workshop", "WS-1"),
    ]
    plan2 = {
        0: [(0, 0), (2, 1)],
        1: [(1, 2), (4, 0)],
        2: [(0, 1), (3, 0)],
        3: [(2, 2), (5, 1)],
        4: [(1, 0)],
        5: [(0, 1)],
    }
    cells, truth = {}, []
    for r, items in plan2.items():
        for c, s in items:
            cells[(r, c, 1)] = list(subs2[s])
            truth.append(
                {
                    "weekday": r + 1,
                    "start": pt[c][1],
                    "end": pt[c][2],
                    "subject": subs2[s][0],
                    "subject_name": subs2[s][0],
                    "classroom": subs2[s][1],
                }
            )

    def timing_table(d, x, y):
        d.text((x, y), "Period timings:", font=font(SANS_B, 20), fill="black")
        for k, (n, a, b) in enumerate(pt):
            d.text(
                (x + 20 + (k % 3) * 300, y + 36 + (k // 3) * 32),
                f"Period {n}: {a} - {b}",
                font=font(SANS, 19),
                fill="black",
            )

    img = grid(
        [(n,) for n, _, _ in pt],
        DAYS,
        cells,
        200,
        90,
        160,
        50,
        "Mechanical Engg. 2nd Year Timetable",
        font(SANS_B, 20),
        font(SANS, 18),
        extra=(130, timing_table),
    )
    img.save(out / "h2_period_numbers.png")
    fixtures["h2_period_numbers.png"] = {
        "format": "period numbers (I-VI) in the header; timings in a separate table",
        "classes": truth,
    }

    # H3: transposed grid with serif font, photographed
    rows3 = [
        ("8:00-8:50", "08:00", "08:50"),
        ("8:50-9:40", "08:50", "09:40"),
        ("9:40-10:30", "09:40", "10:30"),
        ("10:45-11:35", "10:45", "11:35"),
        ("11:35-12:25", "11:35", "12:25"),
    ]
    subs3 = [
        ("Organic Chemistry", "C-101"),
        ("Physical Chemistry", "C-102"),
        ("Biochemistry", "B-201"),
        ("Statistics", "LT-3"),
    ]
    plan3 = {
        0: [(0, 0), (2, 1)],
        1: [(1, 2), (3, 3)],
        2: [(0, 1), (4, 0)],
        3: [(2, 3)],
        4: [(1, 0), (3, 2)],
    }
    cells, truth = {}, []
    for d_, items in plan3.items():
        for r, s in items:
            cells[(r, d_, 1)] = list(subs3[s])
            truth.append(
                {
                    "weekday": d_ + 1,
                    "start": rows3[r][1],
                    "end": rows3[r][2],
                    "subject": subs3[s][0],
                    "subject_name": subs3[s][0],
                    "classroom": subs3[s][1],
                }
            )
    img = grid(
        [(d,) for d in DAYS[:5]],
        [r[0] for r in rows3],
        cells,
        230,
        90,
        170,
        50,
        "B.Sc. Chemistry (Hons) Sem V",
        font(SERIF, 20),
        font(SERIF, 19),
        fill=(255, 253, 245),
    )
    photo(img).save(out / "h3_transposed_photo.jpg", quality=65)
    fixtures["h3_transposed_photo.jpg"] = {
        "format": "days as columns, serif font, photographed",
        "classes": truth,
    }

    # H4: MON/TUE labels, 3-period lab, batch-split lab cell, small text
    pt4 = [
        ("9.00-9.50", "09:00", "09:50"),
        ("9.50-10.40", "09:50", "10:40"),
        ("10.40-11.30", "10:40", "11:30"),
        ("11.30-12.20", "11:30", "12:20"),
        ("1.10-2.00", "13:10", "14:00"),
        ("2.00-2.50", "14:00", "14:50"),
        ("2.50-3.40", "14:50", "15:40"),
    ]
    cells = {
        (0, 0, 1): ["DS (L)", "F-21"],
        (0, 1, 1): ["OOP (L)", "F-21"],
        (0, 4, 3): ["B1: DS LAB / B2: OOP LAB", "LAB-3"],
        (1, 2, 1): ["COA (L)", "F-22"],
        (1, 3, 1): ["DS (T)", "F-22"],
        (2, 0, 1): ["OOP (L)", "F-21"],
        (2, 1, 1): ["COA (L)", "F-21"],
        (2, 5, 1): ["DS (L)", "F-23"],
        (3, 4, 3): ["B1: OOP LAB / B2: DS LAB", "LAB-3"],
        (4, 0, 1): ["COA (T)", "F-22"],
        (4, 2, 1): ["DS (L)", "F-21"],
    }
    truth = []
    for (r, c, span), lines in cells.items():
        truth.append(
            {
                "weekday": r + 1,
                "start": pt4[c][1],
                "end": pt4[c + span - 1][2],
                "subject": lines[0],
                "subject_name": lines[0],
                "classroom": lines[1],
            }
        )
    img = grid(
        [(p[0],) for p in pt4],
        ["MON", "TUE", "WED", "THU", "FRI"],
        cells,
        120,
        60,
        70,
        34,
        "CSE-A II Sem",
        font(SANS, 12),
        font(SANS, 12),
    )
    img.save(out / "h4_small_batch_split.png")
    fixtures["h4_small_batch_split.png"] = {
        "format": "MON/TUE labels, 12px text, 3-period labs, batch-split cells (B1/B2)",
        "classes": truth,
    }

    return fixtures


def _truth(fixtures):
    """Truth rows in the milestone 9 save shape. A code-only grid accepts
    either the course code or its full name as the subject."""
    cases = []
    for name, spec in fixtures.items():
        rows = []
        for c in spec["classes"]:
            row = {k: c[k] for k in ("weekday", "start", "end", "subject", "classroom")}
            if c["subject_name"] != c["subject"]:
                row["subject_accept"] = [c["subject_name"]]
            rows.append(row)
        cases.append({"file": name, "format": spec["format"], "classes": rows})
    return {"cases": cases}


def main():
    random.seed(7)
    for split, build in (("tuning", tuning), ("heldout", heldout)):
        out = ROOT / split
        out.mkdir(parents=True, exist_ok=True)
        fixtures = build(out)
        (out / "truth.json").write_text(json.dumps(_truth(fixtures), indent=2) + "\n")
        print(split, {k: len(v["classes"]) for k, v in fixtures.items()})


if __name__ == "__main__":
    main()
