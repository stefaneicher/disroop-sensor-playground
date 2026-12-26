"""r4-Pad: Pruefung Schieber <-> Pad/Leisten (SIMULATION: Schalen aus den STL in Einbaulage, Netz 0.02 mm, Schieber aus dem BREP; bis r4 exakt per OCC, an r5 nach 26 min ohne Ergebnis): Kollision beider Endlagen, Spiel per Verschiebung,
Kippspiel, Hebeleingriff, Ueberhang Pad. Ausgabe mechanics/cad/slider_pad_checks.json"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(__file__))
import cadquery as cq, numpy as np, trimesh, manifold3d as mf
import build_enclosure as B, params as P
V = B.V; D = "hardware/motion-one/mechanics/cad"
sl = cq.Shape.importBrep(f"{D}/schieber.brep")
sx, sy = B.dev(P.SW1_XY); S = P.SLIDER; G = P.SLIDER_GUIDE; tr = S["travel"]
loc = B.box(sx - 14, sx + 14, 10, 25, -4, 8)
def stl(n):
    m = trimesh.load(f"hardware/motion-one/mechanics/assembly_stl/{n}.stl")
    return mf.Manifold(mf.Mesh(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.uint32)))
def man(s, tol=0.005):
    vs, fs = s.tessellate(tol, 0.05); m = trimesh.Trimesh(np.array([v.toTuple() for v in vs]), np.array(fs), process=True)
    r = mf.Manifold(mf.Mesh(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.uint32)))
    assert r.status() == mf.Error.NoError, r.status()
    return r
topl, botl, sl = stl("oberschale") ^ man(loc), stl("unterschale_glatt") ^ man(loc), man(sl)
iv = lambda a, b: round((a ^ b).volume(), 4)
out = {"label": "SIMULATION (Netz 0.02 mm, manifold3d-Schnittvolumen; Spiel auf etwa 0.02 mm genau)"}
for dx in (-tr, 0.0, tr):
    s = sl.translate((dx, 0, 0))
    out[f"kollision_dx{dx:+.1f}_mm3"] = dict(oberschale=iv(s, topl), unterschale=iv(s, botl))
def first_contact(vec, step=0.01, nmax=60):
    for k in range(1, nmax + 1):
        if (sl.translate(tuple(c * k * step for c in vec)) ^ topl).volume() > 1e-3:
            return round((k - 1) * step, 3)
    return None
out["spiel_mm"] = {"+y (zum Pad)": first_contact((0, 1, 0)), "+z (obere Leiste)": first_contact((0, 0, 1)),
                   "-z (untere Leiste)": first_contact((0, 0, -1)),
                   "normal Dach (0,+1,+1)/sqrt2": first_contact((0, 1 / math.sqrt(2), 1 / math.sqrt(2))),
                   "normal Unterkante (0,+1,-1)/sqrt2": first_contact((0, 1 / math.sqrt(2), -1 / math.sqrt(2))),
                   "-y (nach innen, frei bis Hebel)": None}
# Kippen um Schieberachse x (Drehpunkt Kragenmitte)
pc = np.array((sx, (S["y_in"] + G["y_f1"]) / 2, (G["z0"] + G["z1"]) / 2))
def tilt(sign):
    for k in range(1, 300):
        if (sl.translate(tuple(-pc)).rotate((sign * k * 0.05, 0, 0)).translate(tuple(pc)) ^ topl).volume() > 1e-3:
            return round((k - 1) * 0.05, 2)
out["kippen_um_x_frei_grad"] = {"+": tilt(1), "-": tilt(-1), "note": "Kragen frei gegen Pad/Leisten; Hebel im Schlitz zusaetzlich"}
lv = P.SW1_LEVER
out["hebel"] = dict(slot_y=(S["y_in"] - 0.1, lv["y_tip"] + P.SLIDER_PAD_CLR), lever_tip_y=lv["y_tip"],
                    eingriff_tiefe_mm=round(lv["y_tip"] - S["y_in"], 3), spiel_spitze_schlitzgrund_mm=P.SLIDER_PAD_CLR,
                    spiel_x_mm=round((S["slot_w"] - lv["w"]) / 2, 3),
                    kragen_gefangen=bool(lv["y_tip"] > S["y_in"] and lv["y_tip"] + P.SLIDER_PAD_CLR <= G["y_f1"]),
                    note="Schlitz bewegt sich mit dem Hebel; Eingriff in beiden Endlagen identisch, ANNAHME Hebelmasse (Datenblatt NICHT geprueft)")
# Kragen raus nach -y nur bis Hebel: Spiel y gesamt
out["spiel_y_gesamt_mm"] = round(P.SLIDER_PAD_CLR + P.SLIDER_PAD_CLR, 3)
# Ueberhang Pad-Region der Oberschale in Druckorientierung (Trennebene aufs Bett, +z nach oben): Faces mit Normal-z < -cos45
g = topl.to_mesh(); m = trimesh.Trimesh(g.vert_properties[:, :3], g.tri_verts, process=False); c = m.triangles_center; n = m.face_normals
k = (n[:, 2] < -math.cos(math.radians(45)) - 1e-3) & (c[:, 2] > 0.1) & (c[:, 1] > 13.0) & (c[:, 1] < 16) & (abs(c[:, 0] - sx) < 11)
bad = [dict(z=float(z), A=round(float(m.area_faces[k & (c[:, 2].round(1) == z)].sum()), 2)) for z in np.unique(c[k][:, 2].round(1))]
out["ueberhang_pad_gt45"] = bad
json.dump(out, open(f"{D}/slider_pad_checks.json", "w"), indent=1); print(json.dumps(out, indent=1))
