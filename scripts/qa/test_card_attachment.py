import unittest
from unittest.mock import Mock, call
from xml.etree.ElementTree import fromstring

from card_attachment import android_29_receiver, select_receiver


def chooser(header='[0,0][0,0]', receiver=None, package='android', enabled='true', header_enabled='true'):
    tree = fromstring(f"""<hierarchy>
        <node package="android" resource-id="android:id/resolver_list" enabled="true">
          <node package="android" resource-id="android:id/text1" enabled="true"
                text="GPX QA Receiver" bounds="[842,2088][1048,2139]"/>
          <node package="android" enabled="{header_enabled}" text="Apps list" bounds="{header}"/>
          <node package="{package}" resource-id="android:id/text1" enabled="{enabled}"
                text="GPX QA Receiver" bounds="{receiver}"/>
        </node>
    </hierarchy>""")
    return tree


def harness(sdk=b'29\n'):
    q = Mock()
    q.shell.return_value = sdk
    q.find.side_effect = lambda tree, key: next((n for n in tree.iter('node')
                                                if key in (n.get('text'), n.get('resource-id'))), None)
    return q


class ShareChooserTest(unittest.TestCase):
    def test_same_app_bounds_do_not_mean_the_chooser_has_finished_loading(self):
        q = harness()
        ready = chooser('[0,1325][1080,1418]', '[842,1609][1048,1660]', header_enabled='false')
        loading = chooser('[0,1325][1080,1418]', '[842,1609][1048,1660]')
        loading[0].insert(0, fromstring('<node package="android" resource-id="android:id/text1" '
                                       'text="" enabled="true" bounds="[40,882][229,976]"/>'))
        q.capture.side_effect = [chooser(), loading, loading, ready, ready]
        select_receiver(q, 's5-square')
        self.assertEqual(q.capture.call_count, 5)
        self.assertEqual(q.shell.call_args, call('input', 'tap', '945', '1634'))
        self.assertEqual(sum(c.args[:2] == ('input', 'tap') for c in q.shell.call_args_list), 1)

    def test_only_receiver_needs_to_be_enabled(self):
        header, target = '[0,1325][1080,1418]', '[842,1609][1048,1660]'
        self.assertEqual(android_29_receiver(chooser(header, target, header_enabled='false')), (945, 1634))
        self.assertIsNone(android_29_receiver(chooser(header, target, enabled='false')))

    def test_ignore_suggestions_even_when_the_same_label_is_visible(self):
        self.assertIsNone(android_29_receiver(chooser()))
        header = '[0,1325][1080,1418]'
        self.assertIsNone(android_29_receiver(chooser(header, '[842,1199][1048,1250]')))
        self.assertIsNone(android_29_receiver(chooser(header, '[842,1609][1048,1660]', 'other')))

    def test_expand_and_wait_until_two_consecutive_app_positions_match(self):
        q = harness()
        moving = chooser('[0,1325][1080,1418]', '[842,1609][1048,1660]')
        ready = chooser('[0,1025][1080,1118]', '[842,1309][1048,1360]')
        q.capture.side_effect = [chooser(), moving, ready, ready]
        select_receiver(q, 's5-square')
        self.assertEqual(q.shell.call_args_list, [
            call('getprop', 'ro.build.version.sdk'),
            call('input', 'swipe', '530', '1840', '530', '440', '350'),
            call('input', 'tap', '945', '1334'),
        ])
        q.tap.assert_not_called()

    def test_never_tap_an_unconfirmed_receiver(self):
        q = harness()
        q.capture.return_value = chooser()
        with self.assertRaisesRegex(AssertionError, 'not stable'):
            select_receiver(q, 's5-story')
        self.assertFalse(any(c.args[:2] == ('input', 'tap') for c in q.shell.call_args_list))
        q.tap.assert_not_called()

    def test_newer_chooser_keeps_label_selection(self):
        q = harness(b'36')
        q.capture.return_value = chooser()
        select_receiver(q, 's5-story')
        q.tap.assert_called_once_with('GPX QA Receiver')
