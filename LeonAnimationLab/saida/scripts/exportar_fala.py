"""Add mixable rest-relative mouth poses to a separate copy of the approved GLB."""
from dataclasses import dataclass
import json
import os
import re
import shutil
import struct
import tempfile

import numpy as np
from exportar import SAIDA, OUTPUT, ClipWriter, read_header

@dataclass(frozen=True)
class Pose:
    jaw: float = 0                 # degrees
    width: float = 0               # per commissure, mm; positive opens sideways
    front: float = 0               # central lip protrusion, mm
    upper: float = 0               # central upper lip elevation, mm
    lower: float = 0               # central lower lip elevation relative to jaw, mm
    lateral_seal: float = 0        # restore contact near corners as the jaw lowers
    tongue_lift: float = 0         # tongue tip elevation, mm
    tongue_front: float = 0        # tongue tip advance, mm


POSES = {
    "Neutral": Pose(),
    "AA": Pose(jaw=6.2, upper=.65, lower=-.55, lateral_seal=.55, tongue_lift=-1.5, tongue_front=-1),
    "E": Pose(jaw=2.9, width=.18, upper=.65, lower=-.1, lateral_seal=.70, tongue_lift=.6),
    "I": Pose(jaw=1.45, width=-.20, front=.25, upper=.55, lower=-.18, lateral_seal=.68, tongue_lift=1.4),
    "O": Pose(jaw=4.9, width=-3.9, front=5.2, upper=1.75, lower=-.7, lateral_seal=1, tongue_front=-1.2),
    "U": Pose(jaw=2.2, width=-4.6, front=5.9, upper=.8, lower=-.08, lateral_seal=1, tongue_lift=.5),
    "MBP": Pose(width=-.25, front=.6, upper=-.33, lower=.38),
    "FV": Pose(jaw=2.65, upper=2.3, lower=.55, lateral_seal=.65),
    "L": Pose(jaw=2.45, upper=.32, lateral_seal=.85, tongue_lift=5.7, tongue_front=4.2),
    "TD": Pose(jaw=1.6, upper=.15, lateral_seal=.78, tongue_lift=3.7, tongue_front=2.8),
    "KG": Pose(jaw=3.5, upper=.38, lateral_seal=.72, tongue_lift=.55, tongue_front=-1.7),
    "R": Pose(jaw=2, width=-.25, front=.60, upper=.15, lateral_seal=.72, tongue_lift=1.7),
    "CH": Pose(jaw=1.7, width=-1.45, front=2.35, upper=.52, lateral_seal=.86, tongue_lift=.85, tongue_front=.5),
    "SZ": Pose(jaw=1.15, width=.08, upper=.55, lower=-.22, lateral_seal=.76, tongue_lift=1.5, tongue_front=1),
    "Jaw": Pose(jaw=9),
}


def lip_offset(name, pose, label, side):
    section = int(label[-3]) if side else 0
    # Quadratic falloff keeps the dental opening central. At the far edge
    # the lower lip follows only part of the jaw descent (~1.1 mm/degree).
    rounded = name in ("O", "U")
    edge = (0, .27, .79, 1)[section] if rounded else (section / 3) ** 2
    center = 1 - .65 * edge
    upper = "upper" in label
    lift = (pose.upper if upper else pose.lower) * center
    seal_lift = -.20 if upper else (.98 if rounded else .80)
    lift += pose.jaw * pose.lateral_seal * edge * seal_lift
    depth = -2.0 if name == "FV" and not upper else pose.front
    return (side * pose.width * section / 3, lift, depth * center)


def add_poses(writer):
    nodes = writer.doc["nodes"]
    parents = {c:i for i,n in enumerate(nodes) for c in n.get("children", [])}
    jaw = next(i for i,n in enumerate(nodes) if n["name"] == "head jaw_0263")
    for name, pose in POSES.items():
        writer.clip("Speech_"+name, [0])
        writer.track(jaw, [(pose.jaw, 0, 0)])
        for i,node in enumerate(nodes):
            label = node["name"].split("_")[0]
            side = 1 if " left" in label else -1 if " right" in label else 0
            if re.fullmatch(r"head tongue [a-e]", label):
                tip = (.08,.18,.38,.72,1.)[ord(label[-1])-ord('a')]
                arch = (1-tip)*3.5 if name == "KG" else 0
                offset = (0, pose.tongue_lift*tip+arch, pose.tongue_front*tip)
            elif label in ("head mouth corner left a", "head mouth corner right a"):
                # Keep the cheek-side anchors at their original bind positions.
                offset = (side * pose.width, -pose.jaw * .19 if name != "Jaw" else 0, pose.front * .32)
            elif label.startswith("head lip ") and label.endswith(" a"):
                offset = lip_offset(name, pose, label, side)
            else:
                continue
            local = np.linalg.solve(writer.bases[parents[i]], np.array(offset)*.001)
            position = np.array(node["translation"])+local
            samplers = writer.active["samplers"]
            writer.active["channels"].append({"sampler":len(samplers),"target":{"node":i,"path":"translation"}})
            samplers.append({"input":writer.timeline,"output":writer.accessor([position],"VEC3"),"interpolation":"STEP"})


def export():
    with OUTPUT.open("rb") as src, tempfile.NamedTemporaryFile(dir=SAIDA,delete=False) as dst:
        try:
            doc, original_size = read_header(src)
            writer = ClipWriter(doc, original_size)
            add_poses(writer)
            size = original_size+len(writer.data)
            doc["buffers"][0]["byteLength"] = size
            header = json.dumps(doc,separators=(",",":")).encode()
            header += b" "*(-len(header)%4)
            dst.write(struct.pack("<4sIII4s",b"glTF",2,28+len(header)+size,len(header),b"JSON"))
            dst.write(header)
            dst.write(struct.pack("<I4s",size,b"BIN\0"))
            shutil.copyfileobj(src,dst)
            dst.write(writer.data)
            dst.close()
            os.chmod(dst.name,0o644)
            os.replace(dst.name,SAIDA/"leon_lipsync.glb")
        finally:
            if os.path.exists(dst.name):
                os.unlink(dst.name)


if __name__ == "__main__":
    export()
