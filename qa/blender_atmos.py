"""Noir atmosphere + film grade + a Vertigo camera for the Blender twin (run after blender_scene.py).

exec(open(this).read(), {'DZ': {'atmos': 'street-atmos.json', 'camera': 'street-diva-camera.json'}})

Numbers come from the web source so Blender matches it:
- haze.ts: colour = mix(c, dark, weight * smoothstep(near, far, aimZ - z)); three z is -y here.
- atmosphere.ts: crossed beam planes (cone x vertical x depth fade, additive, beat pulse) and
  520 slanted rain streaks falling 5.8 units per beat, wrapped around the aim plane.
- post: UnrealBloom 0.32 over 0.62, then the film grade on display values: S-curve,
  lens vignette, mid-tone grain.
- Vertigo: a second camera that dollies on the dancer while the lens follows the distance, so
  she keeps her size and the street behind stretches (lens = 36 * distance / frame width).
"""
import json
import math
import os
import bpy
import numpy as np

CFG = globals().get('DZ', {})
ATMOS = json.load(open(CFG['atmos'], encoding='utf-8'))
CAMS = json.load(open(CFG['camera'], encoding='utf-8'))
AIM_Y = CFG.get('aim_y', 0.47)  # web aim plane (three z = -0.47), fitted from the recorded lens
BPF = CFG.get('beats_per_frame', 0.0625)  # 90 bpm at 24 fps
# Fitted against the web refs (median luma per frame): the GLB loses some light the web blooms,
# and the web ghost reads about half as strong as the shader formula once trails sit under it.
BLOOM_GAIN = CFG.get('bloom_gain', 4.0)
ECHO_GAIN = CFG.get('echo', 0.5)
HAZE_NEAR, HAZE_FAR = 14.0, 125.0
HAZE_RGB = (0.00212, 0.00212, 0.00212, 1)  # 0x070707 in linear
BEAM_RGB = (0.807, 0.855, 0.922, 1)  # 0xe8eef6
SIGNAL_RGB = (1.0, 0.0123, 0.026, 1)  # 0xff1e2d
FRAMES = len(CAMS['frames'])


def beats_at(frame):
    return (frame - 1) * BPF


def pulse_at(frame):
    phase = beats_at(frame) % 1
    swell = phase / 0.06 if phase < 0.06 else math.exp(-5 * (phase - 0.06))
    return 1 + 0.14 * swell


# ---------------------------------------------------------------- shader helpers
def sh_math(nt, op, a, b=None, clamp=False, c=None):
    n = nt.nodes.new('ShaderNodeMath')
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def sh_smooth(nt, e0, e1, x):
    """GLSL smoothstep(e0, e1, x); works with e0 > e1 like the web shaders."""
    t = sh_math(nt, 'DIVIDE', sh_math(nt, 'SUBTRACT', x, e0), e1 - e0, clamp=True)
    return sh_math(nt, 'MULTIPLY', sh_math(nt, 'MULTIPLY', t, t),
                   sh_math(nt, 'MULTIPLY_ADD', t, -2.0, c=3.0))


def world_y(nt):
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    return sep.outputs['Y']


def depth_past_aim(nt):
    return sh_math(nt, 'SUBTRACT', world_y(nt), AIM_Y)


# ---------------------------------------------------------------- haze
def haze_weight(mat, colour):
    if mat.blend_method == 'BLEND':
        return 0.85  # sign faces
    r, g, b = colour[:3]
    if min(r, g, b) > 0.95:
        return 0.16  # lamps, kept glowing through the mist
    if r > 0.4 and g < 0.05 and b < 0.08:
        return 0.25  # the red signal accents
    return 0.92


def add_haze(mat):
    nt = mat.node_tree
    if nt is None or nt.get('dz_haze'):
        return False
    fac_in = None
    emissions = [n for n in nt.nodes if n.bl_idname == 'ShaderNodeEmission']
    principled = [n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled']
    if emissions:
        em = emissions[0]
        sock = em.inputs['Color']
        weight = haze_weight(mat, sock.default_value)
        fac = sh_math(nt, 'MULTIPLY', sh_smooth(nt, HAZE_NEAR, HAZE_FAR, depth_past_aim(nt)), weight)
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        nt.links.new(fac, mix.inputs['Factor'])
        if sock.is_linked:
            nt.links.new(sock.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = sock.default_value
        mix.inputs[7].default_value = HAZE_RGB
        nt.links.new(mix.outputs[2], sock)
        fac_in = weight
    elif principled:
        # Line material (black ink): haze shows up as emitted dark mist on top.
        p = principled[0]
        fac = sh_math(nt, 'MULTIPLY', sh_smooth(nt, HAZE_NEAR, HAZE_FAR, depth_past_aim(nt)), 1.0)
        p.inputs['Emission Color'].default_value = HAZE_RGB
        nt.links.new(fac, p.inputs['Emission Strength'])
        fac_in = 1.0
    nt['dz_haze'] = fac_in or 0
    return fac_in is not None


# ---------------------------------------------------------------- beams
def three_to_bl(p):
    return (p[0], -p[2], p[1])


def beam_quads(light):
    w, h = light['width'], light['height']
    tilt = light.get('tilt', 0.0)
    ct, st = math.cos(tilt), math.sin(tilt)
    quads = [
        [(-w / 2, -h, 0), (w / 2, -h, 0), (w / 2, 0, 0), (-w / 2, 0, 0)],
        [(0, -h, w / 2), (0, -h, -w / 2), (0, 0, -w / 2), (0, 0, w / 2)],
    ]
    out = []
    for q in quads:
        pts = []
        for x, y, z in q:
            rx, ry = x * ct - y * st, x * st + y * ct  # rotation.z = tilt (three)
            pts.append(three_to_bl((rx + light['x'], ry + light['y'], z + light['z'])))
        out.append(pts)
    return out


def additive_mat(name, colour, strength_socket_fn):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.blend_method = 'BLEND'
    mat.shadow_method = 'NONE'
    mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    add = nt.nodes.new('ShaderNodeAddShader')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = colour
    nt.links.new(strength_socket_fn(nt), em.inputs['Strength'])
    nt.links.new(tr.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs['Surface'])
    return mat


def beam_strength(opacity_node_name):
    def build(nt):
        uv = nt.nodes.new('ShaderNodeUVMap')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(uv.outputs[0], sep.inputs[0])
        u, down = sep.outputs['X'], sep.outputs['Y']
        spread = sh_math(nt, 'MULTIPLY_ADD', down, 0.22 - 0.95, c=0.95)
        edge = sh_math(nt, 'DIVIDE', sh_math(nt, 'ABSOLUTE', sh_math(nt, 'MULTIPLY_ADD', u, 2.0, c=-1.0)), spread)
        cone = sh_smooth(nt, 1.0, 0.05, edge)
        vertical = sh_math(nt, 'MULTIPLY', sh_math(nt, 'POWER', down, 0.75), sh_smooth(nt, 0.0, 0.22, down))
        fade = sh_math(nt, 'MULTIPLY_ADD', sh_smooth(nt, 14.0, 95.0, depth_past_aim(nt)), -0.72, c=1.0)
        opacity = nt.nodes.new('ShaderNodeValue')
        opacity.name = opacity_node_name
        a = sh_math(nt, 'MULTIPLY', sh_math(nt, 'MULTIPLY', cone, vertical), fade)
        return sh_math(nt, 'MULTIPLY', a, opacity.outputs[0])
    return build


def build_beams(coll):
    groups = {'plain': [], 'signal': []}
    for light in ATMOS['lights']:
        groups['signal' if light.get('signal') else 'plain'].extend(beam_quads(light))
    made = []
    for kind, quads in groups.items():
        if not quads:
            continue
        verts = [p for q in quads for p in q]
        faces = [tuple(range(i * 4, i * 4 + 4)) for i in range(len(quads))]
        me = bpy.data.meshes.new(f'DZ_Beams_{kind}')
        me.from_pydata(verts, [], faces)
        uv = me.uv_layers.new(name='UVMap')
        corner_uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
        for li, loop in enumerate(me.loops):
            uv.data[li].uv = corner_uv[li % 4]
        colour = SIGNAL_RGB if kind == 'signal' else BEAM_RGB
        base = 0.2 if kind == 'signal' else 0.13
        mat = additive_mat(f'DZ_Beam_{kind}', colour, beam_strength('opacity'))
        me.materials.append(mat)
        ob = bpy.data.objects.new(f'DZ_Beams_{kind}', me)
        coll.objects.link(ob)
        val = mat.node_tree.nodes['opacity'].outputs[0]
        for f in range(1, FRAMES + 1):
            val.default_value = base * pulse_at(f)
            val.keyframe_insert('default_value', frame=f)
        made.append(ob)
    return made


# ---------------------------------------------------------------- rain
RAIN_SPAN_Y, RAIN_SPAN_Z, STREAK, SLANT = 20.0, 56.0, 0.72, 0.11


def gn_math(nt, op, a, b=None, c=None):
    n = nt.nodes.new('ShaderNodeMath')
    n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def gn_smooth(nt, e0, e1, x):
    t = gn_math(nt, 'DIVIDE', gn_math(nt, 'SUBTRACT', x, e0), e1 - e0)
    t = gn_math(nt, 'MINIMUM', gn_math(nt, 'MAXIMUM', t, 0.0), 1.0)
    return gn_math(nt, 'MULTIPLY', gn_math(nt, 'MULTIPLY', t, t), gn_math(nt, 'MULTIPLY_ADD', t, -2.0, 3.0))


def rain_group(base_z):
    g = bpy.data.node_groups.new('DZ_Rain', 'GeometryNodeTree')
    g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    fall_sock = g.interface.new_socket('Fall', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    n, link = g.nodes, g.links.new
    gin, gout = n.new('NodeGroupInput'), n.new('NodeGroupOutput')
    pos = n.new('GeometryNodeInputPosition')
    sep = n.new('ShaderNodeSeparateXYZ')
    link(pos.outputs[0], sep.inputs[0])
    phase = n.new('GeometryNodeInputNamedAttribute')
    phase.data_type = 'FLOAT'
    phase.inputs['Name'].default_value = 'phase'
    tip = n.new('GeometryNodeInputNamedAttribute')
    tip.data_type = 'FLOAT'
    tip.inputs['Name'].default_value = 'tip'
    ph, tp = phase.outputs['Attribute'], tip.outputs['Attribute']
    # y = mod(y0 - fall - phase * span, span) + base, then the streak tip on top.
    raw = gn_math(g, 'SUBTRACT', gn_math(g, 'SUBTRACT', sep.outputs['Z'], gin.outputs['Fall']),
                  gn_math(g, 'MULTIPLY', ph, RAIN_SPAN_Y))
    wrapped = gn_math(g, 'SUBTRACT', raw, gn_math(g, 'MULTIPLY', gn_math(g, 'FLOOR', gn_math(g, 'DIVIDE', raw, RAIN_SPAN_Y)), RAIN_SPAN_Y))
    z = gn_math(g, 'ADD', gn_math(g, 'ADD', wrapped, base_z), gn_math(g, 'MULTIPLY', tp, STREAK))
    x = gn_math(g, 'ADD', sep.outputs['X'], gn_math(g, 'MULTIPLY', tp, SLANT))
    comb = n.new('ShaderNodeCombineXYZ')
    link(x, comb.inputs[0])
    link(sep.outputs['Y'], comb.inputs[1])
    link(z, comb.inputs[2])
    setp = n.new('GeometryNodeSetPosition')
    link(gin.outputs[0], setp.inputs['Geometry'])
    link(comb.outputs[0], setp.inputs['Position'])
    fade_top = gn_smooth(g, base_z + RAIN_SPAN_Y, base_z + RAIN_SPAN_Y - 2.5, z)
    fade_bot = gn_smooth(g, base_z, base_z + 1.5, z)
    fade_depth = gn_math(g, 'MULTIPLY_ADD', gn_smooth(g, 10.0, 48.0, gn_math(g, 'SUBTRACT', sep.outputs['Y'], AIM_Y)), -0.75, 1.0)
    head = gn_math(g, 'MULTIPLY_ADD', gn_math(g, 'SUBTRACT', 1.0, tp), 0.65, 0.35)
    alpha = gn_math(g, 'MULTIPLY', gn_math(g, 'MULTIPLY', head, fade_top), gn_math(g, 'MULTIPLY', fade_bot, fade_depth))
    store = n.new('GeometryNodeStoreNamedAttribute')
    store.data_type = 'FLOAT'
    store.domain = 'POINT'
    store.inputs['Name'].default_value = 'ralpha'
    link(setp.outputs[0], store.inputs['Geometry'])
    link(alpha, store.inputs['Value'])
    to_curve = n.new('GeometryNodeMeshToCurve')
    circle = n.new('GeometryNodeCurvePrimitiveCircle')
    circle.inputs['Resolution'].default_value = 3
    circle.inputs['Radius'].default_value = CFG.get('rain_radius', 0.01)
    to_mesh = n.new('GeometryNodeCurveToMesh')
    link(store.outputs[0], to_curve.inputs['Mesh'])
    link(to_curve.outputs[0], to_mesh.inputs['Curve'])
    link(circle.outputs[0], to_mesh.inputs['Profile Curve'])
    link(to_mesh.outputs[0], gout.inputs[0])
    return g, fall_sock.identifier


def rain_strength(nt):
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'ralpha'
    return sh_math(nt, 'MULTIPLY', attr.outputs['Fac'], 0.34)


def build_rain(coll):
    aim_three = -AIM_Y
    verts, edges, phases, tips = [], [], [], []
    for x, y, z, ph in ATMOS['rain']:
        rel = ((z - aim_three + RAIN_SPAN_Z) % RAIN_SPAN_Z) - (RAIN_SPAN_Z - 6)
        bl = three_to_bl((x, y, aim_three + rel))
        i = len(verts)
        verts += [bl, bl]
        edges.append((i, i + 1))
        phases += [ph, ph]
        tips += [0.0, 1.0]
    me = bpy.data.meshes.new('DZ_Rain')
    me.from_pydata(verts, edges, [])
    for name, vals in (('phase', phases), ('tip', tips)):
        a = me.attributes.new(name, 'FLOAT', 'POINT')
        a.data.foreach_set('value', vals)
    ob = bpy.data.objects.new('DZ_Rain', me)
    coll.objects.link(ob)
    group, fall_id = rain_group(ATMOS['subject'][1])
    mod = ob.modifiers.new('Rain', 'NODES')
    mod.node_group = group
    for f in range(1, FRAMES + 1):
        mod[fall_id] = beats_at(f) * 5.8
        ob.keyframe_insert(f'modifiers["Rain"]["{fall_id}"]', frame=f)
    mat = additive_mat('DZ_Rain', (0.92, 0.92, 0.92, 1), rain_strength)
    me.materials.append(mat)
    return ob


# ---------------------------------------------------------------- grade
def vignette_image(w=1920, h=1080):
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = ((xs + 0.5) / w - 0.5) * (w / h)
    dy = (ys + 0.5) / h - 0.5
    r = np.sqrt(dx * dx + dy * dy)
    t = np.clip((r - 1.18) / (0.28 - 1.18), 0, 1)
    vig = 1 + (t * t * (3 - 2 * t) - 1) * 0.58
    img = bpy.data.images.get('DZ_Vignette') or bpy.data.images.new('DZ_Vignette', w, h, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    px = np.stack([vig, vig, vig, np.ones_like(vig)], -1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def s_curve(x):
    t = np.clip((x - 0.055) / (0.92 - 0.055), 0, 1)
    c = t * t * (3 - 2 * t)
    return c + (c * c * (3 - 2 * c) - c) * 0.25


# UnrealBloom on the 1232 px wide web canvas: 5 mips, kernel radius k = [3,5,7,9,11] texels with
# sigma = k, cut at k and renormalised, so close to a box of std 0.58 k. Mip i is 2^(i+1) smaller
# and blurs the previous mip's result, so the spreads add in quadrature. Canvas px below.
# Each mip weight is lerp(f, 1.2 - f, radius).
WEB_W = 1232
BLOOM_SIGMA_PX = [3.5, 12.1, 34.7, 90.4, 222.0]
BLOOM_FACTORS = [1.0, 0.8, 0.6, 0.4, 0.2]


def relative_blur(n, sigma_frac_w, aspect=16 / 9):
    """Gaussian blur sized as a share of the frame, so 50% previews and full renders agree."""
    b = n.new('CompositorNodeBlur')
    b.filter_type = 'GAUSS'
    b.use_relative = True
    b.aspect_correction = 'NONE'
    pct = 100 * sigma_frac_w * CFG.get('blur_radius_per_sigma', 2.5)
    b.factor_x = min(pct, 100)
    b.factor_y = min(pct * aspect, 100)
    return b


def build_bloom(n, link, image):
    """Web bloom: pixels over the threshold keep their full colour (no knee subtraction), blurred
    on 5 scales and added at strength 0.32. This wide sum is what lifts the night street to grey."""
    bl = ATMOS['bloom']
    lum = n.new('CompositorNodeRGBToBW')
    link(image, lum.inputs[0])
    gate = n.new('CompositorNodeMath')
    gate.operation = 'GREATER_THAN'
    link(lum.outputs[0], gate.inputs[0])
    gate.inputs[1].default_value = bl['threshold']
    bright = n.new('CompositorNodeMixRGB')
    bright.blend_type = 'MULTIPLY'
    link(image, bright.inputs[1])
    link(gate.outputs[0], bright.inputs[2])
    total = image
    for sigma, f in zip(BLOOM_SIGMA_PX, BLOOM_FACTORS):
        blur = relative_blur(n, sigma / WEB_W)
        link(bright.outputs[0], blur.inputs['Image'])
        weight = f + (1.2 - 2 * f) * bl['radius']
        add = n.new('CompositorNodeMixRGB')
        add.blend_type = 'ADD'
        add.inputs[0].default_value = bl['strength'] * weight * BLOOM_GAIN
        link(total, add.inputs[1])
        link(blur.outputs[0], add.inputs[2])
        total = add.outputs[0]
    return total


def build_halation(n, link, image):
    """Grade halation on display values: rings of 5.5 and 17 px per 720 px of height."""
    total = image
    for floor, radius_px, gain in ((0.68, 5.5, 0.88), (0.72, 17.0, 0.6)):
        over = n.new('CompositorNodeMixRGB')
        over.blend_type = 'SUBTRACT'
        over.use_clamp = True
        link(image, over.inputs[1])
        over.inputs[2].default_value = (floor, floor, floor, 1)
        blur = relative_blur(n, radius_px / 720 * 9 / 16 / CFG.get('blur_radius_per_sigma', 2.5))
        link(over.outputs[0], blur.inputs['Image'])
        add = n.new('CompositorNodeMixRGB')
        add.blend_type = 'ADD'
        add.inputs[0].default_value = gain * CFG.get('halation', 1.0)
        link(total, add.inputs[1])
        link(blur.outputs[0], add.inputs[2])
        total = add.outputs[0]
    return total


TRAIL_DAMP = 0.78  # DEFAULT_POST.trails
TRAIL_FLOOR = 0.1  # AfterimagePass drops old texels at or under this, per channel


def trail_seed(path, w, h):
    """Black frame 0 so the feedback read at frame 1 finds a file of the right size."""
    img = bpy.data.images.new('DZ_TrailSeed', w, h, float_buffer=True)
    img.filepath_raw = path
    img.file_format = 'OPEN_EXR'
    img.save()
    bpy.data.images.remove(img)


def build_trails(sc, n, link, image):
    """three AfterimagePass after OutputPass: out = max(new, old * damp * (old > 0.1)), per channel.
    Blender has no frame history, so each frame writes its trail buffer to EXR and the next frame
    reads it back (Image sequence, offset -1). Render frames in order for this to hold."""
    folder = CFG.get('trail_dir', os.path.join(os.path.dirname(CFG['atmos']), 'trails'))
    os.makedirs(folder, exist_ok=True)
    for name in os.listdir(folder):
        if name.endswith('.exr'):
            os.remove(os.path.join(folder, name))
    pct = sc.render.resolution_percentage / 100
    trail_seed(os.path.join(folder, 'trail_0000.exr'), int(sc.render.resolution_x * pct),
               int(sc.render.resolution_y * pct))
    old_img = bpy.data.images.load(os.path.join(folder, 'trail_0000.exr'), check_existing=False)
    old_img.name = 'DZ_TrailPrev'
    old_img.source = 'SEQUENCE'
    old_img.colorspace_settings.name = 'Non-Color'
    old = n.new('CompositorNodeImage')
    old.image = old_img
    old.frame_duration = FRAMES + 1
    old.frame_start = 1
    old.frame_offset = -1
    old.use_auto_refresh = True
    sep_old, sep_new = n.new('CompositorNodeSeparateColor'), n.new('CompositorNodeSeparateColor')
    link(old.outputs['Image'], sep_old.inputs[0])
    link(image, sep_new.inputs[0])
    comb = n.new('CompositorNodeCombineColor')
    for ch in range(3):
        keep = n.new('CompositorNodeMath')
        keep.operation = 'GREATER_THAN'
        link(sep_old.outputs[ch], keep.inputs[0])
        keep.inputs[1].default_value = TRAIL_FLOOR
        faded = n.new('CompositorNodeMath')
        faded.operation = 'MULTIPLY'
        link(sep_old.outputs[ch], faded.inputs[0])
        faded.inputs[1].default_value = TRAIL_DAMP * CFG.get('trails', 1.0)
        held = n.new('CompositorNodeMath')
        held.operation = 'MULTIPLY'
        link(faded.outputs[0], held.inputs[0])
        link(keep.outputs[0], held.inputs[1])
        top = n.new('CompositorNodeMath')
        top.operation = 'MAXIMUM'
        link(sep_new.outputs[ch], top.inputs[0])
        link(held.outputs[0], top.inputs[1])
        link(top.outputs[0], comb.inputs[ch])
    out = n.new('CompositorNodeOutputFile')
    out.base_path = folder
    out.format.file_format = 'OPEN_EXR'
    out.format.color_depth = '16'
    out.file_slots[0].path = 'trail_'
    link(comb.outputs[0], out.inputs[0])
    return comb.outputs[0]


NOIR_MAX_ECHO = 0.45  # lens-fx.ts
ECHO_DECAY = 5
ECHO_ZOOM_MIN, ECHO_ZOOM_GROW = 0.035, 0.11


def echo_at(frame):
    return NOIR_MAX_ECHO * math.exp(-ECHO_DECAY * (beats_at(frame) % 1)) * ECHO_GAIN


def build_echo(n, link, graded, ghost_src):
    """Noir beat ghost: the frame (before halation) enlarged by 1 + zoom, twisted a little, laid
    over as light: c = 1 - (1 - c)(1 - ghost * echo). Full 0.45 on each beat, gone by the next."""
    tf = n.new('CompositorNodeTransform')
    tf.filter_type = 'BILINEAR'
    link(ghost_src, tf.inputs['Image'])
    dim = n.new('CompositorNodeMixRGB')
    dim.blend_type = 'MULTIPLY'
    dim.inputs[0].default_value = 1
    link(tf.outputs[0], dim.inputs[1])
    screen = n.new('CompositorNodeMixRGB')
    screen.blend_type = 'SCREEN'
    screen.inputs[0].default_value = 1
    link(graded, screen.inputs[1])
    link(dim.outputs[0], screen.inputs[2])
    for f in range(1, FRAMES + 1):
        e = echo_at(f)
        norm = min(1.0, e / NOIR_MAX_ECHO)
        tf.inputs['Scale'].default_value = 1 + ECHO_ZOOM_MIN + ECHO_ZOOM_GROW * (1 - norm)
        twist = 0.045 * (1 - norm) * (1 if f % 2 == 0 else -1) if norm > 0.01 else 0.0
        tf.inputs['Angle'].default_value = twist
        dim.inputs[2].default_value = (e, e, e, 1)
        tf.inputs['Scale'].keyframe_insert('default_value', frame=f)
        tf.inputs['Angle'].keyframe_insert('default_value', frame=f)
        dim.inputs[2].keyframe_insert('default_value', frame=f)
    return screen.outputs[0]


def build_grade(sc, bloom_intensity=0.0):
    sc.eevee.use_bloom = bloom_intensity > 0
    sc.eevee.bloom_intensity = bloom_intensity
    sc.view_settings.view_transform = 'Standard'
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    n, link = nt.nodes, nt.links.new
    rl = n.new('CompositorNodeRLayers')
    bloomed = build_bloom(n, link, rl.outputs['Image'])
    to_disp = n.new('CompositorNodeGamma')
    to_disp.inputs[1].default_value = 1 / 2.2
    link(bloomed, to_disp.inputs[0])
    shoulder = n.new('CompositorNodeMixRGB')  # display values past white clip at 1
    shoulder.blend_type = 'MIX'
    shoulder.inputs[0].default_value = 0
    shoulder.use_clamp = True
    trailed = build_trails(sc, n, link, to_disp.outputs[0]) if CFG.get('trails', 1.0) > 0 else to_disp.outputs[0]
    haloed = build_halation(n, link, trailed)
    echoed = build_echo(n, link, haloed, trailed) if ECHO_GAIN > 0 else haloed
    link(echoed, shoulder.inputs[1])
    curves = n.new('CompositorNodeCurveRGB')
    cm = curves.mapping
    c = cm.curves[3]
    xs = np.linspace(0, 1, 17)
    while len(c.points) < len(xs):
        c.points.new(0.5, 0.5)
    for p, x in zip(c.points, xs):
        p.location = (float(x), float(s_curve(x)))
    cm.update()
    link(shoulder.outputs[0], curves.inputs['Image'])
    vimg = n.new('CompositorNodeImage')
    vimg.image = vignette_image()
    scale = n.new('CompositorNodeScale')
    scale.space = 'RENDER_SIZE'
    scale.frame_method = 'STRETCH'
    link(vimg.outputs[0], scale.inputs[0])
    vig = n.new('CompositorNodeMixRGB')
    vig.blend_type = 'MULTIPLY'
    link(curves.outputs[0], vig.inputs[1])
    link(scale.outputs[0], vig.inputs[2])
    # Grain: g * 0.2 * (1 - 0.72 |2l - 1|), white noise that changes every frame.
    tex = bpy.data.textures.get('DZ_Grain') or bpy.data.textures.new('DZ_Grain', 'NOISE')
    tnode = n.new('CompositorNodeTexture')
    tnode.texture = tex
    lum = n.new('CompositorNodeRGBToBW')
    link(vig.outputs[0], lum.inputs[0])

    def cm_math(op, a, b=None, c=None):
        m = n.new('CompositorNodeMath')
        m.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                link(v, m.inputs[i])
        return m.outputs[0]

    k = cm_math('MULTIPLY_ADD', cm_math('ABSOLUTE', cm_math('MULTIPLY_ADD', lum.outputs[0], 2.0, -1.0)), -0.72, 1.0)
    g = cm_math('MULTIPLY', cm_math('MULTIPLY', cm_math('SUBTRACT', tnode.outputs['Value'], 0.5), 0.2), k)
    add = n.new('CompositorNodeMixRGB')
    add.blend_type = 'ADD'
    link(vig.outputs[0], add.inputs[1])
    link(g, add.inputs[2])
    to_lin = n.new('CompositorNodeGamma')
    to_lin.inputs[1].default_value = 2.2
    link(add.outputs[0], to_lin.inputs[0])
    comp = n.new('CompositorNodeComposite')
    link(to_lin.outputs[0], comp.inputs[0])


# ---------------------------------------------------------------- vertigo camera
def dancer_chest():
    pel = next(o for o in bpy.data.objects if o.name.endswith('_pelvis'))
    sc = bpy.context.scene
    out = []
    for f in range(1, FRAMES + 1):
        sc.frame_set(f)
        p = pel.matrix_world.translation
        out.append((p.x, p.y, p.z + 0.7))  # mid body: keeps head and feet in frame
    return out


def build_vertigo(chest, frame_h=3.3, near=2.6, far=70.0, period=192):
    cam_data = bpy.data.cameras.new('VertigoCamera')
    cam_data.sensor_fit = 'HORIZONTAL'
    cam_data.sensor_width = 36
    cam_data.clip_start = 0.1
    cam_data.clip_end = 1500
    cam = bpy.data.objects.new('VertigoCamera', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.rotation_mode = 'XYZ'
    frame_w = frame_h * 16 / 9
    ln_near, ln_far = math.log(near), math.log(far)
    for i, (x, y, z) in enumerate(chest, start=1):
        # Starts long (flat tele), dollies in to wide and back out, one swing every 3 bars.
        s = 0.5 + 0.5 * math.cos(2 * math.pi * (i - 1) / period)
        s = s * s * (3 - 2 * s)  # linger at both ends like a crane move
        d = math.exp(ln_near + (ln_far - ln_near) * s)
        cam.location = (x, y - d, 1.35)
        pitch = math.atan2(z - 1.35, d)
        cam.rotation_euler = (math.radians(90) + pitch, 0, 0)
        cam_data.lens = 36 * d / frame_w
        cam.keyframe_insert('location', frame=i)
        cam.keyframe_insert('rotation_euler', frame=i)
        cam_data.keyframe_insert('lens', frame=i)
    return cam


def main():
    sc = bpy.context.scene
    if CFG.get('only') == 'grade':
        build_grade(sc, CFG.get('bloom', 0.0))
        return
    if CFG.get('only') == 'vertigo':
        old = bpy.data.objects.get('VertigoCamera')
        if old is not None:
            bpy.data.cameras.remove(old.data)
        build_vertigo(dancer_chest())
        return
    sc.name = 'Pho dem - Web'
    coll = bpy.data.collections.new('DZ_Atmosphere')
    sc.collection.children.link(coll)
    hazed = sum(1 for m in list(bpy.data.materials) if add_haze(m))
    beams = build_beams(coll)
    rain = build_rain(coll)
    build_grade(sc, CFG.get('bloom', 0.0))
    chest = dancer_chest()
    vertigo = build_vertigo(chest)
    sc.frame_set(1)
    print('hazed', hazed, 'beams', [b.name for b in beams], 'rain', rain.name, 'vertigo', vertigo.name)


main()
