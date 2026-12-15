"""Inspect real Android-generated PNGs and read attachments from a dedicated local receiver."""
import contextlib
import json
import hashlib
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import time
from zipfile import ZipFile
import zlib

PACKAGE = 'com.runningart.gpxreceiver'
# Only pixel data, palette, the standard color/physical parameters and transparency.
PIXEL_CHUNKS = {b'IHDR', b'PLTE', b'IDAT', b'IEND', b'gAMA', b'sRGB', b'cHRM', b'tRNS', b'pHYs', b'sBIT'}


def inspect_png(data, size):
    assert data.startswith(b'\x89PNG\r\n\x1a\n')
    offset, chunks = 8, []
    while offset < len(data):
        length, kind = struct.unpack_from('>I4s', data, offset)
        start, end = offset + 8, offset + 8 + length
        assert kind in PIXEL_CHUNKS and end + 4 <= len(data), f'unexpected PNG chunk {kind!r}'
        assert zlib.crc32(data[offset + 4:end]) == struct.unpack_from('>I', data, end)[0]
        if not chunks:
            assert kind == b'IHDR' and struct.unpack_from('>II', data, start) == size
        chunks.append(kind.decode('ascii'))
        offset = end + 4
        if kind == b'IEND':
            break
    assert chunks[-1] == 'IEND' and 'IDAT' in chunks and offset == len(data)
    return {'size': size, 'chunks': sorted(set(chunks)), 'sha256': hashlib.sha256(data).hexdigest()}


@contextlib.contextmanager
def png_receiver(q):
    assert q.SERIAL.startswith('emulator-')
    assert PACKAGE not in q.shell('pm', 'list', 'packages', PACKAGE).decode(), 'Dedicated test receiver must be absent'
    sdk = Path(os.environ['ANDROID_HOME'])
    jar = sdk / 'platforms/android-36/android.jar'
    build = sdk / 'build-tools/36.0.0'
    source = Path(__file__).parent / 'gpx-receiver'
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        def tool(name):
            if os.name == 'nt':
                name += '.bat' if name in ('d8', 'apksigner') else '.exe'
            return str(build / name)
        def run(*args):
            subprocess.run([str(arg) for arg in args], check=True, cwd=out)
        run(Path(os.environ['JAVA_HOME']) / 'bin/javac', '-source', '8', '-target', '8', '-bootclasspath', jar,
            '-encoding', 'UTF-8', '-d', out, source / 'ReceiverActivity.java')
        run(tool('d8'), '--lib', jar, '--output', out, out / 'com/runningart/gpxreceiver/ReceiverActivity.class')
        run(tool('aapt2'), 'link', '-I', jar, '--manifest', source / 'AndroidManifest.xml', '-o', 'receiver.apk')
        with ZipFile(out / 'receiver.apk', 'a') as apk:
            apk.write(out / 'classes.dex', 'classes.dex')
        run(tool('zipalign'), '-f', '4', 'receiver.apk', 'aligned.apk')
        run(tool('apksigner'), 'sign', '--ks', q.ROOT / 'android/app/debug.keystore', '--ks-pass', 'pass:android',
            '--key-pass', 'pass:android', '--out', 'signed.apk', 'aligned.apk')
        q.adb('install', str(out / 'signed.apk'))
        try:
            yield
        finally:
            q.adb('uninstall', PACKAGE)


def android_29_receiver(tree):
    """Ignore the changing suggestions above Android 10's alphabetical app list."""
    header_bottom = None
    for node in tree.iter('node'):
        if node.get('package') != 'android':
            continue
        bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if not bounds:
            continue
        left, top, right, bottom = map(int, bounds.groups())
        if left >= right or top >= bottom:
            continue
        # The same app bounds can appear twice while direct-share slots still
        # show placeholders. A tap during that transition can be dropped.
        if header_bottom is None and node.get('resource-id') == 'android:id/text1' and not node.get('text', '').strip():
            return None
        # This section label can be disabled while the apps below it are active.
        if node.get('text') == 'Apps list':
            header_bottom = bottom
        elif (header_bottom is not None and top >= header_bottom and node.get('enabled') == 'true' and
              node.get('resource-id') == 'android:id/text1' and node.get('text') == 'GPX QA Receiver'):
            return ((left + right) // 2, (top + bottom) // 2)
    return None


def select_receiver(q, tag):
    if q.shell('getprop', 'ro.build.version.sdk').strip() == b'29':
        previous = None
        expanded = False
        for attempt in range(7):
            tree = q.capture(f'{tag}-chooser-{attempt}')
            target = android_29_receiver(tree)
            if target and target == previous:
                # q.tap(label) would select the first match in the suggestions again.
                q.shell('input', 'tap', str(target[0]), str(target[1]))
                return
            previous = target
            if not expanded and not target and q.find(tree, 'android:id/resolver_list') is not None:
                q.shell('input', 'swipe', '530', '1840', '530', '440', '350')
                expanded = True
        raise AssertionError('QA receiver not stable in Android 29 app list')

    for attempt in range(4):
        tree = q.capture(f'{tag}-chooser-{attempt}')
        if q.find(tree, 'GPX QA Receiver') is not None:
            q.tap('GPX QA Receiver')
            return
        q.shell('input', 'swipe', '530', '1840', '530', '440', '350')
    raise AssertionError('QA receiver absent from Android share chooser')


def receive_png(q, tag):
    select_receiver(q, tag)
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        tree = q.capture(f'{tag}-received')
        if any(node.get('package') == PACKAGE and 'PNG received' in node.get('text', '') for node in tree.iter('node')):
            break
        once = q.find(tree, 'JUST ONCE')
        if once is None:
            once = q.find(tree, 'Just once')
        if once is not None:
            q.tap(once.get('text'))
    else:
        raise AssertionError('Receiver did not read the granted PNG')
    base = ('exec-out', 'run-as', PACKAGE, 'cat')
    attachment = q.adb(*base, 'files/received.png')
    report = json.loads(q.adb(*base, 'files/received.json'))
    assert report['mimeType'] == 'image/png' and report['sha256'] == hashlib.sha256(attachment).hexdigest()
    q.shell('input', 'keyevent', '4')
    return attachment
