"""Builds an Ableton Live 12 set from the stems written by qa/export_ableton_stems.mjs.

    python qa/build_ableton_set.py "<project dir>" [template.als]

Reads <project dir>/stems.json, starts from Live's built-in DefaultLiveSet.als, and writes
<project dir>/<title>.als: tempo and key set, one audio track per stem (warped arrangement clip from
bar 1), the game's mastered mix as a muted reference track, one MIDI track per pitched part with the
notes (no instrument loaded), and a locator per song section. Live's object ids are renumbered per
copied track so every automation target stays unique.
"""
from __future__ import annotations

import copy
import gzip
import json
import os
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

DEFAULT_TEMPLATE = 'C:/ProgramData/Ableton/Live 12 Suite/Resources/Builtin/Templates/DefaultLiveSet.als'
ROOT_NOTE_F = 5
DRUM_PARTS = {'kick', 'hats', 'clap', 'metal', 'fill', 'crash'}
WARP_BEATS = 0
WARP_COMPLEX = 4
# Live clip/track colour indices, grouped so drums, low end, harmony and FX read apart.
COLORS = {
    'master': 59, 'kick': 14, 'rumble': 13, 'hats': 16, 'clap': 17, 'metal': 18, 'fill': 15,
    'crash': 19, 'bass': 2, 'stab': 25, 'lead': 41, 'pad': 37, 'riser': 9,
}
MIDI_NAMES = {'bass': 'Bass', 'stab': 'Stab', 'lead': 'Lead', 'pad': 'Pad'}

AUDIO_CLIP = """<AudioClip Id="0" Time="0">
<LomId Value="0" /><LomIdView Value="0" /><CurrentStart Value="0" /><CurrentEnd Value="{beats}" />
<Loop><LoopStart Value="0" /><LoopEnd Value="{beats}" /><StartRelative Value="0" /><LoopOn Value="false" />
<OutMarker Value="{beats}" /><HiddenLoopStart Value="0" /><HiddenLoopEnd Value="{beats}" /></Loop>
<Name Value="{name}" /><Annotation Value="" /><Color Value="{color}" /><LaunchMode Value="0" /><LaunchQuantisation Value="0" />
<TimeSignature><TimeSignatures><RemoteableTimeSignature Id="0"><Numerator Value="4" /><Denominator Value="4" /><Time Value="0" /></RemoteableTimeSignature></TimeSignatures></TimeSignature>
<Envelopes><Envelopes /></Envelopes>
<ScrollerTimePreserver><LeftTime Value="0" /><RightTime Value="{beats}" /></ScrollerTimePreserver>
<TimeSelection><AnchorTime Value="0" /><OtherTime Value="0" /></TimeSelection>
<Legato Value="false" /><Ram Value="false" /><GrooveSettings><GrooveId Value="-1" /></GrooveSettings><Disabled Value="false" /><VelocityAmount Value="0" />
<FollowAction><FollowTime Value="4" /><IsLinked Value="true" /><LoopIterations Value="1" /><FollowActionA Value="4" /><FollowActionB Value="0" /><FollowChanceA Value="100" /><FollowChanceB Value="0" /><JumpIndexA Value="1" /><JumpIndexB Value="1" /><FollowActionEnabled Value="false" /></FollowAction>
<Grid><FixedNumerator Value="1" /><FixedDenominator Value="16" /><GridIntervalPixel Value="20" /><Ntoles Value="2" /><SnapToGrid Value="true" /><Fixed Value="false" /></Grid>
<FreezeStart Value="0" /><FreezeEnd Value="0" /><IsWarped Value="true" /><TakeId Value="0" />
<SampleRef><FileRef><RelativePathType Value="3" /><RelativePath Value="{rel}" /><Path Value="{path}" /><Type Value="1" />
<LivePackName Value="" /><LivePackId Value="" /><OriginalFileSize Value="{size}" /><OriginalCrc Value="0" /></FileRef>
<LastModDate Value="{mtime}" /><SourceContext /><SampleUsageHint Value="0" /><DefaultDuration Value="{frames}" /><DefaultSampleRate Value="{rate}" /></SampleRef>
<Onsets><UserOnsets /><HasUserOnsets Value="false" /></Onsets>
<WarpMode Value="{warp}" /><GranularityTones Value="30" /><GranularityTexture Value="65" /><FluctuationTexture Value="25" />
<TransientResolution Value="6" /><TransientLoopMode Value="2" /><TransientEnvelope Value="100" /><ComplexProFormants Value="100" /><ComplexProEnvelope Value="128" />
<Sync Value="true" /><HiQ Value="true" /><Fade Value="false" />
<Fades><FadeInLength Value="0" /><FadeOutLength Value="0" /><ClipFadesAreInitialized Value="true" /><CrossfadeInState Value="0" /><FadeInCurveSkew Value="0" /><FadeInCurveSlope Value="0" /><FadeOutCurveSkew Value="0" /><FadeOutCurveSlope Value="0" /><IsDefaultFadeIn Value="false" /><IsDefaultFadeOut Value="false" /></Fades>
<PitchCoarse Value="0" /><PitchFine Value="0" /><SampleVolume Value="1" />
<WarpMarkers><WarpMarker Id="0" SecTime="0" BeatTime="0" /><WarpMarker Id="1" SecTime="{seconds}" BeatTime="{beats}" /></WarpMarkers>
<SavedWarpMarkersForStretched /><MarkersGenerated Value="false" /><IsSongTempoLeader Value="false" />
</AudioClip>"""

MIDI_CLIP = """<MidiClip Id="0" Time="0">
<LomId Value="0" /><LomIdView Value="0" /><CurrentStart Value="0" /><CurrentEnd Value="{beats}" />
<Loop><LoopStart Value="0" /><LoopEnd Value="{beats}" /><StartRelative Value="0" /><LoopOn Value="false" />
<OutMarker Value="{beats}" /><HiddenLoopStart Value="0" /><HiddenLoopEnd Value="{beats}" /></Loop>
<Name Value="{name}" /><Annotation Value="" /><Color Value="{color}" /><LaunchMode Value="0" /><LaunchQuantisation Value="0" />
<TimeSignature><TimeSignatures><RemoteableTimeSignature Id="0"><Numerator Value="4" /><Denominator Value="4" /><Time Value="0" /></RemoteableTimeSignature></TimeSignatures></TimeSignature>
<Envelopes><Envelopes /></Envelopes>
<ScrollerTimePreserver><LeftTime Value="0" /><RightTime Value="{beats}" /></ScrollerTimePreserver>
<TimeSelection><AnchorTime Value="0" /><OtherTime Value="0" /></TimeSelection>
<Legato Value="false" /><Ram Value="false" /><GrooveSettings><GrooveId Value="-1" /></GrooveSettings><Disabled Value="false" /><VelocityAmount Value="0" />
<FollowAction><FollowTime Value="4" /><IsLinked Value="true" /><LoopIterations Value="1" /><FollowActionA Value="4" /><FollowActionB Value="0" /><FollowChanceA Value="100" /><FollowChanceB Value="0" /><JumpIndexA Value="1" /><JumpIndexB Value="1" /><FollowActionEnabled Value="false" /></FollowAction>
<Grid><FixedNumerator Value="1" /><FixedDenominator Value="16" /><GridIntervalPixel Value="20" /><Ntoles Value="2" /><SnapToGrid Value="true" /><Fixed Value="false" /></Grid>
<FreezeStart Value="0" /><FreezeEnd Value="0" /><IsWarped Value="true" /><TakeId Value="0" />
<Notes><KeyTracks>{keytracks}</KeyTracks><PerNoteEventStore><EventLists /></PerNoteEventStore><NoteProbabilityGroups />
<ProbabilityGroupIdGenerator><NextId Value="1" /></ProbabilityGroupIdGenerator><NoteIdGenerator><NextId Value="{next_note}" /></NoteIdGenerator></Notes>
<BankSelectCoarse Value="-1" /><BankSelectFine Value="-1" /><ProgramChange Value="-1" />
<NoteEditorFoldInZoom Value="-1" /><NoteEditorFoldInScroll Value="0" /><NoteEditorFoldOutZoom Value="-1" /><NoteEditorFoldOutScroll Value="0" />
<NoteEditorFoldScaleZoom Value="-1" /><NoteEditorFoldScaleScroll Value="0" />
<ScaleInformation><RootNote Value="{root}" /><Name Value="Minor" /></ScaleInformation><IsInKey Value="true" />
<NoteSpellingPreference Value="0" /><AccidentalSpellingPreference Value="3" /><PreferFlatRootNote Value="true" />
<ExpressionGrid><FixedNumerator Value="1" /><FixedDenominator Value="16" /><GridIntervalPixel Value="20" /><Ntoles Value="2" /><SnapToGrid Value="false" /><Fixed Value="false" /></ExpressionGrid>
</MidiClip>"""

LOCATOR = """<Locator Id="{id}"><LomId Value="0" /><Time Value="{time}" /><Name Value="{name}" /><Annotation Value="" /><IsSongStart Value="false" /></Locator>"""


def esc(text: str) -> str:
    return text.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;').replace('>', '&gt;')


def is_global_id(tag: str) -> bool:
    """Tags whose Id lives in the set-wide pointee space (automation, modulation, controllers)."""
    return tag.endswith('Target') or tag == 'Pointee' or tag.startswith('ControllerTargets.')


class IdPool:
    def __init__(self, root: ET.Element) -> None:
        used = [int(e.get('Id')) for e in root.iter() if is_global_id(e.tag) and e.get('Id', '').isdigit()]
        self.next = max(used + [int(root.find('LiveSet/NextPointeeId').get('Value'))]) + 1

    def renumber(self, track: ET.Element) -> None:
        for e in track.iter():
            if is_global_id(e.tag) and e.get('Id') is not None:
                e.set('Id', str(self.next))
                self.next += 1


def set_value(node: ET.Element, path: str, value: object) -> None:
    found = node.find(path)
    if found is None:
        raise ValueError(f'missing {path} in <{node.tag}>')
    found.set('Value', str(value))


def name_track(track: ET.Element, name: str, color: int) -> None:
    set_value(track, 'Name/EffectiveName', name)
    set_value(track, 'Name/UserName', name)
    set_value(track, 'Color', color)


def audio_track(template: ET.Element, pool: IdPool, track_id: int, stem: dict, meta: dict, project: Path) -> ET.Element:
    track = copy.deepcopy(template)
    track.set('Id', str(track_id))
    pool.renumber(track)
    color = COLORS.get(stem['part'], 0)
    name_track(track, stem['name'], color)
    wav = project / 'Samples' / 'Stems' / stem['file']
    clip = AUDIO_CLIP.format(
        beats=meta['beats'], name=esc(stem['name']), color=color, rel=esc(f"Samples/Stems/{stem['file']}"),
        path=esc(wav.resolve().as_posix()), size=wav.stat().st_size, mtime=int(wav.stat().st_mtime),
        frames=meta['samples'], rate=meta['sampleRate'], seconds=repr(meta['samples'] / meta['sampleRate']),
        warp=WARP_BEATS if stem['part'] in DRUM_PARTS or stem['part'] == 'master' else WARP_COMPLEX,
    )
    track.find('DeviceChain/MainSequencer/Sample/ArrangerAutomation/Events').append(ET.fromstring(clip))
    if stem['part'] == 'master':
        set_value(track, 'DeviceChain/Mixer/Speaker/Manual', 'false')
    return track


def midi_track(template: ET.Element, pool: IdPool, track_id: int, part: str, notes: list, meta: dict) -> ET.Element:
    track = copy.deepcopy(template)
    track.set('Id', str(track_id))
    pool.renumber(track)
    name = f'MIDI {MIDI_NAMES[part]}'
    color = COLORS[part]
    name_track(track, name, color)
    by_pitch: dict[int, list] = {}
    for n in notes:
        by_pitch.setdefault(n['pitch'], []).append(n)
    keytracks, note_id = [], 1
    for k, pitch in enumerate(sorted(by_pitch)):
        events = []
        for n in sorted(by_pitch[pitch], key=lambda x: x['beat']):
            events.append(
                f'<MidiNoteEvent Time="{n["beat"]!r}" Duration="{n["beats"]!r}" Velocity="{n["vel"]}" VelocityDeviation="0" '
                f'OffVelocity="64" Probability="1" IsEnabled="true" NoteId="{note_id}" />'
            )
            note_id += 1
        keytracks.append(f'<KeyTrack Id="{k}"><Notes>{"".join(events)}</Notes><MidiKey Value="{pitch}" /></KeyTrack>')
    clip = MIDI_CLIP.format(beats=meta['beats'], name=name, color=color, keytracks=''.join(keytracks), next_note=note_id, root=ROOT_NOTE_F)
    track.find('DeviceChain/MainSequencer/ClipTimeable/ArrangerAutomation/Events').append(ET.fromstring(clip))
    return track


def set_tempo(live: ET.Element, bpm: float) -> None:
    main = live.find('MainTrack')
    tempo = main.find('DeviceChain/Mixer/Tempo')
    set_value(tempo, 'Manual', bpm)
    target = tempo.find('AutomationTarget').get('Id')
    for env in main.iter('AutomationEnvelope'):
        if env.find('EnvelopeTarget/PointeeId').get('Value') == target:
            for ev in env.iter('FloatEvent'):
                ev.set('Value', str(bpm))


def build(project: Path, template_path: str) -> Path:
    meta = json.loads((project / 'stems.json').read_text(encoding='utf-8'))
    root = ET.fromstring(gzip.open(template_path).read())
    live = root.find('LiveSet')
    tracks = live.find('Tracks')
    audio_tpl = next(t for t in tracks if t.tag == 'AudioTrack')
    midi_tpl = next(t for t in tracks if t.tag == 'MidiTrack')
    returns = [t for t in tracks if t.tag == 'ReturnTrack']
    pool = IdPool(root)

    new_tracks = []
    track_id = 100
    for stem in meta['stems']:
        new_tracks.append(audio_track(audio_tpl, pool, track_id, stem, meta, project))
        track_id += 1
    for part, notes in meta['midi'].items():
        new_tracks.append(midi_track(midi_tpl, pool, track_id, part, notes, meta))
        track_id += 1
    for t in list(tracks):
        tracks.remove(t)
    for t in new_tracks + returns:
        tracks.append(t)

    set_tempo(live, meta['bpm'])
    locators = live.find('Locators/Locators')
    for k, sec in enumerate(meta['sections']):
        locators.append(ET.fromstring(LOCATOR.format(id=k, time=sec['start'], name=esc(sec['name']))))
    scale = live.find('ScaleInformation')
    if scale is not None:
        set_value(scale, 'RootNote', ROOT_NOTE_F)
        set_value(scale, 'Name', 'Minor')
    live.find('NextPointeeId').set('Value', str(pool.next))

    ids = [e.get('Id') for e in root.iter() if is_global_id(e.tag) and e.get('Id') is not None]
    assert len(ids) == len(set(ids)), 'duplicate automation ids'

    out = project / f"{meta['title']}.als"
    data = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding='utf-8')
    with gzip.open(out, 'wb') as f:
        f.write(data)
    return out


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    path = build(Path(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else DEFAULT_TEMPLATE)
    print(path, os.path.getsize(path), 'bytes')
