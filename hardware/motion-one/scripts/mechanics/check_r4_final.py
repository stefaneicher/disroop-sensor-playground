"""Abschluss-Pruefungen ab r5 (Netz, SIMULATION): Wand (aus wall_edt/wall_schnitt), Lippenspiel, Schieber-Endlagen, pcb_r4-Zaehlung, Clip-Balken.
Ausgabe mechanics/cad/final_checks_r5.json. (Dateiname des Skripts historisch, r4-Ergebnis: final_checks_r4.json)"""
import os, sys, json, hashlib, numpy as np, trimesh, manifold3d as m3
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
import params
D = "hardware/motion-one/mechanics/assembly_stl/"
out = {}
M = lambda t: m3.Manifold(m3.Mesh(vert_properties=np.asarray(t.vertices, np.float32), tri_verts=np.asarray(t.faces, np.uint32)))
# 1 Wand: Werte aus wall_edt.py (Raster) und wall_schnitt.py (Schnitte), beide vorher auf denselben STL laufen lassen
C = "hardware/motion-one/mechanics/cad/"
for n in ("oberschale", "unterschale_glatt"):
    st = os.path.getmtime(D + n + ".stl")
    for q in ("wall_edt_r5.json", "wall_schnitt_r5.json"):
        if os.path.getmtime(C + q) < st: sys.exit(f"{q} ist aelter als {n}.stl, zuerst neu rechnen")
    e = json.load(open(C + "wall_edt_r5.json"))[n + "@0.4"]; k = {a: b for a, b in json.load(open(C + "wall_schnitt_r5.json")).items() if a.startswith(n)}
    out["wand_" + n] = dict(edt_0p4_min_mm=e["min_mm"], edt_note="Raster 0.4 mm, Werte um 1 mm nicht belastbar", schnitt_min_mm=min(v["min_mm"] for v in k.values()),
                            schnitt_lt_1p0={a: v["lt_1p0_mm_x_y"] for a, v in k.items() if v["n_lt_1p0"]})
# 2 Lippenspiel
U, O = trimesh.load(D + "unterschale_glatt.stl"), trimesh.load(D + "oberschale.stl")
pu = trimesh.sample.sample_surface(U, 200000, seed=1)[0]; sel = pu[(pu[:, 2] > 0.3) & (pu[:, 2] < 1.9)]
po = trimesh.sample.sample_surface(O, 400000, seed=1)[0]
d = cKDTree(po).query(sel)[0]
out["lippenspiel"] = dict(min_mm=round(float(d.min()), 3), p5_mm=round(float(np.percentile(d, 5)), 3), nominal_mm=params.GROOVE_CLR, lip_d0_mm=params.LIP_D0, n=int(len(sel)))
# 3 Schieber-Endlagen
S = trimesh.load(D + "schieber.stl"); P = trimesh.load(D + "pcb_r4.stl")
for dx in (-1.5, 0.0, 1.5):
    r = {}
    for nm, t in (("oberschale", O), ("unterschale", U), ("pcb", P)):
        r[nm] = round(float((M(t) ^ M(S).translate((dx, 0, 0))).volume()), 3)
    out[f"schieber_dx{dx:+.1f}"] = r
# 4 pcb_r4
f = D + "pcb_r4.stl"; out["pcb_r4"] = dict(sha256=hashlib.sha256(open(f, "rb").read()).hexdigest())
for lab, kw in (("merge_vertices", dict(process=True)), ("raw", dict(process=False))):
    m = trimesh.load(f, **kw); bodies = m.split(only_watertight=False)
    out["pcb_r4"][lab] = dict(bodies=len(bodies), watertight_bodies=int(sum(b.is_watertight for b in bodies)), whole_watertight=bool(m.is_watertight))
# 5 Clip-Balken
E, t, L, dl, b = 1500.0, 1.0, 14.0, 0.7, 5.0
eps = 3 * t * dl / (2 * L ** 2)
out["clip_balken"] = dict(L_mm=L, t_mm=t, delta_mm=dl, eps=round(eps, 4), sigma_MPa=round(E * eps, 1), F_N=round(3 * E * (b * t ** 3 / 12) * dl / L ** 3, 2),
                          label="BERECHNUNG Balkentheorie, L=14 aus z_root -14..0 (ANNAHME starre Einspannung), E 1.5 GPa", ok_lt_2pct=bool(eps < 0.02))
json.dump(out, open("hardware/motion-one/mechanics/cad/final_checks_r5.json", "w"), indent=1)
print(json.dumps(out, indent=1))
