import unittest
from unittest.mock import Mock, patch
from course_generation import cancel_generation_and_revisit


class GenerationLoadingTest(unittest.TestCase):
    def harness(self, trees):
        q = Mock()
        q.capture.side_effect = trees
        q.find.side_effect = lambda tree, key: tree.get(key)
        return q

    def test_tabs_are_used_only_after_dialog_closed_and_cancelled_state_confirmed(self):
        modal = {'generation-loading-modal': object()}
        cancelled = {'calculation-cancelled': object()}
        q = self.harness([modal, modal, cancelled, cancelled])
        with patch('course_generation.time.sleep'):
            cancel_generation_and_revisit(q)
        self.assertEqual([call.args[0] for call in q.tap.call_args_list], ['cancel-route', 'tab-home', 'tab-courses'])

    def test_missing_loading_dialog_fails_before_any_navigation(self):
        q = self.harness([{}])
        with self.assertRaisesRegex(AssertionError, 'not shown'):
            cancel_generation_and_revisit(q)
        q.tap.assert_not_called()

    def test_failed_cancel_does_not_tap_tabs_behind_dialog(self):
        modal = {'generation-loading-modal': object()}
        q = self.harness([modal, modal])
        with self.assertRaisesRegex(RuntimeError, 'did not close'):
            cancel_generation_and_revisit(q, timeout=0)
        self.assertEqual([call.args[0] for call in q.tap.call_args_list], ['cancel-route'])

    def test_missing_cancelled_state_is_not_treated_as_success(self):
        q = self.harness([{'generation-loading-modal': object()}, {}])
        with self.assertRaisesRegex(RuntimeError, 'did not close'):
            cancel_generation_and_revisit(q, timeout=0)
        self.assertEqual([call.args[0] for call in q.tap.call_args_list], ['cancel-route'])


if __name__ == '__main__':
    unittest.main()
