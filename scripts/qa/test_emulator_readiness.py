import unittest
from unittest.mock import Mock
from emulator_readiness import prepare_emulator, wait_package_service


class PackageReadinessTest(unittest.TestCase):
    def test_setup_retries_only_transient_service_failures(self):
        for message in ('adb: unable to connect for root: closed', 'cmd: Failure calling service package: Broken pipe (32)',
                        'java.lang.RuntimeException: android.os.DeadSystemException'):
            with self.subTest(message=message):
                setup = Mock(side_effect=[RuntimeError(message), {'consecutiveHealthyReads': 2}])
                wait_ready = Mock()
                report = prepare_emulator(setup, wait_ready)
                self.assertEqual(report['setupAttempts'], 2)
                self.assertEqual(report['setupFailures'], [message])
                wait_ready.assert_called_once()

    def test_install_rejection_and_persistent_outage_still_fail(self):
        for error, attempts in [('INSTALL_FAILED_INVALID_APK', 1), ('device offline', 3)]:
            with self.subTest(error=error):
                setup = Mock(side_effect=RuntimeError(error))
                wait_ready = Mock()
                with self.assertRaisesRegex(RuntimeError, error):
                    prepare_emulator(setup, wait_ready)
                self.assertEqual(setup.call_count, attempts)
                self.assertEqual(wait_ready.call_count, attempts - 1)

    def harness(self, states):
        ticks = [0]
        calls = []
        pending = iter(states)
        def shell(*args, **kwargs):
            calls.append(args)
            value = next(pending)
            if isinstance(value, Exception):
                raise value
            return value
        def sleep(seconds):
            ticks[0] += seconds
        return shell, calls, lambda: ticks[0], sleep

    def test_requires_consecutive_health_after_transient_binder_failure(self):
        shell, calls, clock, sleep = self.harness([b'1', RuntimeError('broken pipe'), b'1', b'package:/system/framework/framework-res.apk', b'1', b'package:/system/framework/framework-res.apk'])
        result = wait_package_service(shell, clock=clock, sleep=sleep)
        self.assertEqual(result, {'attempts': 3, 'consecutiveHealthyReads': 2})
        self.assertTrue(all(args[0] in ('getprop', 'cmd') for args in calls))
        self.assertFalse(any('install' in args for args in calls))

    def test_deadline_never_reports_failed_package_service_as_ready(self):
        shell, calls, clock, sleep = self.harness([b'0', b'error', b'0', b'error'])
        with self.assertRaisesRegex(RuntimeError, 'installation was not attempted'):
            wait_package_service(shell, timeout=2, clock=clock, sleep=sleep)
        self.assertEqual(len(calls), 4)


if __name__ == '__main__':
    unittest.main()
