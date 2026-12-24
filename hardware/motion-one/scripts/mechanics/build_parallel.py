"""Vollbau mit getrennten Prozessen je Schale (statt MO_NPROC/fork, siehe Handoff f08). Baulogik unveraendert aus build_enclosure.py.
Aufruf aus Repo-Root (Container): MO_VARIANTS=glatt MO_BATCH=1 python3 -u hardware/motion-one/scripts/mechanics/build_parallel.py
Ablauf: je Teil ein Prozess, der nur dieses Teil baut und als BREP ablegt; danach laeuft main() mit den fertigen BREPs (Export, Baugruppe).
MO_PARTS=<Ordner>: fertige Teile bleiben dort liegen, ein abgebrochener Lauf baut nur die fehlenden (Ordner bei Parameteraenderung leeren).
MO_JOBS=1: Teile nacheinander bauen (wenig Speicher)."""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
import build_enclosure as B, params as P

TMP = os.environ.get("MO_PARTS", "/tmp/mo_parts")


class Done(Exception):
    pass


def worker(job):
    real = B._build_part

    def only(_):
        real(job).exportBrep(f"{TMP}/{job}.tmp")
        os.replace(f"{TMP}/{job}.tmp", f"{TMP}/{job}.brep")
        raise Done

    B._build_part = only
    try:
        B.main()
    except Done:
        print("fertig", job, flush=True)


def build_all():
    os.makedirs(TMP, exist_ok=True)
    jobs = ["top"] + [v for v in P.VARIANTS if v in os.environ.get("MO_VARIANTS", ",".join(P.VARIANTS)).split(",")]
    env = dict(os.environ, MO_NPROC="1")
    todo = [j for j in jobs if not os.path.exists(f"{TMP}/{j}.brep")]
    n = int(os.environ.get("MO_JOBS", len(jobs)))
    bad = []
    for i in range(0, len(todo), n):
        procs = {j: subprocess.Popen([sys.executable, "-u", __file__, j], env=dict(env, MO_CACHE=f"/tmp/mo_cache_{j}")) for j in todo[i:i + n]}
        bad += [j for j, p in procs.items() if p.wait() != 0]
    if bad:
        sys.exit(f"Teilbau fehlgeschlagen: {bad}")
    B._build_part = lambda job: B.cq.Shape.importBrep(f"{TMP}/{job}.brep")
    B.NPROC = 1
    B.main()


if __name__ == "__main__":
    worker(sys.argv[1]) if len(sys.argv) > 1 else build_all()
