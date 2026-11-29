"""Compara a exportação com a origem e grava o inventário legível do modelo."""
import hashlib
import json
import struct
from pathlib import Path

from exportar import OUTPUT, SAIDA, SOURCE, SOURCE_SHA, read_header
from cilios import read_accessor
from copy import deepcopy
import numpy as np


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inspect():
    original_author_file = SAIDA.parent / "leon_keneddyr4.glb"
    assert sha(SOURCE) == SOURCE_SHA
    if original_author_file.exists():
        assert sha(original_author_file) == SOURCE_SHA
    with SOURCE.open("rb") as src, OUTPUT.open("rb") as dst:
        doc, size = read_header(src)
        final, new_size = read_header(dst)
        bin_start = src.tell()
        # Everything except appended animation records must be byte- or value-identical.
        for key in ("accessors", "bufferViews"):
            assert final[key][:len(doc[key])] == doc[key]
        for key in doc.keys() - {"accessors", "bufferViews", "buffers", "materials", "meshes"}:
            assert doc[key] == final[key], key
        expected_meshes = deepcopy(doc["meshes"])
        lash_attrs = expected_meshes[2]["primitives"][0]["attributes"]
        exported = final["meshes"][2]["primitives"][0]["attributes"]
        dst_start = dst.tell()
        j, w = [read_accessor(src, bin_start, doc, lash_attrs[k]) for k in ("JOINTS_0","WEIGHTS_0")]
        lid = [i for i,n in enumerate(doc["skins"][0]["joints"])
               if doc["nodes"][n]["name"].startswith("head eyelid right upper ")]
        corrected = (np.isin(j,lid) & (w>0)).any(axis=1)
        for key, original in (("JOINTS_0",j), ("WEIGHTS_0",w)):
            lash_attrs[key] = exported[key]
            actual = read_accessor(dst, dst_start, final, exported[key])
            assert np.array_equal(actual[~corrected], original[~corrected])
            assert not np.array_equal(actual[corrected], original[corrected])
            if key == "WEIGHTS_0":
                assert np.allclose(actual.sum(axis=1), 1, atol=1e-5)
        assert final["meshes"] == expected_meshes
        src.seek(bin_start)
        dst.seek(dst_start)
        assert final["materials"][:2] == doc["materials"][:2]
        assert final["materials"][3:] == doc["materials"][3:]
        assert final["materials"][2]["pbrMetallicRoughness"]["baseColorFactor"] == [0.055, 0.028, 0.018, 1.0]
        assert final.keys() - doc.keys() == {"animations"}
        assert size < new_size == final["buffers"][0]["byteLength"]
        assert dst.tell() + new_size == OUTPUT.stat().st_size
        remaining = size
        while remaining:
            count = min(remaining, 1024*1024)
            assert src.read(count) == dst.read(count), "Dados de origem alterados"
            remaining -= count
        animations = {a["name"]: a["channels"] for a in final["animations"]}
        assert {k:len(v) for k,v in animations.items()} == {"Blink":16, "IdleHead":3}
        targets = [{c["target"]["node"] for c in channels} for channels in animations.values()]
        assert targets[0].isdisjoint(targets[1])
        textures = []
        for i, tex in enumerate(doc["textures"]):
            image = doc["images"][tex["source"]]
            view = doc["bufferViews"][image["bufferView"]]
            src.seek(bin_start + view["byteOffset"] + 16)
            width, height = struct.unpack(">II", src.read(8))
            textures.append({"id": i, "imagem": tex["source"], "formato": image["mimeType"],
                             "dimensoes": [width,height], "sampler": tex["sampler"],
                             "bufferView": image["bufferView"]})
    parents = {c:i for i,n in enumerate(doc["nodes"]) for c in n.get("children", [])}
    joints = set(doc["skins"][0]["joints"])
    nodes = [{"id": i, "nome": n["name"], "pai": parents.get(i), "junta": i in joints,
              **{k: n[k] for k in ("mesh","skin") if k in n}} for i,n in enumerate(doc["nodes"])]
    meshes = [{"id": i, "nome": m["name"],
               "primitivas": [{"material": p["material"], "vertices": doc["accessors"][p["attributes"]["POSITION"]]["count"],
                               "triangulos": doc["accessors"][p["indices"]]["count"]//3,
                               "morph_targets": len(p.get("targets", []))}
                              for p in m["primitives"]]} for i,m in enumerate(doc["meshes"])]
    inventory = {"creditos": doc["asset"], "sha256_original": SOURCE_SHA, "sha256_animado": sha(OUTPUT),
                 "bytes_binarios_originais_comparados": size, "malhas": meshes, "materiais": doc["materials"],
                 "texturas": textures, "samplers": doc["samplers"], "hierarquia": nodes, "skins": doc["skins"],
                 "animacoes_originais": doc.get("animations", []),
                 "animacoes_exportadas": {k: [nodes[c["target"]["node"]]["nome"] for c in v] for k,v in animations.items()}}
    target = SAIDA / "validacao" / "inventario.json"
    target.write_text(json.dumps(inventory, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(meshes)} malhas, {len(textures)} texturas, {len(joints)} juntas. Preservação confirmada.")


if __name__ == "__main__":
    inspect()
