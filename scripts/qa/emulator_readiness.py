"""Readiness and recovery during isolated emulator setup, before any app scenario."""
import subprocess
import time


def prepare_emulator(setup, wait_ready):
    # Only repeat the idempotent pre-test setup for known ADB/Binder restarts.
    transient = ('unable to connect for root: closed', 'device offline',
                 'failure calling service package: broken pipe', 'android.os.deadsystemexception')
    failures = []
    for attempt in range(1, 4):
        try:
            return {**setup(), 'setupAttempts': attempt, 'setupFailures': failures}
        except RuntimeError as error:
            if not any(message in str(error).lower() for message in transient) or attempt == 3:
                raise
            print(f'Emulator setup attempt {attempt} interrupted: {error}', flush=True)
            failures.append(str(error))
            wait_ready()


def wait_package_service(shell, timeout=45, clock=time.monotonic, sleep=time.sleep):
    deadline = clock() + timeout
    stable = 0
    attempts = 0
    while clock() < deadline:
        attempts += 1
        try:
            boot = shell('getprop', 'sys.boot_completed', timeout=5).decode().strip()
            package = shell('cmd', 'package', 'path', 'android', timeout=5).decode().strip()
            ready = boot == '1' and package.startswith('package:') and package.endswith('.apk')
        except (RuntimeError, subprocess.TimeoutExpired):
            ready = False
        stable = stable + 1 if ready else 0
        if stable >= 2:
            return {'attempts': attempts, 'consecutiveHealthyReads': stable}
        sleep(1)
    raise RuntimeError('Emulator package service did not become ready; APK installation was not attempted')
