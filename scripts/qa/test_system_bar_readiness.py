import json
import pathlib
import tempfile
import unittest
from system_bar_readiness import DemoMobileSubscription, initial_demo_signal, wait_system_bar


STUCK = b"""isInDemoMode=true
isDemoModeAllowed=true
SystemUI StateChangeTableSection START: DemoMobileConnectionLog[999]
11-29 03:27:00.059|isInService|**false
11-29 03:27:00.112|icon.level|**0
11-29 03:27:00.114|primaryLevel|**0
11-29 03:27:00.115|cdmaLevel|**0
SystemUI StateChangeTableSection END: DemoMobileConnectionLog[999]
"""


class SystemBarReadinessTest(unittest.TestCase):
    def test_unready_os_frame_is_preserved_and_exact_ready_bytes_returned(self):
        now = [0.]
        frames = iter([b'partial-signal', b'full-signal'])
        with tempfile.TemporaryDirectory() as folder:
            out = pathlib.Path(folder)
            actual = wait_system_bar(lambda left: None, lambda left: next(frames),
                                     lambda png, left: png == b'full-signal', out, 'home', 2,
                                     clock=lambda: now[0], sleep=lambda seconds: now.__setitem__(0, now[0] + seconds))
            self.assertEqual(actual, b'full-signal')
            log = json.loads((out/'systembar-readiness.jsonl').read_text())
            self.assertEqual([s['fullSignal'] for s in log['samples']], [False, True])
            self.assertEqual((out/log['samples'][0]['file']).read_bytes(), b'partial-signal')

    def test_never_ready_fails_and_records_failure(self):
        now = [0.]
        with tempfile.TemporaryDirectory() as folder:
            out = pathlib.Path(folder)
            with self.assertRaises(TimeoutError):
                wait_system_bar(lambda left: None, lambda left: b'partial', lambda png, left: False,
                                out, 'home', .5, clock=lambda: now[0],
                                sleep=lambda seconds: now.__setitem__(0, now[0] + seconds))
            self.assertEqual(json.loads((out/'systembar-readiness.jsonl').read_text())['status'], 'failed')

    def test_late_ready_response_cannot_extend_deadline(self):
        now = [0.]
        def slow_check(png, left):
            now[0] += 2
            return True
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(TimeoutError):
                wait_system_bar(lambda left: None, lambda left: b'full', slow_check,
                                pathlib.Path(folder), 'home', 1, clock=lambda: now[0])

    def test_command_error_propagates(self):
        def fail(left):
            raise RuntimeError('SystemUI unavailable')
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(RuntimeError, 'SystemUI unavailable'):
                wait_system_bar(fail, lambda left: b'', lambda png, left: True,
                                pathlib.Path(folder), 'home', 1)

    def test_initial_ready_frame_needs_no_dump_or_rebind(self):
        mobile = DemoMobileSubscription(lambda left: self.fail('unexpected dump'),
                                        lambda slot, left: self.fail('unexpected hide'))
        with tempfile.TemporaryDirectory() as folder:
            actual = wait_system_bar(lambda left: None, lambda left: b'original', lambda png, left: True,
                                     pathlib.Path(folder), 'home', 12, mobile=mobile)
            self.assertEqual(actual, b'original')
            self.assertEqual(mobile.active, 999)

    def test_rebind_once_and_use_new_subscription_for_following_screens(self):
        now = [0.]
        actions = []
        def command(name, left):
            actions.append((name, left))
            now[0] += .05
        def dump(left):
            command('dump', left)
            return STUCK
        mobile = DemoMobileSubscription(dump, lambda slot, left: command(f'hide {slot}', left))
        with tempfile.TemporaryDirectory() as folder:
            out = pathlib.Path(folder)
            def capture(name, frames):
                frames = iter(frames)
                return wait_system_bar(lambda left: command(f'show {mobile.active}', left),
                    lambda left: next(frames), lambda png, left: png == b'ready',
                    out, name, 12, mobile=mobile, clock=lambda: now[0],
                    sleep=lambda seconds: now.__setitem__(0, now[0] + seconds))
            self.assertEqual(capture('home', [b'one', b'two', b'three', b'ready']), b'ready')
            self.assertEqual([label for label, left in actions],
                             ['show 999'] * 3 + ['dump', 'hide 999', 'show 1000'])
            budgets = [left for label, left in actions]
            self.assertTrue(all(0 < late < early <= 12 for early, late in zip(budgets, budgets[1:])))
            actions.clear()
            self.assertEqual(capture('archive', [b'still-partial'] * 4 + [b'ready']), b'ready')
            self.assertEqual([label for label, left in actions], ['show 1000'] * 5)
            home, archive = map(json.loads, (out/'systembar-readiness.jsonl').read_text().splitlines())
            self.assertEqual([p['subscriptionId'] for p in home['samples']], [999, 999, 999, 1000])
            self.assertEqual([(out/p['file']).read_bytes() for p in home['samples'][:-1]],
                             [b'one', b'two', b'three'])
            self.assertEqual(home['demoMobile'], archive['demoMobile'])
            self.assertEqual((out/home['demoMobile']['change']['dump']).read_bytes(), STUCK)

    def test_only_complete_stuck_active_demo_table_enables_rebind(self):
        raw = STUCK.decode()
        self.assertTrue(initial_demo_signal(raw, 999))
        for different in [raw.replace('isInDemoMode=true', 'isInDemoMode=false'),
                          raw.replace('[999]', '[1000]'),
                          raw.replace('primaryLevel', 'otherLevel'),
                          raw.replace('|**false', '|true'),
                          raw.replace('SystemUI StateChangeTableSection END', 'x|primaryLevel|4\nSystemUI StateChangeTableSection END'),
                          raw.replace('SystemUI StateChangeTableSection END', 'unfinished')]:
            with self.subTest(different=different):
                self.assertFalse(initial_demo_signal(different, 999))

    def test_diagnostic_cannot_consume_another_deadline(self):
        now = [0.]
        pin_count = []
        def slow_dump(left):
            self.assertAlmostEqual(left, .5)
            now[0] += left + .01
            return STUCK
        mobile = DemoMobileSubscription(slow_dump, lambda slot, left: self.fail('late hide'))
        with tempfile.TemporaryDirectory() as folder:
            out = pathlib.Path(folder)
            with self.assertRaises(TimeoutError):
                wait_system_bar(lambda left: pin_count.append(mobile.active), lambda left: b'partial',
                                lambda png, left: False, out, 'home', 1, mobile=mobile,
                                clock=lambda: now[0], sleep=lambda sec: now.__setitem__(0, now[0]+sec))
            self.assertEqual(pin_count, [999] * 3)
            log = json.loads((out/'systembar-readiness.jsonl').read_text())
            self.assertEqual(log['status'], 'failed')
            self.assertEqual(len(log['samples']), 3)
