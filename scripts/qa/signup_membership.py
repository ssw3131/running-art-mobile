"""Pending-user UI acceptance, separate from the pre-completed service fixture."""
import time
import re
import emulator_auth


def wait_home(q):
    deadline = time.monotonic() + 40
    while time.monotonic() < deadline:
        if q.find(q.capture('membership-wait-home'), 'tab-home') is not None:
            return
        time.sleep(1)
    raise AssertionError('Confirmed membership did not reach home')



def wait_signup(q, timeout=40):
    """Wait only for the real auth-loading transition, never retry navigation."""
    deadline = time.monotonic() + timeout
    attempt = 0
    while True:
        tree = q.capture(f'membership-wait-signup-{attempt:02}')
        if q.find(tree, 'signup-details') is not None or q.find(tree, 'signup-nickname') is not None:
            return
        if q.find(tree, '로그인 상태를 확인하고 있어요.') is None:
            raise RuntimeError('Pending signup did not reach the signup form')
        if time.monotonic() >= deadline:
            raise RuntimeError('Signup auth readiness deadline exceeded')
        attempt += 1
        time.sleep(.25)


def verify_public_policy(q, entry, kind, title):
    link = 'public-policy-link-' + kind
    q.seek(link)
    q.tap(link)
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        tree = q.capture(entry + '-public-' + kind)
        visible = [n.get('text', '') + ' ' + n.get('content-desc', '') for n in tree.iter('node')]
        # Chromium sometimes exposes only the document's own <title> when
        # UIAutomator reconnects. Keep the screen capture for body/date review.
        browser_title = title.removeprefix('RunPen ') + ' | RunPen'
        loaded_document = any(n.get('class') == 'android.webkit.WebView'
                              and browser_title in (n.get('text'), n.get('content-desc'))
                              for n in tree.iter('node'))
        if loaded_document or (any(title in line for line in visible) and any('시행일' in line for line in visible)):
            q.tap('service-back')
            return
        if any('불러오지 못했어요' in line for line in visible):
            raise AssertionError('Public policy failed to load: ' + kind)
        time.sleep(.5)
    raise AssertionError('Public policy body or effective date missing: ' + kind)


def signup_membership(q, launch):
    emulator_auth.backend(q.ROOT, 'new-signup')
    emulator_auth.seed(q, 'signup')
    launch('courses')  # a private deep link must be refused while pending
    wait_signup(q)
    q.seek('signup-nickname')
    tree = q.capture('membership-pending')
    assert q.find(tree, 'tab-home') is None
    q.seek('signup-switch-account')
    assert q.find(q.capture('membership-not-consented'), 'signup-complete').get('enabled') == 'false'
    q.seek('signup-read-terms'); q.tap('signup-read-terms'); q.capture('membership-terms')
    q.tap('닫기')
    verify_public_policy(q, 'signup', 'terms', 'RunPen 이용약관')
    verify_public_policy(q, 'signup', 'privacy', 'RunPen 개인정보처리방침')
    verify_public_policy(q, 'signup', 'location', 'RunPen 위치정보 이용약관')
    q.seek('signup-switch-account')
    assert q.find(q.capture('membership-read-is-not-consent'), 'signup-complete').get('enabled') == 'false'
    q.seek('signup-consent-terms'); q.tap('signup-consent-terms')
    q.seek('signup-switch-account')
    assert q.find(q.capture('membership-one-consent'), 'signup-complete').get('enabled') == 'false'
    q.seek('signup-consent-privacy'); q.tap('signup-consent-privacy')
    q.seek('signup-complete', allow_disabled=True)
    assert q.find(q.capture('membership-age-not-confirmed'), 'signup-complete').get('enabled') == 'false'
    q.seek('signup-age-confirmation'); q.tap('signup-age-confirmation')
    q.seek('signup-complete'); q.tap('signup-complete')
    wait_home(q)
    emulator_auth.backend(q.ROOT, 'assert-complete', 'signup')
    q.shell('am', 'force-stop', q.APP); launch()
    wait_home(q)
    q.capture('membership-confirmed-restart')
    launch('account-settings')
    verify_public_policy(q, 'settings', 'privacy', 'RunPen 개인정보처리방침')
    launch('service-info')
    q.seek('support-notices'); q.tap('support-notices')
    deadline = time.monotonic() + 30
    while q.find(q.capture('notices-online-empty'), 'notices-empty') is None:
        if time.monotonic() >= deadline:
            raise AssertionError('Fresh online notice list was not displayed')
        time.sleep(.5)


def verify_map_location_consent(q, launch):
    # A newly signed-up fixture has no current-location or running grant.
    def wait_control(key, expected_text=None):
        deadline = time.monotonic() + 35
        while time.monotonic() < deadline:
            node = q.find(q.capture('map-consent-wait'), key)
            if node is not None and (expected_text is None or node.get('text') == expected_text):
                return
        raise AssertionError('Map consent state did not appear: ' + key)

    def os_location_permissions():
        package = q.shell('dumpsys', 'package', q.APP).decode()
        grants = re.findall(r'android\.permission\.(ACCESS_(?:FINE|COARSE)_LOCATION): granted=(true|false)', package)
        assert grants, 'Missing OS permission evidence'
        return sorted(grants)

    initial_permissions = os_location_permissions()
    launch('account'); wait_control('account-main-scroll')
    q.seek('map-transfer-settings'); q.tap('map-transfer-settings')
    disclosure = q.capture('map-transfer-retention')
    assert any('최대 3개월' in n.get('text', '') for n in disclosure.iter('node'))
    q.tap('map-transfer-grant')
    q.seek('map-current-location-consent'); q.tap('map-current-location-consent')
    wait_control('location-use-cancel'); q.tap('location-use-cancel')
    q.seek('map-transfer-access-state'); wait_control('map-transfer-access-state', '온라인 지도 요청 차단 중')
    q.capture('map-location-declined')
    q.shell('am', 'force-stop', q.APP); launch('account')
    wait_control('account-main-scroll')
    q.seek('map-current-location-consent'); q.tap('map-current-location-consent')
    wait_control('location-use-accept'); q.tap('location-use-accept')
    q.seek('map-transfer-access-state'); wait_control('map-transfer-access-state', '온라인 지도 요청 허용')
    q.capture('map-both-consents')
    assert os_location_permissions() == initial_permissions, 'Map terms changed OS GPS permissions'

