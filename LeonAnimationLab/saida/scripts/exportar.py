"""Acrescenta animações à cópia do GLB de Leon, preservando o BIN de origem."""
import hashlib
import json
import math
import os
import re
import shutil
import struct
import tempfile
from pathlib import Path

import numpy as np
from cilios import bind_right_lashes

SAIDA = Path(__file__).resolve().parents[1]
SOURCE = SAIDA / "leon_original.glb"
OUTPUT = SAIDA / "leon_animated.glb"
SOURCE_SHA = "0c979151648950627cb4179c01085cf1de9de0f7d8cc7d3e1d63d4ac337be0a8"


def read_header(stream):
    magic, version, _ = struct.unpack("<4sII", stream.read(12))
    size, tag = struct.unpack("<I4s", stream.read(8))
    if (magic, version, tag) != (b"glTF", 2, b"JSON"):
        raise ValueError("Cabeçalho GLB inválido")
    doc = json.loads(stream.read(size))
    size, tag = struct.unpack("<I4s", stream.read(8))
    if tag != b"BIN\0":
        raise ValueError("Bloco binário ausente")
    return doc, size


def basis(node):
    if "matrix" in node:
        return np.reshape(node["matrix"], (4, 4)).T[:3, :3]
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    rotation = np.array([
        [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
        [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
        [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)],
    ])
    return rotation @ np.diag(node.get("scale", (1, 1, 1)))


def multiply(a, b):
    return np.r_[a[3]*b[:3] + b[3]*a[:3] + np.cross(a[:3], b[:3]),
                 a[3]*b[3] - a[:3] @ b[:3]]


class ClipWriter:
    def __init__(self, doc, size):
        self.doc = doc
        self.start = size
        self.data = bytearray()
        self.bases = {}

        def walk(index, parent):
            node = doc["nodes"][index]
            self.bases[index] = parent @ basis(node)
            for child in node.get("children", []):
                walk(child, self.bases[index])

        for root in doc["scenes"][doc.get("scene", 0)]["nodes"]:
            walk(root, np.eye(3))

    def accessor(self, values, kind, *, component=5126, target=None):
        array = np.array(values, dtype={5126: "<f4", 5123: "<u2"}[component])
        views = self.doc["bufferViews"]
        view = {"buffer": 0, "byteOffset": self.start + len(self.data), "byteLength": array.nbytes}
        if target is not None:
            view["target"] = target
        views.append(view)
        self.data.extend(array.tobytes())
        entry = {"bufferView": len(views)-1, "count": len(array), "componentType": component, "type": kind}
        if kind == "SCALAR":
            entry.update(min=[float(array.min())], max=[float(array.max())])
        self.doc["accessors"].append(entry)
        return len(self.doc["accessors"])-1

    def clip(self, name, times):
        self.active = {"name": name, "channels": [], "samplers": []}
        self.doc.setdefault("animations", []).append(self.active)
        self.timeline = self.accessor(times, "SCALAR")

    def track(self, node_id, rotations):
        # Convert anatomical world axes to this joint's rest axes. FBX joints
        # in this asset have different pre-rotations, including across eyes.
        inverse = np.linalg.inv(self.bases[node_id])
        rest = np.array(self.doc["nodes"][node_id]["rotation"])
        output = []
        for euler in rotations:
            q = rest.copy()
            for axis, degrees in enumerate(euler):
                if degrees:
                    local = inverse[:, axis]
                    half = math.radians(degrees) / 2
                    delta = np.r_[local / np.linalg.norm(local) * math.sin(half), math.cos(half)]
                    q = multiply(q, delta)
            output.append(q / np.linalg.norm(q))
        sampler = {"input": self.timeline, "output": self.accessor(output, "VEC4"), "interpolation": "LINEAR"}
        self.active["channels"].append({"sampler": len(self.active["samplers"]),
                                        "target": {"node": node_id, "path": "rotation"}})
        self.active["samplers"].append(sampler)


def ease(t):
    return t*t*(3-2*t)


def blink(writer):
    # Measured separately on the two asymmetric sockets, from medial to lateral.
    closure = {
        ("right", "upper"): (29, 29, 31, 31),
        ("right", "lower"): (-6.5, -6.5, -6.5, -6.5),
        ("left", "upper"): (22, 27, 29, 23),
        ("left", "lower"): (-4, -5, -5, -4),
    }
    times = np.r_[np.linspace(0, .092, 12), np.linspace(.125, .296, 18)]
    amount = [ease(t/.092) if t < .092 else 1-ease(max(0, t-.125)/.171) for t in times]
    writer.clip("Blink", times)
    for i, node in enumerate(writer.doc["nodes"]):
        match = re.fullmatch(r"head eyelid (left|right) (upper|lower) ([1-4]) a_\d+", node["name"])
        if match:
            side, lid, section = match.groups()
            angle = closure[side, lid][int(section)-1]
            writer.track(i, [(angle*s, 0, 0) for s in amount])
    assert len(writer.active["channels"]) == 16


def idle(writer):
    # Periodic motion with matching position and velocity at the loop boundary.
    times = np.linspace(0, 12, 241)
    phase = times * (2*np.pi/12)
    rotations = np.column_stack((
        .48*np.sin(2*phase) + .15*np.sin(3*phase),
        1.08*np.sin(phase) - .31*np.sin(2*phase),
        .39*np.sin(phase) + .18*np.sin(3*phase),
    ))
    shares = {"head neck lower_096": .16, "head neck upper_097": .26, "head_098": .58}
    writer.clip("IdleHead", times)
    for i, node in enumerate(writer.doc["nodes"]):
        if node["name"] in shares:
            writer.track(i, rotations * shares[node["name"]])
    assert len(writer.active["channels"]) == 3


def export():
    with SOURCE.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SOURCE_SHA:
            raise ValueError("A cópia de origem difere do Leon usado para calibrar as pálpebras.")
        source.seek(0)
        doc, size = read_header(source)
        # The source texture is an alpha mask with white strands. A dark brown
        # base factor restores Leon's original eyebrow and eyelash appearance
        # while keeping the texture, transparency and skin weights intact.
        doc["materials"][2]["pbrMetallicRoughness"]["baseColorFactor"] = [0.055, 0.028, 0.018, 1.0]
        writer = ClipWriter(doc, size)
        blink(writer)
        idle(writer)
        bind_right_lashes(writer, source)
        size += len(writer.data)
        doc["buffers"][0]["byteLength"] = size
        header = json.dumps(doc, separators=(",", ":")).encode()
        header += b" " * (-len(header) % 4)
        with tempfile.NamedTemporaryFile(dir=SAIDA, delete=False) as temp:
            path = Path(temp.name)
        try:
            with path.open("wb") as out:
                out.write(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + size, len(header), b"JSON"))
                out.write(header)
                out.write(struct.pack("<I4s", size, b"BIN\0"))
                shutil.copyfileobj(source, out)
                out.write(writer.data)
            path.chmod(0o644)
            os.replace(path, OUTPUT)
        finally:
            path.unlink(missing_ok=True)
    print(OUTPUT)


if __name__ == "__main__":
    export()
