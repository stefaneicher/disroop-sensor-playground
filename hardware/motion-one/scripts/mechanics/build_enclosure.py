"""Disroop Motion One - parametrisches Gehaeuse (CadQuery/OCC). Alle Masse aus params.py.
Aufruf (Repo-Root): ./project hw run "python3 hardware/motion-one/scripts/mechanics/build_enclosure.py"
Ausgaben: mechanics/cad/*.step (Geraetekoordinaten), mechanics/print/*.stl|.3mf (Druckorientierung), mechanics/cad/cad_results.json"""
import json, math, os, sys, time
import numpy as np
import cadquery as cq
from scipy.interpolate import PchipInterpolator

sys.path.insert(0, os.path.dirname(__file__))
import params as P

DEV = "hardware/motion-one"
OUT = os.environ.get("MO_OUT", DEV)   # F-08: Ausgabe nach /tmp moeglich (danach zurueckkopieren)
CAD, PRN = f"{OUT}/mechanics/cad", f"{OUT}/mechanics/print"
V = cq.Vector
FAST = "--fast" in sys.argv          # F-08: nur Vorschau (grobe Tessellierung, kein STEP); Release unveraendert
BATCH_ENV = os.environ.get("MO_BATCH", "0") == "1"   # F-08/r4: Booleans gesammelt NUR fuer Unterschalen (Oberschale +9 % Fehler)
BATCH = False                                         # aktiv je Teil, gesetzt in _build_part
FUZZY = float(os.environ.get("MO_FUZZY", "0"))   # mm, OCC-Fuzzy-Wert (0 = aus, Baseline)
NPROC = int(os.environ.get("MO_NPROC", "1"))     # F-08: Prozesse fuer Teile (7 GB RAM -> max. 4)
TIMES = []
_T0 = time.perf_counter()


def tick(label):
    TIMES.append((label, round(time.perf_counter() - _T0, 2), os.getpid()))
    print(f"[t] {TIMES[-1][1]:8.1f}s {label}", flush=True)


try:   # F-08: OCC-Booleans mehrkernig
    from OCP.BOPAlgo import BOPAlgo_Options
    BOPAlgo_Options.SetParallelMode_s(os.environ.get("MO_OCCPAR", "0") == "1")
except Exception as _e:
    print("WARNUNG OCC-Parallelmodus nicht verfuegbar:", _e)

_fa, _fbt, _fbb = (PchipInterpolator(P.PX, v) for v in (P.PA, P.PBT, P.PBB))


def end_scale(x):
    u = max(P.R_END - x, x - (P.L - P.R_END), 0.0)
    return P.S_END0 + (1 - P.S_END0) * math.sqrt(max(0.0, 1 - (u / P.R_END) ** 2))


def dims(x):
    xc = min(max(x, P.PX[0]), P.PX[-1])
    s = end_scale(x)
    return float(_fa(xc)) * s, float(_fbt(xc)) * s, float(_fbb(xc)) * s


def thumb(x, y):
    t = P.THUMB
    return t["depth"] * math.exp(-((x - t["x"]) / t["sx"]) ** 2 - (y / t["sy"]) ** 2)


def wave(x, y):
    w = P.WAVE
    if not (w["x0"] < x < w["x1"]):
        return 0.0
    ramp = min(1.0, (x - w["x0"]) / 8.0, (w["x1"] - x) / 8.0)
    win = math.sin(0.5 * math.pi * ramp) ** 2
    return w["amp"] * math.sin(2 * math.pi * (x - w["x0"]) / w["pitch"]) * win * math.exp(-(y / w["sy"]) ** 2)


def section(x, off=0.0, scale=1.0, n=P.NPTS):
    """Querschnitt (y,z) bei x: Superellipse oben/unten getrennt, Daumenmulde oben, Fingerwellen unten,
    optional um 'off' nach innen versetzt (Innenkontur) und skaliert."""
    a, bt, bb = dims(x)
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        y = a * math.copysign(abs(c) ** (2 / P.N_SE), c)
        if s >= 0:
            z = bt * abs(s) ** (2 / P.N_SE)
            z -= thumb(x, y) * z / bt
        else:
            z = -bb * abs(s) ** (2 / P.N_SE)
            z += wave(x, y) * (-z) / bb
        pts.append((y, z))
    p = np.array(pts)
    if off:
        d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        nrm = np.stack([d[:, 1], -d[:, 0]], 1)   # Aussennormale (Umlauf gegen Uhrzeiger)
        nrm /= np.linalg.norm(nrm, axis=1)[:, None]
        p = p - off * nrm
        p[0, 1] = p[n // 2, 1] = 0.0   # Trennebene exakt an breitester Stelle
    return p * scale


def z_top_out(x, y=0.0):
    a, bt, _ = dims(x)
    z = bt * max(0.0, 1 - (abs(y) / a) ** P.N_SE) ** (1 / P.N_SE)
    return z - thumb(x, y) * z / bt


def z_bot_out(x, y=0.0):
    a, _, bb = dims(x)
    z = -bb * max(0.0, 1 - (abs(y) / a) ** P.N_SE) ** (1 / P.N_SE)
    return z + wave(x, y) * (-z) / bb


def stations(x0, x1, dense):
    th = np.linspace(0, math.pi / 2, 7)
    e0 = x0 + dense * (1 - np.cos(th))
    e1 = x1 - dense * (1 - np.cos(th))
    mid = np.arange(x0 + dense + 4.0, x1 - dense - 2.0, 4.0)
    return np.unique(np.round(np.concatenate([e0, mid, e1[::-1]]), 4))


def loft(xs, fn):
    wires = []
    for x in xs:
        p = fn(x)
        e = cq.Edge.makeSpline([V(x, float(y), float(z)) for y, z in p], periodic=True)
        wires.append(cq.Wire.assembleEdges([e]))
    return cq.Solid.makeLoft(wires, ruled=False)


def outer_solid():
    return loft(stations(0.0, P.L, P.R_END), lambda x: section(x))


def inner_solid():
    x0, x1 = P.IN_END, P.L - P.IN_END
    sc0, lt = P.IN_TAPER

    def fn(x):
        u = min(x - x0, x1 - x)
        sc = sc0 + (1 - sc0) * math.sin(0.5 * math.pi * min(1.0, u / lt))
        return section(x, off=P.W, scale=sc)
    return loft(stations(x0, x1, lt), fn)


def box(x0, x1, y0, y1, z0, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def cyl(x, y, z0, z1, d):
    return cq.Solid.makeCylinder(d / 2, z1 - z0, V(x, y, z0), V(0, 0, 1))


def safe_clean(s):
    c = s.clean()
    return c if c.isValid() and c.Volume() > 0.99 * s.Volume() else s


def fuse_all(base, parts):
    parts = [p for p in parts if p.Volume() >= 1e-6]
    if BATCH and len(parts) > 1:
        try:
            r = base.fuse(*parts, tol=FUZZY or None)
            r = r if r.isValid() else r.fix()
            if r.isValid() and base.Volume() - 1e-3 <= r.Volume() <= base.Volume() + sum(p.Volume() for p in parts) + 1e-3 \
                    and len(r.Solids()) <= len(base.Solids()):
                return safe_clean(r)
        except Exception as e:
            print("  Batch-Fusion fehlgeschlagen, Schleife:", e)
        print("  Batch-Fusion verworfen -> Schleife")
    for p in parts:
        if p.Volume() < 1e-6:
            continue
        r = base.fuse(p, tol=FUZZY or None)
        if not r.isValid():
            r = r.fix()
        if r.isValid() and base.Volume() - 1e-3 <= r.Volume() <= base.Volume() + p.Volume() + 1e-3:
            base = r
        else:
            print("WARNUNG Fusion verworfen:", p.Center())
    return safe_clean(base)


def cut_all(base, parts):
    if BATCH and len(parts) > 1:
        try:
            r = base.cut(*parts, tol=FUZZY or None)
            r = r if r.isValid() else r.fix()
            if r.isValid() and 1 < r.Volume() <= base.Volume() + 1e-3 and len(r.Solids()) <= len(base.Solids()):
                return safe_clean(r)
        except Exception as e:
            print("  Batch-Schnitt fehlgeschlagen, Schleife:", e)
        print("  Batch-Schnitt verworfen -> Schleife")
    for p in parts:
        try:
            r = base.cut(p, tol=FUZZY or None)
            if not r.isValid():
                r = r.fix()
        except ValueError as e:
            print("WARNUNG Schnitt fehlgeschlagen:", p.Center(), e)
            continue
        if not (r.isValid() and 1 < r.Volume() <= base.Volume() + 1e-3):
            print(f"  Diagnose Schnitt {p.Center()}: valid={r.isValid()} V={r.Volume():.1f} base={base.Volume():.1f}")
            bb = p.BoundingBox(); xs = np.linspace(bb.xmin - 0.01, bb.xmax + 0.01, 5); rr = base; ok = True
            for i in range(4):   # Fallback: Schnittkoerper in 4 x-Scheiben (OCC-Tangentialfaelle)
                try:
                    t = rr.cut(p.intersect(box(xs[i], xs[i + 1] + 0.0013, -50, 50, -50, 50)))
                    t = t if t.isValid() else t.fix()
                except ValueError:
                    ok = False; break
                if t.isValid() and 1 < t.Volume() <= rr.Volume() + 1e-3:
                    rr = t
                else:
                    ok = False; break
            if ok:
                r = rr; print("  Schnitt in Scheiben OK:", p.Center())
        if r.isValid() and 1 < r.Volume() <= base.Volume() + 1e-3:
            base = r
        else:
            print("WARNUNG Schnitt verworfen:", p.Center())
    return safe_clean(base)


def clip_all(adds, o):
    """F-08: alle Zusatzkoerper in EINEM Intersect gegen die Loft-Aussenhaut (Compound); Fallback einzeln."""
    if BATCH and len(adds) > 1:
        try:
            r = cq.Compound.makeCompound(adds).intersect(o)
            sol = r.Solids()
            ref = sum(a.Volume() for a in adds)
            if r.isValid() and 0 < r.Volume() <= ref + 1e-3:
                return list(sol)
        except Exception as e:
            print("  Batch-Intersect fehlgeschlagen:", e)
    return [a.intersect(o) for a in adds]


def load_board():
    """F-08: Board-STEP r3 einmal importieren, als BREP cachen (Schluessel SHA-256 der STEP-Datei)."""
    import hashlib
    src = P.BOARD_STEP if os.path.exists(P.BOARD_STEP) else f"{DEV}/{P.BOARD_STEP}"
    h = hashlib.sha256(open(src, "rb").read()).hexdigest()[:16]
    cdir = os.environ.get("MO_CACHE", "/tmp/mo_cache"); os.makedirs(cdir, exist_ok=True)
    cf = f"{cdir}/board_{h}.brep"
    if os.path.exists(cf):
        return cq.Shape.importBrep(cf)
    c = cq.Compound.makeCompound(cq.importers.importStep(src).solids().vals())
    c.exportBrep(cf)
    return c


BX = P.BOARD_X0          # Board-Ursprung x (Geraet)
BCY = P.BOARD_W / 2      # Board-Mittellinie y=0


def dev(bxy):
    return BX + bxy[0], bxy[1] - BCY


BTN, LED, BUZ, BLE = dev(P.BUTTON_XY), dev(P.LED_XY), dev(P.BUZZER_XY), dev(P.BLE_XY)
USB_Z = P.USB_ZTOP / 2   # r3: Durchbruch mittig zwischen z=0 und J1-Oberkante (Board-STEP)


def usb_cuts(rd=None):
    sw, sh = P.USB_SLOT
    rw, rh, rd0 = P.USB_RECESS; rd = rd or rd0
    return [box(-2, BX + 1.0, -sw / 2, sw / 2, USB_Z - sh / 2, USB_Z + sh / 2),
            box(-2, rd, -rw / 2, rw / 2, P.USB_RECESS_ZC - rh / 2, P.USB_RECESS_ZC + rh / 2)]


J5 = dev(P.J5_XY)        # r4 Erweiterungsstecker (Geraet x 63.1, y -9.15), Kante y=-BCY


def j5_cuts():
    """r4: Kabeldurchfuehrung J5 (Stecker bleibt innen): Schlitz durch die Wand, Steckertasche innen, 45-Grad-Fase aussen."""
    x = J5[0]; w, z0, z1 = P.J5_SLOT
    pw, pz0, pz1, pd = P.J5_POCKET
    c = P.J5_CHAMF[0]
    yo = -dims(x)[0]                       # Aussenkontur Trennebene (B)
    zc, hz = (z0 + z1) / 2, (z1 - z0) / 2
    slot = box(x - w / 2, x + w / 2, yo - 3, -BCY + 0.5, z0, z1)
    pocket = box(x - pw / 2, x + pw / 2, -BCY - pd + 0.5, -BCY + 0.5, pz0, pz1)
    def rect(y, e):
        return cq.Wire.makePolygon([V(x - w / 2 - e, y, zc - hz - e), V(x + w / 2 + e, y, zc - hz - e),
                                    V(x + w / 2 + e, y, zc + hz + e), V(x - w / 2 - e, y, zc + hz + e)], close=True)
    fase = cq.Solid.makeLoft([rect(yo - 1.0, c + 1.0), rect(yo + c, 0.0)], True)
    # Fase: Loft UND Prisma ergeben im OCC-Cut ein negatives dV (Volumen steigt) -> Fase vorerst weggelassen (Probe j5_probe.py)
    return [slot, pocket] + ([fase] if os.environ.get('MO_J5_FASE') == '1' else [])


def cap_geom():
    """Tastenkappe in Geraetekoordinaten: Stoessel, 45-Grad-Kegel + Kragen (Verliersicherung), Koerper, Kuppe."""
    x, y = BTN
    z_in = z_top_out(x) - P.W
    z_sw = P.BUTTON_SW[2] + P.CAP_TRAVEL_GAP
    z_fl_top = z_in - 0.2
    fl_h, cone_h = 0.6, (P.CAP_FLANGE_D - P.CAP_D) / 2
    z_top = z_top_out(x) + P.CAP_PROUD
    body = cyl(x, y, z_fl_top - 0.01, z_top, P.CAP_D)
    cone = cq.Solid.makeCone(P.CAP_FLANGE_D / 2, P.CAP_D / 2, cone_h, V(x, y, z_fl_top - cone_h), V(0, 0, 1))
    fl = cyl(x, y, z_fl_top - cone_h - fl_h, z_fl_top - cone_h + 0.01, P.CAP_FLANGE_D)
    stem = cyl(x, y, z_sw, z_fl_top - cone_h - fl_h + 0.01, P.CAP_STEM_D)
    c = fuse_all(body, [cone, fl, stem])
    c = cq.Workplane().add(c).faces(">Z").edges().fillet(1.0).val()
    return c, dict(z_switch_gap=z_sw, z_flange_top=z_fl_top, z_top=z_top, z_inner_ceiling=z_in)


def lightpipe_geom():
    x, y = LED
    z_in = z_top_out(x) - P.W
    z0 = P.LED_SZ[2] + P.LP_GAP
    z_top = z_top_out(x) + P.LP_PROUD
    zc = z_in - 0.2
    cone_h = (P.LP_COLLAR_D - P.LP_D) / 2
    rod = cyl(x, y, z0, z_top, P.LP_D)
    cone = cq.Solid.makeCone(P.LP_COLLAR_D / 2, P.LP_D / 2, cone_h, V(x, y, zc - cone_h), V(0, 0, 1))
    col = cyl(x, y, zc - cone_h - 0.8, zc - cone_h + 0.01, P.LP_COLLAR_D)
    return fuse_all(rod, [cone, col]), dict(z_bottom=z0, z_top=z_top)


def _yz_prism(x0, x1, pts):
    """Prisma laengs x aus Polygon in (y, z)."""
    return cq.Workplane("YZ", origin=(x0, 0, 0)).polyline(pts).close().extrude(x1 - x0).val()


def slider_geom():
    """r4-Pad (2026-11-09): Schieber (Griffkappe) fuer SW1: Schaft im Fenster, Rillen-Griff aussen, Kragen innen
    (liegt mit SLIDER_PAD_CLR an der planen Pad-Flaeche an, 45-Grad-Dach unter der oberen Fuehrungsleiste,
    Unterkante SLIDER_SIDE_CLR ueber der unteren Leiste), Hebelschlitz (Grund SLIDER_PAD_CLR hinter der Hebelspitze
    -> Kragen gefangen zwischen Pad und Hebel). Einbaulage Mittelstellung (Geraetekoordinaten)."""
    S = P.SLIDER; G = P.SLIDER_GUIDE; sx = dev(P.SW1_XY)[0]
    hw = P.SW1_WIN[0] / 2
    a_max = max(dims(sx + d)[0] for d in np.linspace(-hw - S["travel"], hw + S["travel"], 9))
    y_g0 = a_max + 0.1; y_g1 = y_g0 + S["grip_t"] + 0.3
    sw = S["shaft_w"] / 2; cw = S["collar_w"] / 2
    y_f1 = G["y_f1"]; z0 = G["z0"]
    shaft = box(sx - sw, sx + sw, S["y_in"], y_g0 + 0.2, z0, S["z_shaft"])
    collar = box(sx - cw, sx + cw, S["y_in"], y_f1, z0, G["z1"])
    y_pad = y_f1 + P.SLIDER_PAD_CLR
    zr = lambda y: G["rail_z"] + (y_pad - y) - P.SLIDER_SIDE_CLR * math.sqrt(2)   # Dachebene parallel Leisten-Unterseite
    ya, yb = S["y_in"] - 1, y_f1 + 1
    collar = collar.cut(_yz_prism(sx - cw - 1, sx + cw + 1, [(ya, zr(ya)), (yb, zr(yb)), (yb, 10), (ya, 10)]))
    zl = lambda y: G["lip_z"] + (y - (y_pad - G["rail_over"])) + P.SLIDER_SIDE_CLR * math.sqrt(2)   # Unterkante parallel untere Leiste
    collar = collar.cut(_yz_prism(sx - cw - 1, sx + cw + 1, [(ya, zl(ya)), (yb, zl(yb)), (yb, -1), (ya, -1)]))
    gw = S["grip_w"] / 2
    grip = box(sx - gw, sx + gw, y_g0, y_g1, G["grip_z0"], 4.4)
    s = fuse_all(shaft, [collar, grip])
    lv = P.SW1_LEVER
    s = s.cut(box(sx - S["slot_w"] / 2, sx + S["slot_w"] / 2, S["y_in"] - 0.1, lv["y_tip"] + P.SLIDER_PAD_CLR, lv["z0"] - 0.2, lv["z1"] + 0.2))
    cuts = []
    for k in range(S["n_groove"]):
        gx = sx + (k - (S["n_groove"] - 1) / 2) * S["groove_pitch"]
        cuts.append(box(gx - S["groove_w"] / 2, gx + S["groove_w"] / 2, y_g1 - S["groove_d"], y_g1 + 1, -1.0, 4.5))
    for sg, kind in ((-1, 'I'), (1, 'O')):   # Praegung 0.4 mm auf Griffoberseite: I = ein, O = aus (ANNAHME Zuordnung)
        mx = sx + sg * 3.8
        if kind == 'I':
            cuts.append(box(mx - 0.3, mx + 0.3, y_g0 + 0.3, y_g1 - 0.3, 4.0, 4.5))
        else:
            cuts.append(cq.Solid.makeCylinder(0.6, 0.5, V(mx, (y_g0 + y_g1) / 2, 4.0), V(0, 0, 1)).cut(cq.Solid.makeCylinder(0.25, 0.5, V(mx, (y_g0 + y_g1) / 2, 4.0), V(0, 0, 1))))
    s = cut_all(s, cuts)
    return s, dict(y_foot1=y_f1, y_pad=y_pad, x=sx, y_grip0=y_g0, y_grip1=y_g1, a_max=a_max, pad_x=slider_pad_x())


def slider_pad_x():
    S = P.SLIDER; sx = dev(P.SW1_XY)[0]
    h = P.SW1_WIN[0] / 2 + S["travel"] + S["collar_w"] / 2
    return sx - h, sx + h


def slider_pad():
    """Oberschale: plane Anlageflaeche y = y_pad (parallel x) ums SW1-Fenster + obere Fuehrungsleiste mit 45-Grad-Unterseite.
    Wird vor dem Fensterschnitt angefuegt (Fenster schneidet durch das Pad)."""
    G = P.SLIDER_GUIDE; x0, x1 = slider_pad_x()
    yp = G["y_f1"] + P.SLIDER_PAD_CLR; zr, ov = G["rail_z"], G["rail_over"]
    zl = G["lip_z"]
    return _yz_prism(x0, x1, [(yp - ov, 0.02), (30, 0.02), (30, 8.0), (yp - ov, 8.0), (yp - ov, zr + ov), (yp, zr),
                              (yp, zl + ov), (yp - ov, zl)])


def slider_pocket():
    """Freiraum Kragen zwischen den Leisten (Komplement des Pad-Profils bis y_in-0.3), ueber pad_x."""
    G = P.SLIDER_GUIDE; x0, x1 = slider_pad_x()
    yp = G["y_f1"] + P.SLIDER_PAD_CLR; zr, ov = G["rail_z"], G["rail_over"]; zl = G["lip_z"]
    yi = P.SLIDER["y_in"] - 0.3
    return _yz_prism(x0, x1, [(yi, zl), (yp - ov, zl), (yp, zl + ov), (yp, zr), (yp - ov, zr + ov), (yi, zr + ov)])


def clip_solids(heads=False):
    """r4-Luecke 2: Schnapphaken Unterschale. Balken (y 13.0..14.0, t=1.0) von der Bodenschale bis ueber Boardoberseite,
    Kopf 0.8 hoch (z 0..0.8), 0.7 mm ueber die Boardkante, Einlauffase oben."""
    C = P.CLIP; out = []
    for sg, x0, x1 in P.CLIPS:
        yb0, yb1 = C["y_beam"], C["y_beam"] + C["t"]
        yh = BCY - C["engage"]
        h = C["head_h"]
        prof = [(yb1, C["z_root"]), (yb0, C["z_root"]), (yb0, 0.0), (yh, 0.0), (yh, h * 0.45), (yh + 0.5, h), (yb0 + 0.3, h), (yb1, h)]
        # Profil in (y,z), Extrusion in x
        w = cq.Workplane("YZ").polyline([(sg * y, z) for y, z in prof]).close().extrude(x1 - x0).translate(V(x0, 0, 0))
        w = w.val()
        out.append(w.intersect(box(x0 - 1, x1 + 1, -30, 30, -0.5, 1)) if heads else w)
    return out


def plan_pts(off, n=240):
    """Draufsicht-Umriss der Trennebene (y = +-a(x)), CCW, um 'off' nach innen versetzt."""
    t = np.linspace(0, math.pi, n)
    xs = P.L / 2 - P.L / 2 * np.cos(t)
    lo = [(x, -dims(x)[0]) for x in xs]
    up = [(x, dims(x)[0]) for x in xs[::-1]]
    a0, a1 = dims(0.0)[0], dims(P.L)[0]
    e1 = [(P.L, y) for y in np.linspace(-a1, a1, 9)[1:-1]]
    e0 = [(0.0, y) for y in np.linspace(a0, -a0, 9)[1:-1]]
    p = np.array(lo + e1 + up + e0)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    nrm = np.stack([d[:, 1], -d[:, 0]], 1)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    return p - off * nrm


_PLAN_W0 = None


def plan_wire(off, z, kind="arc"):
    """Exakter Trennebenen-Umriss (Schnitt OUTER z=0, Spline-Kanten) per offset2D; schneller als Polygon."""
    global _PLAN_W0
    if _PLAN_W0 is None:
        o = OUTER if OUTER is not None else outer_solid()
        sec = o.intersect(box(-5, P.L + 5, -40, 40, -0.001, 0.001))
        f = [fa for fa in sec.Faces() if abs(fa.Center().z - 0.001) < 1e-3 and fa.normalAt().z > 0.5]
        _PLAN_W0 = f[0].outerWire().translate(V(0, 0, -0.001))
    w = _PLAN_W0.translate(V(0, 0, z))   # r4-Fix: erst verschieben, dann versetzen (sonst nichtmanifolde Tessellierung bei x=6.5)
    if abs(off) <= 1e-9:
        return w
    for dz in (0.0, 0.003, -0.003, 0.007):   # OCC-Offset scheitert z-abhaengig (Null-Shape) -> Ebene minimal versetzen
        try:
            return w.translate(V(0, 0, dz)).offset2D(-off, kind)[0].translate(V(0, 0, -dz))
        except ValueError:
            continue
    return _PLAN_W0.offset2D(-off, kind)[0].translate(V(0, 0, z))


def plan_prism(off, z0, z1):
    return cq.Solid.extrudeLinear(cq.Face.makeFromWires(plan_wire(off, 0.0)), V(0, 0, z1 - z0)).translate(V(0, 0, z0))   # r4: bei z=0 versetzen, Koerper danach verschieben


def plan_ring(d0, d1, z0, z1):
    # r4: Ring als Flaeche mit Loch extrudieren (kein Boolean -> keine nichtmanifolden Kanten bei x=6.5)
    wo, wi = plan_wire(d0, 0.0), plan_wire(d1, 0.0)
    return cq.Solid.extrudeLinear(cq.Face.makeFromWires(wo, [wi]), V(0, 0, z1 - z0)).translate(V(0, 0, z0))


def shadow_cutter(sgn):
    """Schattenfuge: Ring ausserhalb der 45-Grad-Linie d = SHADOW - |z| (sgn=+1 Oberschale, -1 Unterschale).
    Trennebene liegt im breitesten Schnitt (Aussenwand dort senkrecht) -> Fase SHADOW x SHADOW.
    Prisma z-Bereich liegt strikt innerhalb des Loft-Bereichs (keine koplanaren Deckflaechen)."""
    s = P.SHADOW

    def sw(off, z):   # r4: Spline durch Offset-Punkte (offset2D-Wires erzeugten nichtmanifolde/offene Kanten)
        p = plan_pts(off, 400)
        return cq.Wire.assembleEdges([cq.Edge.makeSpline([V(float(x), float(y), z) for x, y in p], periodic=True)])
    fr = cq.Solid.makeLoft([sw(s + 0.01, -0.01 * sgn), sw(0.0, s * sgn)] if sgn > 0 else [sw(0.0, s * sgn), sw(s + 0.01, -0.01 * sgn)], ruled=True)
    za, zb = -0.005 * sgn, (s - 0.005) * sgn
    z0, z1 = min(za, zb), max(za, zb)
    pr = cq.Solid.extrudeLinear(cq.Face.makeFromWires(sw(-3.0, 0.0)), V(0, 0, z1 - z0)).translate(V(0, 0, z0))
    return pr.cut(fr)


def joint_band():
    """Fuegeband: Slab ∩ Aussenloft minus Innenloft (Offset d1). r4: kein offset2D-Ring (erzeugte nichtmanifolde Kanten bei x=6.5)."""
    d1 = P.LIP_D0 + P.LIP_W + P.GROOVE_CLR + P.BAND_T
    x0, x1 = P.IN_END, P.L - P.IN_END
    sc0, lt = P.IN_TAPER

    def fn(x):
        u = min(x - x0, x1 - x)
        sc = sc0 + (1 - sc0) * math.sin(0.5 * math.pi * min(1.0, u / lt))
        return section(x, off=d1, scale=sc)
    slab = box(-5, P.L + 5, -40, 40, *P.BAND_Z)
    return OUTER.intersect(slab).cut(loft(stations(x0, x1, lt), fn))


def lip():
    return plan_ring(P.LIP_D0, P.LIP_D0 + P.LIP_W, -0.5, P.LIP_H)


def end_bands():
    """r5: Nut-Innenwand an den Stirnseiten: Ring parallel zur Nut, Kopfseite 0.15 ueber der Platine (z=0, Kante x=4.6).
    Umriss als Polygonzug (manifold3d-Offset); mit offset2D-Kurven war die Schale gueltig, ihr Netz aber lueckenhaft."""
    import manifold3d as mf
    o = mf.CrossSection([plan_pts(0.0, 900)]); off = lambda d: o.offset(-d, mf.JoinType.Round, 2.0, 128)
    ring = off(P.LIP_D0 + P.LIP_W) - off(P.END_BAND_D); X = P.END_BAND_X; out = []
    for x0, x1, z0 in ((-1, X, 0.15), (P.L - X, P.L + 1, 0.0)):
        for p in (ring ^ mf.CrossSection.square((x1 - x0, 80)).translate((x0, -40))).simplify(0.01).to_polygons():
            wire = cq.Wire.makePolygon([V(float(x), float(y), 0) for x, y in p], close=True)
            out.append(cq.Solid.extrudeLinear(cq.Face.makeFromWires(wire), V(0, 0, P.BAND_Z[1] - z0)).translate(V(0, 0, z0)))
    rw, rh, _ = P.USB_RECESS   # Wand hinter der USB-Aussparung auch oberhalb des Rings (sonst 0.05-mm-Haut z 3.4..6.6)
    out.append(box(P.IN_END - 0.2, P.END_BAND_D - 0.05, -rw / 2 - 1.1, rw / 2 + 1.1, P.BAND_Z[1] - 0.2, P.USB_RECESS_ZC + rh / 2 + 1.1))
    return out


def clip_reliefs():
    """r5: Taschen fuer die Hakenkoepfe im Fuegeband der Oberschale. Bliebe zur Nut < 1.0 mm Wand, oeffnet die Tasche in die Nut."""
    c = P.CLIP_RELIEF; out = []
    for sg, x0, x1 in P.CLIPS:
        y = P.CLIP["y_beam"] + P.CLIP["t"] + c
        g = min(dims(x)[0] for x in (x0 - c, x1 + c)) - P.LIP_D0 - P.LIP_W - P.GROOVE_CLR   # Innenkante Nut
        ya, yb = sorted((sg * (BCY - 1.0), sg * (y if g - y >= 1.0 else g + 0.6)))
        out.append(box(x0 - c, x1 + c, ya, yb, -1, P.CLIP["head_h"] + c))
    return out


def groove():
    c = P.GROOVE_CLR
    return plan_ring(P.LIP_D0 - c, P.LIP_D0 + P.LIP_W + c, -0.5, P.LIP_H + P.GROOVE_TOP)


def top_shell(shell):
    top = shell.intersect(box(-5, P.L + 5, -40, 40, P.Z_S, 40))
    o = OUTER
    adds = [cyl(sx, sy, 0, 40, P.BOSS_D_INS) for sx, sy in P.SCREWS]
    ribs = [(cx, sg) for cx in P.CLAMP_X for sg in (-1, 1)] + [(cx, 1) for cx in P.CLAMP_X_POS] + [(cx, -1) for cx in P.CLAMP_X_NEG]
    ribs = [r for r in ribs if r not in P.CLAMP_VIA_INNER]
    for cx, sgn in ribs:   # Klemmrippen: Unterkante auf Board-Oberseite (Randstreifen |y| 11..12.5)
        if True:
            y0, y1 = (BCY - P.BOARD_EDGE_KEEPOUT, 30) if sgn > 0 else (-30, -(BCY - P.BOARD_EDGE_KEEPOUT))
            adds.append(box(cx - P.RIB_T / 2, cx + P.RIB_T / 2, y0, y1, 0.02, 40))   # 0.02: vermeidet koplanare Flaeche (OCC-Fehler)
    adds.append(slider_pad())   # r4-Pad: Anlageflaeche + obere Fuehrungsleiste Schieber
    top = fuse_all(top, clip_all(adds, o) + clip_all(end_bands(), o))
    top = top.cut(slider_pocket())   # r4-Pad: Fuegeband innen im Schiebebereich freistellen (Kragen-Huellraum)
    cuts = [cyl(sx, sy, -1, P.INS_HOLE_DEPTH, P.INS_D_HOLE) for sx, sy in P.SCREWS]
    cuts.append(cyl(BTN[0], BTN[1], 0, 40, P.CAP_D + 2 * P.CAP_CLR))
    cuts.append(cyl(LED[0], LED[1], 0, 40, P.LP_D + 2 * P.LP_CLR))
    sp = P.SOUND_PITCH
    for dx, dy in [(0, 0), (sp, 0), (-sp, 0), (0, sp), (0, -sp)]:
        cuts.append(cyl(BUZ[0] + dx, BUZ[1] + dy, 0, 40, P.SOUND_HOLES_D))
    if P.SERVICE_J4:
        jx, jy = dev(P.J4_XY); sw_, sd_ = P.SERVICE_J4
        cuts.append(box(jx - sw_ / 2, jx + sw_ / 2, jy - sd_ / 2, jy + sd_ / 2, 0, 40))   # Servicedurchbruch J4
    cuts += usb_cuts() + j5_cuts()
    sx, sy = dev(P.SW1_XY)   # r3: seitlicher Durchbruch SW1-Hebel (+y)
    wl, wz0, wz1 = P.SW1_WIN
    cuts.append(box(sx - wl / 2, sx + wl / 2, BCY - P.BOARD_EDGE_KEEPOUT + 0.5, 30, wz0, wz1))
    cuts += [groove(), shadow_cutter(+1)]   # ADR-0001
    cuts += clip_reliefs()
    return cut_all(top, cuts)


def bottom_shell(shell, variant):
    bot = shell.intersect(box(-5, P.L + 5, -40, 40, -40, P.Z_S))
    o = OUTER
    bl, bw, bh = P.BAT
    g, t = P.BAT_GAP, P.RIB_T
    bx0, bx1, by = P.BAT_X0 - g, P.BAT_X0 + bl + g, bw / 2 + g
    zb_top = P.Z_BB
    adds = [cyl(sx, sy, -40, 0, P.BOSS_D_SCREW) for sx, sy in P.SCREWS]
    # Akkurahmen (Oberkante = Board-Unterseite -> Board-Auflage); Kabeldurchlass in der Stirnwand am Kopfende
    adds += [box(bx0 - t, bx0, -by - t, by + t, -40, zb_top), box(bx1, bx1 + t, -by - t, -6, -40, zb_top),
             box(bx1, bx1 + t, 6, by + t, -40, zb_top),
             box(bx0 - t, bx1 + t, -by - t, -by, -40, zb_top), box(bx0 - t, bx1 + t, by, by + t, -40, zb_top)]
    adds += [box(bx0, bx1, cy - t / 2, cy + t / 2, -40, P.Z_BAT) for cy in P.CRADLE_Y]   # Wiegerippen
    adds += [c.intersect(box(-5, P.L + 5, -40, 40, -40, -0.01)) for c in clip_solids()]   # r4: Haken-Balken (Koepfe nach dem Z_S-Schnitt)
    jr = P.J1_RIB
    adds.append(box(jr["x0"], jr["x1"], -jr["hw"], jr["hw"], -40, zb_top))   # Boardstuetze J1
    for sx in P.BOARD_SUPPORT_X[:1]:
        adds.append(box(sx, P.BOARD_SUPPORT_X[1], -BCY, BCY, -40, zb_top))
    # r4 Muenzmotor LCM0827: Sockel bis Akku-Unterseite - 0.3, Mulde D8.6 x 3.2 (F-10)
    mx, my, mt = P.MOTOR_X, P.MOTOR_Y, P.MOTOR_POCKET_TOP
    adds.append(box(mx - 6.0, mx + 6.0, my - 6.0, my + 6.0, -40, mt))
    # r4 Board-Dom H2 (selbstschneidend M2, ADR-0004), Oberkante = Board-Unterseite
    for hx, hy in P.H_DOME:
        dx, dy = dev((hx, hy))
        adds.append(cyl(dx, dy, -40, P.Z_BB, P.H_DOME_D))
    # Lanyard-Block
    ly = P.LANYARD
    adds.append(box(P.IN_END - 0.5, ly["x"] + 2.6, -6.5, 6.5, -40, ly["z_tunnel"] + 3.0))
    if variant != "glatt":
        for bxk in P.BULKHEAD_X:
            plate = box(bxk - P.BULKHEAD_T / 2, bxk + P.BULKHEAD_T / 2, -40, 40, -40, 0)
            if variant == "verrippt_ausgespart":
                a, _, bb = dims(bxk)
                hw = a - P.W - P.RIB_RING
                plate = plate.cut(box(bxk - 1, bxk + 1, -hw, hw, -(bb - P.W - P.RIB_RING), 1))
            adds.append(plate)
        x0, x1, h = P.FLOOR_RIB
        floor = [box(x0, x1, -P.RIB_T / 2, P.RIB_T / 2, -40, -(max(dims(xx)[2] for xx in np.arange(x0, x1, 2.0)) - P.W - h))]
        adds += floor
    clip = o
    bot = fuse_all(bot, clip_all(adds, clip))
    bot = safe_clean(bot.intersect(box(-5, P.L + 5, -40, 40, -40, P.Z_S)))
    bot = cut_all(bot, [box(bx0 + 0.013, bx1 - 0.017, -by - 0.037, by + 0.041, P.Z_BAT + 0.011, P.Z_S + 0.5)])   # r4: Akkufach VOR der Lippe (sonst 0.013-mm-Sliver an der Lippenwurzel, 32 offene Kanten)
    bot = fuse_all(bot, [lip().intersect(clip)])   # ADR-0001 Lippe (ragt bis +LIP_H ueber die Trennebene)
    tb = P.BAT_TABS
    tabs = []
    for tx in tb["xs"]:
        for sg in (-1, 1):
            ya, yb = sorted((sg * (bw / 2 - tb["over"]), sg * (bw / 2 + g + 0.5)))
            tabs.append(box(tx, tx + tb["len"], ya, yb, tb["z0"], tb["z1"]))
    bot = fuse_all(bot, tabs)   # Akku-Halte-Nasen nach dem Akkufach-Schnitt
    bot = fuse_all(bot, clip_solids(True))   # Haken-Koepfe ueber Trennebene
    print(f'  {variant}: nach Fusion V={bot.Volume():.0f} valid={bot.isValid()}')
    cuts = []
    for sx, sy in P.SCREWS:
        cuts.append(cyl(sx, sy, -40, 1, P.D_THROUGH))
        cuts.append(cyl(sx, sy, -40, P.Z_CB, P.D_CBORE))
    pd_, ph_ = P.MOTOR_POCKET
    cuts.append(cyl(mx, my, mt - ph_, mt + 0.5, pd_))                       # Mulde
    lw, ld = P.MOTOR_LEAD_CH                                                # Litzenkanal -y bis Akkurahmen, dann hoch zum Board
    cuts.append(box(mx - lw / 2, mx + lw / 2, -by - t - 0.2, my, mt - ld, mt + 0.5))
    cuts.append(box(mx - lw / 2, mx + lw / 2, -by - t - 0.2, -by + 0.3, mt - ld, P.LIP_ROOT_Z))   # r5: nur bis unter die Lippe
    for hx, hy in P.H_DOME:
        dx, dy = dev((hx, hy))
        cuts.append(cyl(dx, dy, P.Z_BB - P.H_PILOT[1], 0.3, P.H_PILOT[0]))
    cuts.append(box(P.CABLE_NOTCH[0], P.CABLE_NOTCH[1], -by - t - 0.3, -by + 0.5, P.Z_BAT + 1.0, P.LIP_ROOT_Z))   # r3 Kabelschlitz Akku -> J2; r5: nur bis unter die Lippe (oben Platz zwischen Board und Lippe)
    for sy in (-ly["y"], ly["y"]):
        cuts.append(cyl(ly["x"], sy, -40, ly["z_tunnel"], ly["d"]))
    cuts.append(cq.Solid.makeCylinder(ly["d"] / 2, 2 * ly["y"] + ly["d"], V(ly["x"], -ly["y"] - ly["d"] / 2, ly["z_tunnel"]), V(0, 1, 0)))
    cuts += usb_cuts(BX) + j5_cuts()   # r5: Tasche bis zur Platinenkante (sonst 0.05-mm-Haut)
    sx, sy = dev(P.SW1_XY)   # Lippe im SW1-Fenster unterbrechen
    hl = P.SW1_WIN[0] / 2 + P.SW1_LIP_GAP
    cuts.append(box(sx - hl, sx + hl, BCY - P.BOARD_EDGE_KEEPOUT + 0.5, 30, -0.3, P.LIP_H + 1))
    cuts.append(shadow_cutter(-1))
    return cut_all(bot, cuts)


def motor_z0():
    # r4: Motor-Unterseite = Muldengrund + 0.15 Klebepad (QUELLE Datenblatt 3M-Pad 0.15)
    return P.MOTOR_POCKET_TOP - P.MOTOR_POCKET[1] + 0.15


def components():
    """Hüllkoerper der Einbauteile (Geraetekoordinaten) fuer Kollision/Masse/Baugruppe."""
    nx, ny = P.BOARD_NOTCH
    b = box(BX, BX + P.BOARD_L, -BCY, BCY, P.Z_BB, P.Z_BB + P.BOARD_T)
    b = b.cut(box(BX - 1, BX + nx, BCY - ny, BCY + 1, -5, 5)).cut(box(BX - 1, BX + nx, -BCY - 1, -BCY + ny, -5, 5))
    k = P.BOARD_EDGE_KEEPOUT
    env = box(BX + nx, BX + P.BOARD_L - 0.5, -BCY + k, BCY - k, 0, P.COMP_H)
    env = env.cut(box(BTN[0] - 3.5, BTN[0] + 3.5, -3.5, 3.5, -1, 9)).cut(box(LED[0] - 2.6, LED[0] + 2.6, -2.6, 2.6, -1, 9))
    bl, bw, bh = P.BAT
    c = dict(
        board=b,
        bauraum_oben=env,
        usb_c=box(BX - P.USB_OVERHANG, BX - P.USB_OVERHANG + P.USB_D, -P.USB_W / 2, P.USB_W / 2, 0, P.USB_H),
        taster=box(BTN[0] - 3, BTN[0] + 3, -3, 3, 0, P.BUTTON_SW[2]),
        led=box(LED[0] - 0.8, LED[0] + 0.8, -0.4, 0.4, 0, P.LED_SZ[2]),
        summer=box(BUZ[0] - 4.5, BUZ[0] + 4.5, -4.5, 4.5, 0, P.BUZZER_SZ[2]),
        ble=box(BLE[0] - 9, BLE[0] + 9, -6.5, 6.5, 0, P.BLE_SZ[2]),
        akku=box(P.BAT_X0, P.BAT_X0 + bl, -bw / 2, bw / 2, P.Z_BAT, P.Z_BAT + bh),
        schaum=box(P.BAT_X0, P.BAT_X0 + bl, -bw / 2, bw / 2, P.Z_BAT + bh, P.Z_BB),
        motor=cyl(P.MOTOR_X, P.MOTOR_Y, MOTOR_Z0, MOTOR_Z0 + P.MOTOR_H, P.MOTOR_D),
        j5=box(J5[0] - P.J5_ENV[0] / 2, J5[0] + P.J5_ENV[0] / 2, -BCY, -BCY + P.J5_ENV[1], 0, P.J5_ENV[2]),
        j5_stecker=box(J5[0] - P.J5_PLUG[0] / 2, J5[0] + P.J5_PLUG[0] / 2, -BCY - P.J5_PLUG[1], -BCY, 0, P.J5_PLUG[2]),
        # Fix r4: vorher ein Zylinder D4 (Kopf-D) ueber die ganze Laenge -> Kollision mit Kernloch D1.7.
        # Jetzt Schaft = Kernlochdurchmesser (Gewindegrund, Ueberdeckung des Formgewindes bewusst nicht modelliert) + Kopf D4 auf Board-Oberseite.
        schraube_h2=cq.Compound.makeCompound([
            cyl(*dev(P.H_DOME[0]), P.Z_BB - P.H_PILOT[1] + 0.5, 0.0, P.H_PILOT[0]),
            cyl(*dev(P.H_DOME[0]), 0.0, P.SCREW_HEAD_K, P.SCREW_HEAD_D)]),
        akku_stecker=box(dev(P.J2_XY)[0] - P.J2_PLUG[0] / 2, dev(P.J2_XY)[0] + P.J2_PLUG[0] / 2,
                         dev((0, 1.77))[1] - P.J2_PLUG[1], dev((0, 1.77))[1], 0, P.J2_PLUG[2]),
        kabelkanal=box(P.BAT_X0 + bl + 0.1, BX + P.BOARD_L - 9.0 - 2, -5, 5, P.Z_BAT + 1, P.Z_BB - 0.1),
    )
    return c


def board_r4():
    """Board-STEP r4 (pcb-engineer) in Geraetekoordinaten. r4-STEP liegt bei y -25..0 (y_if = y_step + 25)
    -> Geraet: x+BX, y+BCY, z-1 (Board-Unterseite z=-1). r3 lag bei y 0..25 (Verschiebung -BCY)."""
    return load_board().translate(V(BX, BCY, P.Z_BB))


def to_print(shape, flip):
    s = shape.rotate(V(0, 0, 0), V(1, 0, 0), 180) if flip else shape
    bb = s.BoundingBox()
    return s.translate(V(-bb.xmin, -bb.ymin, -bb.zmin))


def min_section_radius():
    """Min. Kruemmungsradius der Aussenquerschnitte (B, numerisch) und der Stirnrundung."""
    rmin, where = 1e9, None
    for x in np.arange(P.R_END, P.L - P.R_END + 1e-6, 2.0):
        p = section(x, n=720)
        d1 = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) / 2
        d2 = np.roll(p, -1, 0) - 2 * p + np.roll(p, 1, 0)
        k = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / np.linalg.norm(d1, axis=1) ** 3
        i = int(np.argmax(k))
        if 1 / k[i] < rmin:
            rmin, where = 1 / k[i], (float(x), float(p[i, 0]), float(p[i, 1]))
    a, bt, bb = (v / P.S_END0 * P.S_END0 for v in dims(P.R_END))
    r_end = min(((1 - P.S_END0) * v) ** 2 / P.R_END for v in (a, bt, bb))
    r_end_meridian = min(P.R_END ** 2 / ((1 - P.S_END0) * v) for v in (a, bt, bb))
    return dict(section_r_min=rmin, section_r_min_at=where, end_ellipse_r_min=min(r_end, r_end_meridian))


_SHELL = None


def _build_part(job):
    global BATCH
    BATCH = BATCH_ENV and job != "top"   # r4: Oberschale immer Baseline-Schleife
    t = time.perf_counter()
    r = top_shell(_SHELL) if job == "top" else bottom_shell(_SHELL, job)
    tick(f"Teil {job} {time.perf_counter() - t:.1f}s")
    return r


def _part_job(job):
    r = _build_part(job)
    d = os.environ.get("MO_CACHE", "/tmp/mo_cache"); os.makedirs(d, exist_ok=True)
    pth = f"{d}/part_{job}_{os.getpid()}.brep"
    r.exportBrep(pth)
    return pth


def main():
    global OUTER, MOTOR_Z0
    t0 = time.time()
    os.makedirs(CAD, exist_ok=True); os.makedirs(PRN, exist_ok=True); os.makedirs(f"{PRN}/varianten", exist_ok=True)
    OUTER = outer_solid()
    inner = inner_solid()
    MOTOR_Z0 = motor_z0()
    print(f"Loft aussen V={OUTER.Volume():.0f} mm3 valid={OUTER.isValid()}, innen V={inner.Volume():.0f} ({time.time()-t0:.1f}s)")
    for cx, sg in P.CLAMP_VIA_INNER:   # Klemmrippen +y/-y als Aussparung im Innenraum
        y0, y1 = (BCY - P.BOARD_EDGE_KEEPOUT, 30) if sg > 0 else (-30, -(BCY - P.BOARD_EDGE_KEEPOUT))
        inner = inner.cut(box(cx - P.RIB_T / 2, cx + P.RIB_T / 2, y0, y1, 0.02, 40))
    shell = OUTER.cut(inner)
    jb = joint_band()
    print(f"Fuegeband V={jb.Volume():.0f} valid={jb.isValid()}")
    shell = fuse_all(shell, [jb])
    tick("Schale+Fuegeband")
    global _SHELL
    _SHELL = shell
    jobs = ["top"] + [v for v in P.VARIANTS if v in os.environ.get("MO_VARIANTS", ",".join(P.VARIANTS)).split(",")]
    if NPROC > 1:   # F-08: je Teil ein Prozess (fork erbt Schale), Rueckgabe als BREP-Datei
        import multiprocessing as mp
        with mp.get_context("fork").Pool(min(NPROC, len(jobs))) as pool:
            paths = pool.map(_part_job, jobs)
        res_parts = {j: cq.Shape.importBrep(pth) for j, pth in zip(jobs, paths)}
    else:
        res_parts = {j: _build_part(j) for j in jobs}
    top = res_parts["top"]
    print(f"Oberschale V={top.Volume():.0f} valid={top.isValid()} ({time.time()-t0:.1f}s)")
    bots = {v: res_parts[v] for v in jobs[1:]}
    tick("Teile fertig")
    if os.environ.get("MO_NOEXPORT") == "1":   # F-08 Messlaeufe: nur Geometrie + Volumen, kein Export
        vol = {"oberschale": top.Volume(), **{f"unterschale_{v}": b.Volume() for v, b in bots.items()}}
        val = {"oberschale": top.isValid(), **{f"unterschale_{v}": b.isValid() for v, b in bots.items()}}
        os.makedirs(OUT, exist_ok=True)
        json.dump(dict(volumes=vol, valid=val, runtime_s=time.time() - t0, times=TIMES,
                       cfg=dict(batch=BATCH, nproc=NPROC, fuzzy=FUZZY, occpar=os.environ.get("MO_OCCPAR", "0"))),
                  open(f"{OUT}/f08_vol.json", "w"), indent=1)
        return
    for v, b in bots.items():
        print(f"Unterschale {v}: V={b.Volume():.0f} valid={b.isValid()} ({time.time()-t0:.1f}s)")
    cap, capinfo = cap_geom()
    lp, lpinfo = lightpipe_geom()
    sl, slinfo = slider_geom()
    comps = components()
    res = dict(params_file="scripts/mechanics/params.py", motor_z0=MOTOR_Z0, slider=slinfo, cap=capinfo, lightpipe=lpinfo,
               outer_volume=OUTER.Volume(), inner_volume=inner.Volume(), parts={})
    res.update(min_section_radius())
    parts = {"oberschale": (top, False), "tastenkappe": (cap, True), "lichtleiter": (lp, True), "schieber": (sl, False)}
    for v, b in bots.items():
        parts[f"unterschale_{v}"] = (b, False)   # ADR-0001: Lippe muss nach oben zeigen -> Aussenboden aufs Bett (Support aussen)
    for name, (s, flip) in parts.items():
        if not FAST:
            cq.exporters.export(cq.Workplane().add(s), f"{CAD}/{name}.step")
        ps = to_print(s, flip)
        base = f"{PRN}/varianten/{name}" if name.startswith("unterschale") and not name.endswith(P.CHOSEN) else f"{PRN}/{name}"
        for ext in ("stl", "3mf"):
            cq.exporters.export(cq.Workplane().add(ps), f"{base}.{ext}", tolerance=0.2 if FAST else 0.02,
                                angularTolerance=0.5 if FAST else 0.1)
        bb = ps.BoundingBox()
        cm = s.Center()
        res["parts"][name] = dict(volume_mm3=s.Volume(), valid=s.isValid(), print_bbox=[bb.xlen, bb.ylen, bb.zlen],
                                  com=[cm.x, cm.y, cm.z], print_flip_about_x=flip, print_file=base)
    for n, c in comps.items():
        cq.exporters.export(cq.Workplane().add(c), f"{CAD}/komp_{n}.step")
    asm = cq.Assembly(name="motion_one")
    col = dict(oberschale=(0.122, 0.161, 0.216), unterschale=(0.067, 0.094, 0.153), tastenkappe=(0.639, 0.902, 0.208),
               lichtleiter=(0.9, 0.9, 0.85))
    asm.add(top, name="oberschale", color=cq.Color(*col["oberschale"]))
    asm.add(bots[P.CHOSEN], name="unterschale", color=cq.Color(*col["unterschale"]))
    asm.add(cap, name="tastenkappe", color=cq.Color(*col["tastenkappe"]))
    asm.add(lp, name="lichtleiter", color=cq.Color(*col["lichtleiter"]))
    asm.add(sl, name="schieber", color=cq.Color(0.639, 0.902, 0.208))
    for n in ("akku", "motor", "akku_stecker", "j5_stecker"):
        asm.add(comps[n], name=n, color=cq.Color(0.6, 0.6, 0.6))
    asm.add(board_r4(), name="board_r4", color=cq.Color(0.1, 0.5, 0.2))
    for name, (s, flip) in parts.items():   # BREP exakt (fuer FEM/Kollision; STEP-Reimport der Schalen ungueltig)
        s.exportBrep(f"{CAD}/{name}.brep")
    tick("Export STL/3MF/BREP")
    if not FAST:
        asm.save(f"{CAD}/motion-one_baugruppe.step")
    tick("Baugruppe STEP")
    res["chosen_variant"] = P.CHOSEN
    res["runtime_s"] = time.time() - t0
    res["f08"] = dict(batch=BATCH, nproc=NPROC, fast=FAST, times=TIMES)
    json.dump(res, open(f"{CAD}/cad_results.json", "w"), indent=2)
    print(json.dumps({k: v for k, v in res.items() if k != "parts"}, indent=1))
    for k, v in res["parts"].items():
        print(k, f"V={v['volume_mm3']:.0f}", "valid", v["valid"], "bbox", [round(b, 1) for b in v["print_bbox"]])


OUTER = None
MOTOR_Z0 = None
if __name__ == "__main__":
    main()
