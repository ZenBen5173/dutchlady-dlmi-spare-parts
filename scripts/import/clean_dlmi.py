"""Clean the DLMI parts workbook and produce SQL to load into Supabase.

Usage:
    python -I scripts/import/clean_dlmi.py path/to/TetraPak_Parts_List.xlsx data/out

Writes (into the out folder, which is git-ignored):
    load.sql             - inserts for machines, stations, parts, part_codes, movements, data_issues
    cleaning_report.csv  - every issue found, for the report / Power BI
    summary.txt          - counts per cleaning step

Real DLMI data never goes into the repo: keep the workbook and data/ out of git.
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pandas as pd

BRANDS = ["OMRON", "SICK", "FESTO", "OPTEX", "SKF", "NSK", "SMC", "SIEMENS", "IFM", "PILZ", "BALLUFF",
          "SCHNEIDER", "ABB", "DANFOSS", "PARKER", "NORGREN", "BURKERT", "TURCK", "LEUZE", "KEYENCE",
          "PANASONIC", "MITSUBISHI", "IGUS", "TIMKEN", "FAG", "INA", "GATES", "OPTIBELT", "BOSCH", "REXROTH"]
CATEGORY_WORDS = [
    ("o-ring", "O-ring"), ("oring", "O-ring"), ("seal", "Seal"), ("gasket", "Gasket"), ("bearing", "Bearing"),
    ("sensor", "Sensor"), ("photo", "Sensor"), ("switch", "Switch"), ("valve", "Valve"), ("cylinder", "Cylinder"),
    ("belt", "Belt"), ("chain", "Chain"), ("gear", "Gear"), ("spring", "Spring"), ("screw", "Fastener"),
    ("bolt", "Fastener"), ("nut", "Fastener"), ("washer", "Fastener"), ("ring", "Ring"), ("shaft", "Shaft"),
    ("roller", "Roller"), ("motor", "Motor"), ("pump", "Pump"), ("filter", "Filter"), ("hose", "Hose"),
    ("cable", "Electrical"), ("relay", "Electrical"), ("fuse", "Electrical"), ("knife", "Knife/Jaw"),
    ("jaw", "Knife/Jaw"), ("inductor", "Inductor"), ("heater", "Heater"), ("lubric", "Lubricant"),
    ("grease", "Lubricant"), ("cartridge", "Lubricant"), ("bush", "Bushing"), ("sleeve", "Bushing"),
    ("housing", "Housing"), ("plate", "Plate"), ("coupling", "Coupling"), ("nozzle", "Nozzle"),
]
FOOD_CONTACT_WORDS = ["seal", "gasket", "o-ring", "oring", "nozzle", "lubric", "grease", "membrane", "diaphragm"]


def sql(v):
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int,)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def clean_code(v):
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = re.sub(r"\s+", " ", str(v)).strip()
    return s or None


def clean_text(v):
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    s = re.sub(r"\s+", " ", str(v)).strip()
    return s or None


def parse_qty(v):
    """Returns (qty, unit, issue or None)."""
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return 0, "pcs", "blank quantity"
    if isinstance(v, (int, float)):
        return int(v), "pcs", None
    s = str(v).strip().replace("`", "")
    if s == "":
        return 0, "pcs", "blank quantity"
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(M|m|MTR|mtr)", s)
    if m:
        return int(float(m.group(1))), "m", f"quantity in metres ({v!r})"
    if re.fullmatch(r"\d+(?:\.0+)?", s):
        return int(float(s)), "pcs", (None if s == str(v) else f"quantity stored as text ({v!r})")
    return 0, "pcs", f"quantity is not a number ({v!r})"


def derive(desc):
    d = (desc or "").lower()
    category = next((c for w, c in CATEGORY_WORDS if w in d), "Other")
    brand = next((b for b in BRANDS if re.search(rf"\b{b.lower()}\b", d)), None)
    std = re.search(r"\b(DIN|ISO)\s?-?\d+[A-Z]?\b", desc or "", re.I)
    size = re.search(r"\d+(?:\.\d+)?\s?x\s?\d+(?:\.\d+)?(?:\s?x\s?\d+(?:\.\d+)?)?\s?mm", desc or "", re.I)
    food = any(w in d for w in FOOD_CONTACT_WORDS)
    return category, brand, (std.group(0).upper() if std else None), (size.group(0) if size else None), food


def main(xlsx, out_dir):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    issues = []  # dicts: sheet,row,code,field,issue,raw
    steps = defaultdict(int)

    m = pd.read_excel(xlsx, sheet_name="Master List", usecols=range(7))
    m.columns = ["code", "description", "photo", "qty", "bin", "machine", "station"]
    m["row"] = m.index + 2
    steps["raw rows read (incl. blank formatting rows)"] = len(m)
    m = m.dropna(subset=["code", "description", "qty", "bin", "machine", "station"], how="all")
    steps["rows with data"] = len(m)

    records = []
    for r in m.itertuples(index=False):
        raw_code = clean_code(r.code)
        desc = clean_text(r.description)
        machine = clean_text(r.machine)
        station = clean_text(r.station)
        bin_ = clean_text(r.bin)
        qty, unit, q_issue = parse_qty(r.qty)

        if raw_code is None:
            code, alts = f"NOCODE-{r.row}", []
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="PART NUMBER",
                               issue="blank part number", raw=None))
            steps["blank part numbers (kept with placeholder code)"] += 1
        else:
            parts = [p.strip() for p in re.split(r"\s*/\s*", raw_code) if p.strip()]
            code, alts = parts[0], parts[1:]
            if alts:
                steps["cells holding 2+ codes (split into linked codes)"] += 1
        # a part number typed into the quantity column
        if q_issue and re.search(r"\d{4,}-\d{3,}", str(r.qty)):
            q_issue = f"part number found in quantity column ({r.qty!r})"
        if q_issue:
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="QUANTITY", issue=q_issue, raw=r.qty))
            steps["quantity values fixed or flagged"] += 1
        if desc is None:
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="PART DESCRIPTION",
                               issue="blank description", raw=None))
            steps["blank descriptions"] += 1
        if machine is None:
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="MACHINE",
                               issue="no machine", raw=None))
            steps["no machine"] += 1
        if bin_ is None:
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="BIN", issue="blank bin", raw=None))
            steps["blank bins"] += 1
        elif not re.fullmatch(r"[A-Z]{1,2}\d{1,2}(-\d{1,2})?[A-Z]?", bin_.upper()):
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="BIN",
                               issue="bin does not match usual pattern (e.g. A1-3)", raw=bin_))
            steps["unusual bin values"] += 1

        # multi-machine like "HTW/HHS": keep first, note the rest
        if machine and "/" in machine:
            machines = [x.strip() for x in machine.split("/")]
            issues.append(dict(sheet="Master List", row=r.row, code=code, field="MACHINE",
                               issue="part listed for several machines; first one used", raw=machine))
            machine = machines[0]

        records.append(dict(row=r.row, code=code, alts=alts, description=desc, qty=qty, unit=unit,
                            qty_unknown=(q_issue == "blank quantity"),
                            bin=bin_.upper() if bin_ else None, machine=machine, station=station))

    # merge duplicate part numbers
    by_code = defaultdict(list)
    for rec in records:
        by_code[rec["code"].upper()].append(rec)
    parts = []
    for key, recs in by_code.items():
        base = dict(recs[0])
        if len(recs) > 1 and not key.startswith("NOCODE-"):
            steps["duplicated part numbers merged"] += 1
            base["qty"] = sum(x["qty"] for x in recs)
            base["qty_unknown"] = all(x["qty_unknown"] for x in recs)
            bins = [x["bin"] for x in recs if x["bin"]]
            base["bin"] = ", ".join(dict.fromkeys(bins)) or None
            base["alts"] = list(dict.fromkeys(a for x in recs for a in x["alts"]))
            base["description"] = next((x["description"] for x in recs if x["description"]), None)
            base["machine"] = next((x["machine"] for x in recs if x["machine"]), None)
            base["station"] = next((x["station"] for x in recs if x["station"]), None)
            issues.append(dict(sheet="Master List", row=recs[0]["row"], code=base["code"], field="PART NUMBER",
                               issue=f"duplicate part number on rows {', '.join(str(x['row']) for x in recs)} merged; "
                                     f"quantities added", raw=None))
        base["rows"] = [x["row"] for x in recs]
        parts.append(base)
    steps["unique parts after cleaning"] = len(parts)

    # LogBook
    lb = pd.read_excel(xlsx, sheet_name="LogBook")
    lb.columns = ["date", "code", "qty_out", "qty_in", "balance", "status", "pic"]
    lb = lb.dropna(how="all")
    lb["row"] = lb.index + 2
    moves = []
    part_codes = {p["code"].upper(): p for p in parts}
    for p in parts:
        for a in p["alts"]:
            part_codes.setdefault(a.upper(), p)
    for r in lb.itertuples(index=False):
        d = pd.Timestamp(r.date)
        fixed = d
        if d.year == 2025 and d.month in (4,):
            fixed = d.replace(year=2026)
        if d.year == 2027:
            fixed = d.replace(year=2026)
        if fixed != d:
            issues.append(dict(sheet="LogBook", row=r.row, code=clean_code(r.code), field="DATE",
                               issue=f"date typo corrected {d.date()} -> {fixed.date()}", raw=str(d.date())))
            steps["LogBook date typos corrected"] += 1
        code = clean_code(r.code)
        part = part_codes.get((code or "").upper())
        if part is None:
            issues.append(dict(sheet="LogBook", row=r.row, code=code, field="PART NUMBER",
                               issue="LogBook part number not found in Master List", raw=code))
            steps["LogBook rows with unknown part"] += 1
            continue
        out_q = 0 if pd.isna(r.qty_out) else int(r.qty_out)
        in_q = 0 if pd.isna(r.qty_in) else int(r.qty_in)
        moves.append(dict(date=fixed, code=part["code"], qty=in_q - out_q,
                          type="receive" if in_q > 0 else "take",
                          balance=int(r.balance), pic=clean_text(r.pic), status=clean_text(r.status), row=r.row))
    moves.sort(key=lambda x: (x["date"], x["row"]))
    steps["LogBook movements imported"] = len(moves)

    # reconcile final LogBook balance vs Master List
    last_bal = {}
    for mv in moves:
        last_bal[mv["code"]] = (mv["balance"], mv["row"])
    for code, (bal, row) in last_bal.items():
        q = part_codes[code.upper()]["qty"]
        if q != bal:
            issues.append(dict(sheet="LogBook", row=row, code=code, field="BALANCE",
                               issue=f"LogBook balance {bal} does not match Master List quantity {q}", raw=str(bal)))
            steps["LogBook balances not matching Master List"] += 1

    # ---------- build JSON payload for public.admin_import ----------
    machines = sorted({p["machine"] for p in parts if p["machine"]})
    stations = sorted({(p["machine"], p["station"]) for p in parts if p["station"]}, key=lambda x: (x[0] or "", x[1]))
    payload = {
        "machines": machines,
        "stations": [{"machine": m_, "name": s_} for m_, s_ in stations],
        "parts": [],
        "movements": [],
        "issues": [],
    }
    for p in parts:
        cat, brand, std, size, food = derive(p["description"])
        codes = [{"code": p["code"], "type": "tetrapak"}] + [
            {"code": a, "type": "maker" if re.search(r"[A-Za-z]", a) else "other"} for a in p["alts"]]
        payload["parts"].append(dict(code=p["code"], description=p["description"], category=cat, brand=brand,
                                     standard=std, size=size, qty=p["qty"], qty_unknown=p["qty_unknown"], unit=p["unit"], bin=p["bin"],
                                     machine=p["machine"], station=p["station"], food=food, codes=codes))
    for mv in moves:
        note = f"Imported from paper LogBook row {mv['row']}" + (f" ({mv['status']})" if mv["status"] else "")
        payload["movements"].append(dict(code=mv["code"], actor=mv["pic"], type=mv["type"], qty=mv["qty"],
                                         balance=mv["balance"], note=note,
                                         at=f"{mv['date'].date()}T09:00:00+08:00"))
    for it in issues:
        payload["issues"].append(dict(code=it["code"], sheet=it["sheet"], row=int(it["row"]), field=it["field"],
                                      issue=it["issue"], raw=None if it["raw"] is None else str(it["raw"])))
    # link extracted photos (from extract_photos.py) to parts: first row of the part that has one
    photos_file = out / "photos.json"
    if photos_file.exists():
        photos = {int(k): v for k, v in json.loads(photos_file.read_text()).items()}
        images = {}
        for p in parts:
            hit = next((photos[r] for r in p["rows"] if r in photos), None)
            if hit:
                images[p["code"]] = f"rows/{hit}"
        (out / "images.json").write_text(json.dumps(images))
        steps["parts linked to a photo"] = len(images)
        steps["parts with no photo"] = len(parts) - len(images)
    (out / "payload.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    pd.DataFrame(issues).to_csv(out / "cleaning_report.csv", index=False)
    summary = "\n".join(f"{k}: {v}" for k, v in steps.items()) + f"\ndata issues logged: {len(issues)}\n"
    (out / "summary.txt").write_text(summary)
    print(summary)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "data/out")
