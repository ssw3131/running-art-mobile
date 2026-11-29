"""Observe the declared SystemUI state within the existing screenshot deadline."""
import json
import time
import uuid


class DemoMobileSubscription:
    """The disposable Android 36 runner has one fallback subscription for its entire run."""
    primary = 999
    alternate = 1000

    def __init__(self, read_dump, hide):
        self.active = self.primary
        self.change = None
        self.read_dump = read_dump
        self.hide = hide

    def as_report(self):
        return {'primary': self.primary, 'alternate': self.alternate,
                'active': self.active, 'change': self.change}

    def inspect_unready(self, output, name, token, failed_frames, budget, evidence):
        if self.active != self.primary or failed_frames % 3:
            return
        # Multiple original failed PNGs alone cannot distinguish a cold subscription
        # from an incorrect visual fixture. Check the displayed subscription's table.
        raw = self.read_dump(budget())
        filename = f'{name}-systembar-{token}-{failed_frames:02d}-mobile.txt'
        (output / filename).write_bytes(raw)
        evidence.setdefault('mobileDumps', []).append(filename)
        if not initial_demo_signal(raw.decode(errors='replace'), self.primary):
            return
        reason = {'capture': name, 'failedFrames': failed_frames, 'dump': filename,
                  'reason': 'demo subscription stayed out of service with signal level zero'}
        self.hide(self.active, budget())
        self.active = self.alternate
        self.change = reason
        # The next regular iteration shows the new ID and observes the same raw pixels.


def initial_demo_signal(dump, subscription):
    lines = [line.strip() for line in dump.splitlines()]
    if 'isInDemoMode=true' not in lines or 'isDemoModeAllowed=true' not in lines:
        return False
    table = f'DemoMobileConnectionLog[{subscription}]'
    start = f'SystemUI StateChangeTableSection START: {table}'
    end = f'SystemUI StateChangeTableSection END: {table}'
    if start not in lines or end not in lines:
        return False
    expected = {'primaryLevel': '0', 'cdmaLevel': '0', 'icon.level': '0', 'isInService': 'false'}
    observed = set()
    for line in lines[lines.index(start) + 1:lines.index(end)]:
        row = line.split('|', 2)
        if len(row) == 3 and row[1] in expected:
            if row[2].removeprefix('**') != expected[row[1]]:
                return False
            observed.add(row[1])
    return observed == expected.keys()


def wait_system_bar(pin, read_png, is_ready, output, name, remaining, *,
                    mobile=None, clock=time.monotonic, sleep=time.sleep):
    started = clock()
    deadline = started + remaining
    evidence = {'capture': name, 'status': 'waiting', 'samples': []}
    token = uuid.uuid4().hex

    def budget():
        left = deadline - clock()
        if left <= 0:
            raise TimeoutError('SystemUI full signal not ready within visual settling deadline')
        return left

    try:
        while True:
            pin(budget())
            png = read_png(budget())
            ready = is_ready(png, budget())
            budget()  # A late successful response cannot extend the deadline.
            evidence['samples'].append({'elapsedSeconds': round(clock() - started, 3), 'fullSignal': ready})
            if mobile is not None:
                evidence['samples'][-1]['subscriptionId'] = mobile.active
            if ready:
                evidence['status'] = 'passed'
                return png  # Return the exact device bytes; never alter the PNG.
            filename = f'{name}-systembar-{token}-{len(evidence["samples"]):02d}.png'
            (output / filename).write_bytes(png)
            evidence['samples'][-1]['file'] = filename
            if mobile is not None:
                mobile.inspect_unready(output, name, token, len(evidence['samples']), budget, evidence)
            sleep(min(.25, budget()))
    finally:
        if evidence['status'] != 'passed':
            evidence['status'] = 'failed'
        if mobile is not None:
            evidence['demoMobile'] = mobile.as_report()
        with (output / 'systembar-readiness.jsonl').open('a', encoding='utf8') as log:
            log.write(json.dumps(evidence) + '\n')
