# coding: utf-8
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import Mock, patch
from signup_membership import verify_map_location_consent, wait_signup

LOADING = '<hierarchy><node text="로그인 상태를 확인하고 있어요."/></hierarchy>'
READY = '<hierarchy><node resource-id="signup-details" scrollable="true"/></hierarchy>'

class SignupReadinessTest(unittest.TestCase):
    def harness(self, *states):
        q = Mock()
        q.capture.side_effect = [ET.fromstring(state) for state in states]
        q.find.side_effect = lambda tree, key: next((n for n in tree.iter('node') if key in (n.get('resource-id'), n.get('text'))), None)
        return q

    def test_waits_only_through_auth_loading(self):
        q = self.harness(LOADING, LOADING, READY)
        with patch('signup_membership.time.sleep'):
            wait_signup(q)
        self.assertEqual(q.capture.call_count, 3)
        self.assertEqual(len({c.args[0] for c in q.capture.call_args_list}), 3)
        self.assertTrue(all(c[0] in ('capture', 'find') for c in q.method_calls))

    def test_stuck_loading_fails_at_deadline(self):
        q = self.harness(LOADING)
        with self.assertRaisesRegex(RuntimeError, 'readiness deadline'):
            wait_signup(q, timeout=0)

    def test_wrong_destination_is_not_retried(self):
        q = self.harness('<hierarchy><node resource-id="tab-home"/></hierarchy>')
        with self.assertRaisesRegex(RuntimeError, 'did not reach the signup form'):
            wait_signup(q)
        self.assertEqual(q.capture.call_count, 1)

    def test_capture_failure_remains_failure(self):
        q = self.harness()
        q.capture.side_effect = RuntimeError('device offline')
        with self.assertRaisesRegex(RuntimeError, 'device offline'):
            wait_signup(q)

    def test_consent_scroll_waits_for_restored_account(self):
        account = '<hierarchy><node resource-id="account-main-scroll" scrollable="true"/></hierarchy>'
        q = self.harness(account, '<hierarchy><node text="최대 3개월"/></hierarchy>',
                         '<hierarchy><node resource-id="location-use-cancel"/></hierarchy>',
                         '<hierarchy><node resource-id="map-transfer-access-state" text="온라인 지도 요청 차단 중"/></hierarchy>',
                         account, LOADING, account,
                         '<hierarchy><node resource-id="location-use-accept"/></hierarchy>',
                         '<hierarchy><node resource-id="map-transfer-access-state" text="온라인 지도 요청 허용"/></hierarchy>',
                         account)
        q.shell.return_value = b'android.permission.ACCESS_FINE_LOCATION: granted=false'
        scroll_states = []
        q.seek.side_effect = lambda key: scroll_states.append((key, q.capture.call_count))
        verify_map_location_consent(q, Mock())
        self.assertEqual([count for key, count in scroll_states if key == 'map-current-location-consent'], [2, 7])

if __name__ == '__main__':
    unittest.main()
