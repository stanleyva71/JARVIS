"""Vincula cada cílio superior direito à superfície palpebral na pose de repouso."""
import numpy as np


def read_accessor(source, bin_start, doc, index):
    accessor = doc["accessors"][index]
    view = doc["bufferViews"][accessor["bufferView"]]
    dtype = np.dtype({5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]])
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    stride = view.get("byteStride", width*dtype.itemsize)
    count = accessor["count"]
    source.seek(bin_start + view.get("byteOffset", 0) + accessor.get("byteOffset", 0))
    data = source.read((count-1)*stride + width*dtype.itemsize)
    return np.ndarray((count, width), dtype, data, strides=(stride, dtype.itemsize)).copy()


def strand_components(faces):
    neighbors = {}
    for a, b, c in faces:
        for vertex, edge in ((a, (b,c)), (b, (a,c)), (c, (a,b))):
            neighbors.setdefault(vertex, set()).update(edge)
    while neighbors:
        stack = [next(iter(neighbors))]
        component = []
        while stack:
            vertex = stack.pop()
            if vertex in neighbors:
                component.append(vertex)
                stack.extend(neighbors.pop(vertex))
        yield np.array(component)


def surface_anchor(point, triangles):
    """Closest point, including triangle edges, as a face index and barycentric coordinates."""
    a, b, c = triangles.transpose(1, 0, 2)
    u, v = b-a, c-a
    normal = np.cross(u, v)
    area_squared = (normal*normal).sum(axis=1)
    denom = np.maximum(area_squared, 1e-24)
    s = (np.cross(point-a, v)*normal).sum(axis=1) / denom
    t = (np.cross(u, point-a)*normal).sum(axis=1) / denom
    interior = np.column_stack((1-s-t, s, t))
    options = [interior]
    for start, end in ((0,1), (1,2), (2,0)):
        edge = triangles[:,end] - triangles[:,start]
        length_squared = np.maximum((edge*edge).sum(axis=1), 1e-24)
        fraction = np.clip(((point-triangles[:,start])*edge).sum(axis=1) / length_squared, 0, 1)
        bary = np.zeros_like(interior)
        bary[:,start], bary[:,end] = 1-fraction, fraction
        options.append(bary)
    candidates = np.array(options)
    projected = np.einsum("cfv,fvd->cfd", candidates, triangles)
    distance = ((projected-point)**2).sum(axis=2)
    distance[0, (interior.min(axis=1)<0) | (area_squared<1e-24)] = np.inf
    option, face = np.unravel_index(distance.argmin(), distance.shape)
    return face, candidates[option,face]


def bind_right_lashes(writer, source):
    doc = writer.doc
    start = source.tell()

    def geometry(prefix):
        mesh = next(m for m in doc["meshes"] if m["name"].startswith(prefix))
        primitive = mesh["primitives"][0]
        attrs = primitive["attributes"]
        positions, joints, weights = (read_accessor(source, start, doc, attrs[key])
                                      for key in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
        faces = read_accessor(source, start, doc, primitive["indices"]).reshape(-1, 3)
        return attrs, positions, joints, weights, faces

    attrs, pos, joints, weights, faces = geometry("5_brows-eyelashes_")
    uv = read_accessor(source, start, doc, attrs["TEXCOORD_0"])
    _, skin, skin_joints, skin_weights, skin_faces = geometry("24_head_")
    source.seek(start)  # The exporter will stream the entire original BIN.
    lid = [i for i, n in enumerate(doc["skins"][0]["joints"])
           if doc["nodes"][n]["name"].startswith("head eyelid right upper ")]
    lid_vertices = (np.isin(skin_joints, lid) & (skin_weights>0)).any(axis=1)
    skin_faces = skin_faces[lid_vertices[skin_faces].any(axis=1)]
    triangles = skin[skin_faces].astype(np.float64)
    selected = (np.isin(joints, lid) & (weights>0)).any(axis=1)
    for strand in strand_components(faces[selected[faces].any(axis=1)]):
        # On these strands the smallest V is the insertion ring, the largest V is the tip.
        ring = strand[uv[strand,1] == uv[strand,1].min()]
        root = pos[ring].mean(axis=0)
        face, bary = surface_anchor(root, triangles)
        tri = skin_faces[face]
        influences = np.bincount(skin_joints[tri].ravel(), weights=(skin_weights[tri]*bary[:,None]).ravel())
        bones = np.argsort(-influences, kind="stable")[:4]
        blend = influences[bones]
        joints[strand] = bones
        weights[strand] = blend / blend.sum()
    attrs["JOINTS_0"] = writer.accessor(joints, "VEC4", component=5123, target=34962)
    attrs["WEIGHTS_0"] = writer.accessor(weights, "VEC4", target=34962)
