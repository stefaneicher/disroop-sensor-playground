"""r5: Wanddicke der Schalen in waagrechten Schnitten: Strahl senkrecht von der Wand durch das Material bis zur Gegenwand (SIMULATION).
Ergaenzt wall_edt.py, dessen Raster (0.4 mm) Waende um 1 mm nicht genau genug misst. Werte < 1 mm an Ecken/Fasen sind Kantenlagen, keine Waende;
'parallel' zaehlt nur Stellen, an denen die Gegenwand fast parallel ist (< 20 Grad). Aufruf aus Repo-Root; Ausgabe mechanics/cad/wall_schnitt_r5.json"""
import json, numpy as np, trimesh, manifold3d as mf
B = "hardware/motion-one/mechanics/"
Z = dict(oberschale=(0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.6, 3.2, 4.0, 5.2, 6.4, 7.2), unterschale_glatt=(-2.5, -1.5, -0.8, 0.3, 0.6, 1.0, 1.4, 1.8))
cos20 = np.cos(np.radians(20)); out = {}
for n, zs in Z.items():
    m = trimesh.load(f"{B}assembly_stl/{n}.stl"); M = mf.Manifold(mf.Mesh(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.uint32)))
    for z in zs:
        A, D = [], []
        for p in M.slice(z).to_polygons():
            p = np.asarray(p, float); A.append(p); D.append(np.roll(p, -1, 0) - p)
        A, D = np.concatenate(A), np.concatenate(D); L = np.linalg.norm(D, axis=1); k = L > 1e-6; A, D, L = A[k], D[k], L[k]
        P, N = [], []
        for a, d, l in zip(A, D, L):   # Material liegt links der Kante
            for s in (np.arange(0.5, max(1, round(l / 0.2))) / max(1, round(l / 0.2))):
                P.append(a + s * d); N.append((-d[1] / l, d[0] / l))
        P, N = np.array(P), np.array(N); T = np.full(len(P), np.inf); par = np.zeros(len(P), bool)
        for i in range(0, len(P), 500):
            p, q = P[i:i + 500, None], N[i:i + 500, None]; r = A[None] - p
            den = q[..., 0] * D[None, :, 1] - q[..., 1] * D[None, :, 0]
            with np.errstate(divide="ignore", invalid="ignore"):
                t = (r[..., 0] * D[None, :, 1] - r[..., 1] * D[None, :, 0]) / den; u = (r[..., 0] * q[..., 1] - r[..., 1] * q[..., 0]) / den
            t = np.where((np.abs(den) > 1e-12) & (u >= -1e-6) & (u <= 1 + 1e-6) & (t > 0.01), t, np.inf)
            j = t.argmin(1); T[i:i + 500] = t[np.arange(len(j)), j]
            nn = np.stack([-D[j, 1] / L[j], D[j, 0] / L[j]], 1); par[i:i + 500] = -(nn * N[i:i + 500]).sum(1) > cos20
        w, x = T[par], P[par]; o = np.argsort(w); seen, worst = set(), []
        for h in o:
            c = (int(x[h, 0] // 5), int(x[h, 1] // 5))
            if w[h] < 1.0 and c not in seen and len(worst) < 12: seen.add(c); worst.append([round(float(w[h]), 2), round(float(x[h, 0]), 1), round(float(x[h, 1]), 1)])
        out[f"{n}@z{z}"] = r = dict(min_mm=round(float(w[o[0]]), 3), n=int(len(w)), n_lt_1p0=int((w < 1.0).sum()), n_lt_0p8=int((w < 0.8).sum()), lt_1p0_mm_x_y=worst)
        print(n, z, json.dumps(r), flush=True)
json.dump(out, open(f"{B}cad/wall_schnitt_r5.json", "w"), indent=1)
