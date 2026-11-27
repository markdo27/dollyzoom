"""Build the Blender twin of a web export (run inside Blender: exec(open(this).read(), {'DZ': {...}})).

DZ keys: glb, camera (json from qa/export_blender.py), line (tube radius in scene units, default 0.6).
- Imports the GLB (meshes, lines, signs, dancer + mover animation).
- Keys a camera every frame from the web's own numbers. The web uses an off-axis frustum, which maps
  exactly onto Blender's lens + shift: lens = 18 * m0 on a 36 mm horizontal sensor, shift_x = m8 / 2,
  shift_y = m9 * m0 / (2 * m5). three.js (x, y, z) becomes Blender (x, -z, y) like the glTF importer.
- Turns line primitives (loose edges) into thin tubes so outlines render in EEVEE.
"""
import json
import math
import bpy
from mathutils import Matrix, Quaternion

CFG = globals().get('DZ', {})
GLB = CFG['glb']
CAM = CFG['camera']
LINE = CFG.get('line', 0.6)


def reset():
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)


def to_blender_pos(p):
    return (p[0], -p[2], p[1])


def to_blender_quat(q):
    x, y, z, w = q
    return Quaternion((w, x, -z, y))


def build_camera(data):
    sc = bpy.context.scene
    frames = data['frames']
    sc.render.fps = data['fps']
    sc.frame_start, sc.frame_end = 1, len(frames)
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    cam_data = bpy.data.cameras.new('WebCamera')
    cam_data.sensor_fit = 'HORIZONTAL'
    cam_data.sensor_width = 36
    cam = bpy.data.objects.new('WebCamera', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.rotation_mode = 'QUATERNION'
    rest = Quaternion((1, 0, 0), math.radians(90))
    for i, f in enumerate(frames, start=1):
        cam.location = to_blender_pos(f['p'])
        cam.rotation_quaternion = to_blender_quat(f['q']) @ rest
        cam_data.lens = 18 * f['m0']
        cam_data.shift_x = f['m8'] / 2
        cam_data.shift_y = f['m9'] * f['m0'] / (2 * f['m5'])
        cam_data.clip_start = f['near']
        cam_data.clip_end = f['far']
        cam.keyframe_insert('location', frame=i)
        cam.keyframe_insert('rotation_quaternion', frame=i)
        for path in ('lens', 'shift_x', 'shift_y', 'clip_start', 'clip_end'):
            cam_data.keyframe_insert(path, frame=i)
    # The web jumps cut to cut; linear keys between recorded frames keep its motion exact.
    for anim in (cam.animation_data, cam_data.animation_data):
        for fc in anim.action.fcurves:
            for k in fc.keyframe_points:
                k.interpolation = 'LINEAR'
    return cam


def tube_lines(radius):
    """Loose-edge meshes (three.js LineSegments) get a geometry-nodes tube keeping their material."""
    group = bpy.data.node_groups.get('DZ_LineTube')
    if group is None:
        group = bpy.data.node_groups.new('DZ_LineTube', 'GeometryNodeTree')
        group.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
        group.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        n = group.nodes
        gin, gout = n.new('NodeGroupInput'), n.new('NodeGroupOutput')
        to_curve = n.new('GeometryNodeMeshToCurve')
        circle = n.new('GeometryNodeCurvePrimitiveCircle')
        circle.inputs['Resolution'].default_value = 4
        circle.inputs['Radius'].default_value = radius
        to_mesh = n.new('GeometryNodeCurveToMesh')
        link = group.links.new
        link(gin.outputs[0], to_curve.inputs['Mesh'])
        link(to_curve.outputs['Curve'], to_mesh.inputs['Curve'])
        link(circle.outputs['Curve'], to_mesh.inputs['Profile Curve'])
        link(to_mesh.outputs['Mesh'], gout.inputs[0])
    count = 0
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or len(ob.data.polygons) or not len(ob.data.edges):
            continue
        mod = ob.modifiers.new('LineTube', 'NODES')
        mod.node_group = group
        count += 1
    return count


def main():
    reset()
    with open(CAM, encoding='utf-8') as fh:
        data = json.load(fh)
    build_camera(data)
    lines = tube_lines(LINE)
    sc = bpy.context.scene
    # glTF imports the clip as NLA-free actions on each node; make sure they play from frame 1.
    print('objects', len(bpy.data.objects), 'actions', len(bpy.data.actions), 'line objects', lines,
          'frames', sc.frame_start, sc.frame_end)


main()
