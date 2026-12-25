"""Setzt die neun Funktionsblätter des Hauptplatinen-Schaltplans auf eine einzige A2-Seite (Vektor, nichts neu gezeichnet).
Aufruf aus der Repo-Wurzel: ./project hw run "python3 hardware/motion-one/scripts/electronics/schaltplan_einseitig.py"
Quelle: electronics/exports/SCHALTPLAN_r4.pdf (Seiten 2 bis 10). Gleiche Netznamen sind verbunden, darum entfällt das Übersichtsblatt."""
import glob, os, re, shutil, subprocess, tempfile
import numpy as np
from PIL import Image

EXP = os.path.abspath("hardware/motion-one/electronics/exports")
SRC, OUT = f"{EXP}/SCHALTPLAN_r4.pdf", f"{EXP}/SCHALTPLAN_r4_EINE_SEITE.pdf"
DPI, MM = 100, 72 / 25.4
W, H = 594.0, 420.0  # A2 quer, mm
MARGIN, GAP, HEAD, TITLE = 9.0, 4.0, 14.0, 7.0
ROWS = [  # von der Buchse über den Akku zum Prozessor, darunter Sensor und Bedienung
    [(2, "1 USB-C und ESD-Schutz"), (3, "2 Akku laden"), (4, "3 Akkuschutz")],
    [(5, "4 Umschaltung, Schalter, 3,3 V"), (6, "5 Prozessor nRF52840 mit Funk")],
    [(7, "6 Akku messen"), (8, "7 Bewegungssensor"), (9, "8 Motor und Summer"), (10, "9 LED und Erweiterungsstecker")],
]


def content(tmp, page):
    """Rechteck des gezeichneten Inhalts in mm (x0, y0, x1, y1 von oben links), ohne Rahmen, Schriftfeld und Blatttitel."""
    subprocess.run(["pdftoppm", "-r", str(DPI), "-f", str(page), "-l", str(page), "-gray", SRC, f"{tmp}/s{page}"], check=True)
    a = np.array(Image.open(glob.glob(f"{tmp}/s{page}-*.pgm")[0])).astype(int)
    px = DPI / 25.4
    h, w = a.shape
    ink = np.abs(a - a[3, 3]) > 25
    edge = int(13 * px)
    ink[: int(17 * px)] = ink[-edge:] = False
    ink[:, :edge] = ink[:, -edge:] = False
    ink[h - int(46 * px):, w - int(122 * px):] = False
    ys, xs = np.where(ink.any(1))[0], np.where(ink.any(0))[0]
    pad = 2.5
    floor = h / px - (45 if ys[-1] < h - int(46 * px) else 13)
    return max(13.5, xs[0] / px - pad), ys[0] / px - pad, xs[-1] / px + pad, min(floor, ys[-1] / px + pad), h / px


with tempfile.TemporaryDirectory() as tmp:
    box = {p: content(tmp, p) for row in ROWS for p, _ in row}
    size = lambda p: (box[p][2] - box[p][0], box[p][3] - box[p][1])
    usable = lambda row: W - 2 * MARGIN - GAP * (len(row) - 1)
    fit = [usable(r) / sum(size(p)[0] for p, _ in r) for r in ROWS]
    tall = [f * max(size(p)[1] for p, _ in r) for f, r in zip(fit, ROWS)]
    shrink = min(1, (H - 2 * MARGIN - HEAD - len(ROWS) * TITLE - GAP * (len(ROWS) - 1)) / sum(tall))
    tex, y = [], H - MARGIN - HEAD
    for row, f, t in zip(ROWS, fit, tall):
        k, rh = f * shrink, TITLE + t * shrink
        extra = (usable(row) - k * sum(size(p)[0] for p, _ in row)) / len(row)
        x = MARGIN
        for p, name in row:
            w, h = (k * v for v in size(p))
            x0, y0, x1, y1, ph = box[p]
            vp = " ".join(f"{v * MM:.2f}" for v in (x0, ph - y1, x1, ph - y0))
            tex.append(rf"\put({x:.2f},{y - rh:.2f}){{\color[HTML]{{F5F4EF}}\rule{{{w + extra:.2f}mm}}{{{rh:.2f}mm}}}}")
            tex.append(rf"\put({x + 2.5:.2f},{y - 5:.2f}){{\sffamily\bfseries\large {name}}}")
            tex.append(rf"\put({x + extra / 2:.2f},{y - TITLE - (rh - TITLE - h) / 2 - h:.2f}){{\includegraphics[page={p},viewport={vp},clip,width={w:.2f}mm]{{q.pdf}}}}")
            tex.append(rf"\put({x:.2f},{y - rh:.2f}){{\framebox({w + extra:.2f},{rh:.2f}){{}}}}")
            x += w + extra + GAP
        y -= rh + GAP
    shutil.copy(SRC, f"{tmp}/q.pdf")
    open(f"{tmp}/s.tex", "w").write(rf"""\documentclass{{article}}\usepackage{{graphicx}}\usepackage{{xcolor}}\usepackage{{fontspec}}\setsansfont{{DejaVu Sans}}
\usepackage[paperwidth={W}mm,paperheight={H}mm,margin=0mm]{{geometry}}\pagestyle{{empty}}\parindent0pt\topskip0pt
\begin{{document}}\setlength{{\unitlength}}{{1mm}}\begin{{picture}}({W},{H - 1})(0,1)
\put({MARGIN},{H - MARGIN - 7}){{\sffamily\bfseries\LARGE Motion One: Schaltplan der Hauptplatine r4 auf einer Seite}}
\put({W - MARGIN},{H - MARGIN - 7}){{\makebox(0,0)[br]{{\sffamily Gleiche Netznamen sind verbunden. Digital geprüft, noch nicht gebaut.}}}}
{chr(10).join(tex)}
\end{{picture}}\end{{document}}""")
    r = subprocess.run(["xelatex", "-interaction=nonstopmode", "s.tex"], cwd=tmp, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stdout[-2000:])
    shutil.copy(f"{tmp}/s.pdf", OUT)

lost = []  # Wörter ausserhalb der Ausschnitte: nur Rahmen, Schriftfeld und Blatttitel dürfen fehlen
for p, (x0, y0, x1, y1, ph) in box.items():
    xml = subprocess.run(["pdftotext", "-bbox", "-f", str(p), "-l", str(p), SRC, "-"], capture_output=True, text=True, check=True).stdout
    pw = float(re.search(r'<page width="([\d.]+)', xml)[1]) / MM
    for a, b, c, d, word in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', xml):
        a, b, c, d = (float(v) / MM for v in (a, b, c, d))
        frame = d < 17 or c < 13 or a > pw - 13 or b > ph - 13 or (a > pw - 122 and b > ph - 46)
        if not frame and not (a >= x0 and c <= x1 and b >= y0 and d <= y1):
            lost.append(f"{p}:{word}")
print("Verkleinerung je Zeile", " ".join("%.2f" % (f * shrink) for f in fit), "| abgeschnitten:", " ".join(lost) or "nichts")
raise SystemExit(bool(lost))
