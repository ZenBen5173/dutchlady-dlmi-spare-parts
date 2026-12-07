"""Extract the in-cell pictures ("Place in cell") from the Master List PHOTO column.

Usage:
    python -I scripts/import/extract_photos.py path/to/workbook.xlsx data/out

Writes data/out/photos/row_<excel row>.jpg (resized to max 600px) and data/out/photos.json
mapping Excel row -> file name. Needs Pillow.

How Excel stores them: cell <c vm="N"> -> xl/metadata.xml valueMetadata[N-1] -> futureMetadata rvb i
-> xl/richData/rdrichvalue.xml rv[i] (first value = relationship index)
-> xl/richData/richValueRel.xml rel[idx] r:id -> richValueRel.xml.rels -> xl/media/imageX
"""
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "rd": "http://schemas.microsoft.com/office/spreadsheetml/2017/richdata",
    "rv": "http://schemas.microsoft.com/office/spreadsheetml/2017/richdata",
    "rr": "http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pr": "http://schemas.openxmlformats.org/package/2006/relationships",
}


def main(xlsx, out_dir):
    out = Path(out_dir)
    photos = out / "photos"
    photos.mkdir(parents=True, exist_ok=True)
    z = zipfile.ZipFile(xlsx)

    # metadata: valueMetadata bk -> rc v -> futureMetadata bk -> rvb i
    meta = ET.fromstring(z.read("xl/metadata.xml"))
    future = [bk.find(".//rd:rvb", NS).get("i") for bk in meta.find("m:futureMetadata", NS).findall("m:bk", NS)]
    value_meta = [int(bk.find("m:rc", NS).get("v")) for bk in meta.find("m:valueMetadata", NS).findall("m:bk", NS)]
    vm_to_rv = [int(future[v]) for v in value_meta]

    rvs = ET.fromstring(z.read("xl/richData/rdrichvalue.xml")).findall("rv:rv", NS)
    rv_to_rel = [int(rv.find("rv:v", NS).text) for rv in rvs]

    rels = ET.fromstring(z.read("xl/richData/richValueRel.xml")).findall("rr:rel", NS)
    rel_ids = [r.get(f"{{{NS['r']}}}id") for r in rels]
    targets = {
        r.get("Id"): r.get("Target")
        for r in ET.fromstring(z.read("xl/richData/_rels/richValueRel.xml.rels")).findall("pr:Relationship", NS)
    }

    # find which sheet is "Master List"
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    wb_rels = {
        r.get("Id"): r.get("Target")
        for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).findall("pr:Relationship", NS)
    }
    sheet = next(s for s in wb.find("m:sheets", NS) if s.get("name") == "Master List")
    sheet_path = "xl/" + wb_rels[sheet.get(f"{{{NS['r']}}}id")].lstrip("/").replace("xl/", "")

    mapping = {}
    # stream-parse: the sheet has ~700k mostly empty rows
    for _, el in ET.iterparse(z.open(sheet_path)):
        if el.tag == f"{{{NS['m']}}}c":
            ref, vm = el.get("r"), el.get("vm")
            if vm and ref and ref.startswith("C"):
                row = int(re.sub(r"\D", "", ref))
                try:
                    target = targets[rel_ids[rv_to_rel[vm_to_rv[int(vm) - 1]]]]
                except (IndexError, KeyError):
                    continue
                media = "xl/" + target.replace("../", "")
                img = Image.open(io.BytesIO(z.read(media))).convert("RGB")
                img.thumbnail((600, 600))
                name = f"row_{row}.jpg"
                img.save(photos / name, "JPEG", quality=78, optimize=True)
                mapping[row] = name
            el.clear()
        elif el.tag == f"{{{NS['m']}}}row":
            el.clear()

    (out / "photos.json").write_text(json.dumps(mapping))
    size = sum(f.stat().st_size for f in photos.glob("*.jpg")) / 1e6
    print(f"extracted {len(mapping)} photos, {size:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "data/out")
