"""S2a real generation flow on the dedicated QA emulator, without product test hooks."""
import json
import re
import time
from home_states import seek_above


def drawing(q):
    q.seek('shape-custom'); q.tap('shape-custom')
    assert q.find(q.capture('s2a-drawing-empty'), 'drawing-apply').get('enabled') == 'false'
    canvas = q.find(q.capture('s2a-drawing-canvas'), 'drawing-canvas')
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', canvas.get('bounds')))
    points = ';'.join(f'{round(x1+x*(x2-x1))},{round(y1+y*(y2-y1))}'
                      for x, y in [(.2,.2),(.8,.2),(.8,.8),(.2,.8),(.2,.2)])
    result = q.shell('uiautomator', 'runtest', '/data/local/tmp/running-ui-dump.jar',
                     '/system/framework/android.test.base.jar', '-c', 'DrawingGesture', '-e', 'points', points)
    assert b'OK (1 test)' in result
    q.seek('drawing-apply'); q.tap('drawing-apply')
    q.seek('selected-custom-shape'); q.capture('s2a-drawing-applied')
    seek_above(q, 'shape-custom'); q.tap('shape-custom')
    q.seek('drawing-clear'); q.tap('drawing-clear'); q.tap('drawing-cancel')
    q.seek('shape-custom'); q.tap('shape-custom')
    q.seek('drawing-apply')
    assert q.find(q.capture('s2a-drawing-cancel-restored'), 'drawing-apply').get('enabled') == 'true'
    q.tap('drawing-apply'); seek_above(q, 'shape-star'); q.tap('shape-star')


def cancel_generation_and_revisit(q, timeout=20):
    # The loading dialog intentionally blocks tabs. Cancel through its visible
    # action, then require dismissal and the cancelled state before navigating.
    tree = q.capture('s2a-loading-before-cancel')
    assert q.find(tree, 'generation-loading-modal') is not None, 'Generation loading dialog was not shown'
    q.tap('cancel-route')
    deadline = time.monotonic() + timeout
    while True:
        tree = q.capture('s2a-loading-after-cancel')
        if q.find(tree, 'generation-loading-modal') is None and q.find(tree, 'calculation-cancelled') is not None:
            break
        if time.monotonic() >= deadline:
            raise RuntimeError('Generation dialog did not close after cancellation')
        time.sleep(.3)
    q.tap('tab-home'); q.tap('tab-courses')
    assert q.find(q.capture('s2a-calculation-after-blur'), 'calculation-cancelled') is not None


def generation_flow(q):
    q.tap('tab-courses')
    # Exercise native gesture arbitration inside the real vertical ScrollView.
    # A standalone diagnostic starts at the top; seeing the value does not
    # imply the tick buttons below it are visible. Do not inherit S0's scroll.
    q.seek('distance-3')
    q.tap('distance-3')
    q.seek('distance-slider')
    slider = q.find(q.capture('s2a-slider-before'), 'distance-slider')
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', slider.get('bounds')))
    assert y2-y1 >= 100, 'The full 48dp slider must be visible for gesture checks'
    y = (y1+y2)//2
    q.shell('input', 'swipe', str(x1+3), str(y), str(x2-3), str(y), '800')
    assert q.find(q.capture('s2a-slider-horizontal'), 'distance-10').get('selected') == 'true'
    q.tap('distance-3')
    q.shell('input', 'swipe', str((x1+x2)//2), str(y), str((x1+x2)//2), str(y-250), '600')
    moved = q.find(q.capture('s2a-slider-vertical'), 'distance-slider')
    assert moved is None or int(re.findall(r'\d+', moved.get('bounds'))[1]) < y1-40, 'Vertical gesture must scroll the page'
    q.seek('distance-3')
    assert q.find(q.capture('s2a-slider-distance-preserved'), 'distance-3').get('selected') == 'true'
    drawing(q)
    # Public fixture roads come from the isolated compute backend, never from
    # a hidden development switch in the production service UI.
    q.seek('distance-7'); q.tap('distance-7'); q.seek('calculate-route'); q.tap('calculate-route')
    q.capture('s2a-confirm-cancel-before')
    q.tap('generation-confirm-cancel')
    assert q.find(q.capture('s2a-confirm-cancelled'), 'calculation-running') is None
    q.seek('calculate-route'); q.tap('calculate-route'); q.tap('generation-confirm')
    cancel_generation_and_revisit(q)
    q.seek('generation-edit'); q.tap('generation-edit'); q.seek('distance-3'); q.tap('distance-3')
    q.seek('calculate-route'); q.tap('calculate-route'); q.capture('s2a-confirm'); q.tap('generation-confirm')
    for _ in range(30):
        tree = q.capture('s2a-progress')
        if q.find(tree, 'calculation-done') is not None: break
        time.sleep(1)
    else: raise RuntimeError('Generation did not finish')
    tree = q.capture('s2a-result-map')
    q.seek('nearby-explanation'); q.capture('s2a-nearby-policy')
    assert q.find(q.capture('s2a-nearby-explanation'), 'nearby-explanation') is not None
    tree = q.capture('s2a-result-map')
    # The eye belongs to the fixed map, outside the list's scroll viewport.
    fixed = q.find(tree, 'recommendation-fixed-map')
    eye = q.find(tree, 'generation-target-toggle')
    assert fixed is not None and eye is not None
    fx1, fy1, fx2, fy2 = map(int, re.findall(r'\d+', fixed.get('bounds')))
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', eye.get('bounds')))
    assert fx1 <= x1 < x2 <= fx2 and fy1 <= y1 < y2 <= fy2, 'Eye must be visible inside the fixed map'
    q.tap('generation-target-toggle')
    assert q.find(q.capture('s2a-target-off'), 'generation-target-toggle').get('checked') == 'false'
    q.tap('generation-target-toggle')
    q.seek('candidate-1'); q.tap('candidate-1')
    selected = q.find(q.capture('s2a-selected'), 'candidate-1').get('content-desc')
    assert selected.startswith('유사도 ') and '예상 러닝 시간 약' in selected
    q.seek('candidate-detail-1'); q.tap('candidate-detail-1')
    detail = q.capture('s2a-detail-top')
    assert q.find(detail, 'course-detail') is not None
    q.seek('course-edit-name'); q.tap('course-edit-name')
    q.seek('course-rename-input'); q.tap('course-rename-input')
    q.shell('input', 'keycombination', '113', '29'); q.shell('input', 'text', 'S0_DRAFT')
    tree = q.capture('s2a-name-keyboard')
    assert q.find(tree, 'course-rename-input').get('text') == 'S0_DRAFT'
    input_bottom = int(re.findall(r'\d+', q.find(tree, 'course-rename-input').get('bounds'))[3])
    display = q.shell('dumpsys', 'window', 'displays').decode()
    keyboard_tops = [int(y) for y in re.findall(r'type=ime frame=\[\d+,(\d+)\]\[\d+,\d+\][^\r\n]*visible=true', display)]
    assert keyboard_tops and input_bottom < min(keyboard_tops), 'Candidate name is obscured by keyboard'
    q.shell('input', 'keyevent', '4'); q.tap('이름 적용')
    q.tap('tab-account'); q.tap('tab-courses'); q.seek('candidate-detail-1'); q.tap('candidate-detail-1')
    q.seek('course-edit-name'); q.tap('course-edit-name'); q.seek('course-rename-input')
    assert q.find(q.capture('s2a-name-restored'), 'course-rename-input').get('text') == 'S0_DRAFT'
    q.tap('이름 적용')
    q.seek('course-save'); q.tap('course-save')
    # The confirmation button is in the fixed footer below the scrollable body.
    deadline = time.monotonic() + 20
    while True:
        sheet = q.capture('s2a-save-consent')
        confirm = q.find(sheet, 'save-allowance-confirm')
        if confirm is not None and confirm.get('enabled') == 'true': break
        assert time.monotonic() < deadline, 'Save confirmation did not become available'
        time.sleep(.3)
    remaining = q.find(sheet, 'save-allowance-remaining').get('text')
    after = q.find(sheet, 'save-allowance-after').get('text')
    assert int(remaining.removesuffix('회')) - 1 == int(after.removesuffix('회'))
    assert not q.query("SELECT id FROM saved_courses WHERE name='S0_DRAFT'"), 'Saving must wait for consent'
    q.tap('save-allowance-confirm')
    deadline = time.monotonic() + 20
    while True:
        rows = q.query("SELECT id,name,length_km,snapshot_json,snapshot_hash FROM saved_courses WHERE name='S0_DRAFT'")
        if rows: break
        assert time.monotonic() < deadline, 'Server-confirmed course save did not finish'
        time.sleep(.3)
    assert len(rows) == 1
    saved = rows[0]
    assert format(saved['length_km'], '.2f') + ' km' in selected
    q.seek('course-save')
    assert '저장된 코스' in q.find(q.capture('s2a-save-state-transition'), 'course-save').get('content-desc', '')
    q.tap('course-save')
    assert q.query("SELECT count(*) AS n FROM saved_courses WHERE name='S0_DRAFT'")[0]['n'] == 1
    q.capture('s2a-saved')
    q.seek('course-export-gpx'); q.tap('course-export-gpx')
    chooser = q.capture('s2a-gpx-chooser')
    deadline = time.monotonic() + 20
    while not any(n.get('package') in ('com.google.android.documentsui', 'com.android.documentsui') and n.get('resource-id', '').endswith(':id/directory_header') for n in chooser.iter('node')) and time.monotonic() < deadline:
        time.sleep(.5)
        chooser = q.capture('s2a-gpx-chooser-ready')
    assert any(n.get('package') in ('com.google.android.documentsui', 'com.android.documentsui') and n.get('resource-id', '').endswith(':id/directory_header') for n in chooser.iter('node'))
    q.shell('input', 'keyevent', '4')
    q.seek('course-export-gpx')
    assert q.query("SELECT count(*) AS n FROM saved_courses WHERE name='S0_DRAFT'")[0]['n'] == 1, 'Folder cancellation must not duplicate the saved course'
    q.tap('service-back'); q.tap('tab-archive')
    # Bottom-tab navigation preserves the last archive tab (the preceding
    # navigation test deliberately selected completed records). Choose saved
    # courses explicitly before verifying the newly saved item.
    q.tap('저장 코스')
    assert q.find(q.capture('s2a-archive-destination'), '저장 코스').get('selected') == 'true'
    q.seek('course-row-'+saved['id']);q.tap('course-row-'+saved['id'])
    # Reopening starts at the map; the save state is below the information card.
    q.seek('course-save')
    assert '저장된 코스' in q.find(q.capture('s2a-saved-reopened'),'course-save').get('content-desc', '')
    q.tap('service-back')
    assert q.query("SELECT snapshot_hash FROM saved_courses WHERE id='" + saved['id'] + "'")[0]['snapshot_hash'] == saved['snapshot_hash']
    (q.OUT / 's2a-result.json').write_text(json.dumps({
        'selected': selected, 'savedId': saved['id'], 'snapshotHash': saved['snapshot_hash'],
        'confirmationCancel': True, 'blurCancellation': True, 'duplicateSave': False, 'restoredName': True,
        'targetToggle': True, 'gpxChooser': True}, indent=2), encoding='utf8')
    q.tap('tab-courses')
    print('PASS: S2a confirmation, cancellation, actual calculation, target toggle, selection/detail, name restoration, explicit save/GPX/archive', flush=True)


def scaled_generation(q, launch):
    try:
        q.shell('wm', 'density', '480'); q.shell('settings', 'put', 'system', 'font_scale', '1.6')
        launch(); q.tap('tab-courses')
        # A cold entry starts a one-shot GPS lookup. Capture the settled center,
        # not the initial fallback that the pending lookup may still replace.
        # Wait for that lookup to finish (including its error/timeout states),
        # without requiring external map tiles or an enabled generation button.
        for _ in range(20):
            tree = q.capture('s2a-large-location-ready')
            locate = q.find(tree, 'route-locate')
            if locate is not None and locate.get('enabled') == 'true' and q.find(tree, 'course-map-preview-open') is not None: break
            time.sleep(1)
        else:
            raise AssertionError('Initial location lookup did not settle before the scroll check')
        selected = q.find(tree, 'course-map-preview-open')
        assert selected is not None, 'Capture the chosen center before scrolling'
        origin = re.findall(r'-?\d+\.\d+', selected.get('content-desc', ''))
        assert len(origin) == 2, 'The isolated QA origin must use explicit coordinates'
        q.seek('shape-star'); q.capture('s2a-large-shapes')
        q.seek('calculate-route', allow_disabled=True)
        tree = q.capture('s2a-large-scrolled')
        button = q.find(tree, 'calculate-route')
        assert button is not None, 'The generation button remains in the scrollable form'
        seek_above(q, 'course-map-preview-open')
        tree = q.capture('s2a-large-center-restored')
        current = q.find(tree, 'course-map-preview-open')
        # ElementTree leaf nodes are false-y even when the control is present.
        confirmed_origin = re.findall(r'-?\d+\.\d+', current.get('content-desc', '') if current is not None else '')
        assert len(confirmed_origin) == 2 and all(abs(float(before)-float(after)) < 0.00001
            for before, after in zip(origin, confirmed_origin)), (
                f'Page scrolling must preserve the chosen map center: before={origin}, after={confirmed_origin}')
        # The redesigned sheet shows an address (or explicit lookup failure),
        # not numeric coordinates. Match the settled form label, then verify
        # cancelling the sheet preserves the numeric center on the map control.
        if button.get('enabled') == 'true':
            seek_above(q, 'generation-origin-address')
            for _ in range(15):
                address = q.find(q.capture('s2a-large-address-ready'), 'generation-origin-address')
                location_label = address.get('text', '').strip() if address is not None else ''
                if location_label and location_label != '주소 확인 중…': break
                time.sleep(.5)
            else:
                raise AssertionError('The form address lookup did not settle before confirmation')
            q.seek('calculate-route'); q.tap('calculate-route'); confirmation = q.capture('s2a-large-confirm')
            pin = q.find(confirmation, 'generation-summary-pin')
            assert pin is not None and pin.get('text', '').strip() == location_label, (
                'Confirmation must show the same address or lookup failure as the selected location')
            q.tap('generation-confirm-cancel')
            seek_above(q, 'course-map-preview-open')
            current = q.find(q.capture('s2a-large-confirm-cancelled'), 'course-map-preview-open')
            confirmed_origin = re.findall(r'-?\d+\.\d+', current.get('content-desc', '') if current is not None else '')
            assert len(confirmed_origin) == 2 and all(abs(float(before)-float(after)) < 0.00001
                for before, after in zip(origin, confirmed_origin)), (
                    f'Confirmation cancellation must preserve the chosen map center: before={origin}, after={confirmed_origin}')
        q.seek('shape-custom'); q.tap('shape-custom'); q.seek('drawing-cancel'); q.tap('drawing-cancel')
        # The form keeps its scroll position; its generate button is below the
        # drawing/image actions, not a fixed footer in the redesigned screen.
        q.seek('calculate-route', allow_disabled=True)
        assert q.find(q.capture('s2a-large-return'), 'calculate-route') is not None
        print('PASS: S2a 360dp/1.6 font shapes, confirmation and drawing cancel', flush=True)
    finally:
        q.shell('wm', 'density', '420'); q.shell('settings', 'put', 'system', 'font_scale', '1.0')
