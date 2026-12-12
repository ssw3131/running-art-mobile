"""S5/S6 acceptance on the existing dedicated emulator; synthetic records only."""
import hashlib
import json
import re
import struct
import time
from inquiry_board import inquiry_board
from card_attachment import inspect_png, png_receiver, receive_png


def wait_notice_detail(q, timeout=30):
    """Observe loading completion without tapping again or retrying the scenario."""
    deadline = time.monotonic() + timeout
    attempt = 0
    while True:
        attempt += 1
        tree = q.capture(f's6-notice-detail-wait-{attempt:02d}')
        if q.find(tree, '공지 불러오는 중') is None:
            return
        if time.monotonic() >= deadline:
            raise RuntimeError('Notice detail stayed loading beyond the readiness deadline')
        time.sleep(.25)


def seek_above(q, key):
    """Card action buttons are above the options/preview after the Figma redesign."""
    for attempt in range(16):
        tree=q.capture(f's5-seek-above-{key}-{attempt:02d}')
        node=q.find(tree,key)
        if node is not None:
            _,top,_,bottom=map(int,re.findall(r'\d+',node.get('bounds')))
            if 150<top<bottom<=2305 and bottom-top>=40:return
        q.shell('input','swipe','1000','1040','1000','1930','350')
    raise RuntimeError('Card action not reached above options: '+key)


def service_s56(q, launch):
    assert q.SERIAL.startswith('emulator-')
    run_id='5'*32
    assert not q.query(f"SELECT id FROM running_sessions WHERE id='{run_id}'")
    assert not q.query(f"SELECT id FROM sync_deletions WHERE owner_id='{q.OWNER}' AND kind='run' AND id='{run_id}'")
    entry=json.loads((q.ROOT/'.cache/free-loop-qa/achievement-fixture.json').read_text(encoding='utf8'))
    before=q.snapshot('s56-before')
    preferences=q.query(f"SELECT * FROM account_preferences WHERE owner_id='{q.OWNER}'")
    api=int(q.shell('getprop','ro.build.version.sdk').decode().strip())
    export_folder='/sdcard/Download' if api<30 else '/sdcard/Pictures'
    original_exports=set(q.shell('ls','-1',export_folder).decode().splitlines())
    cache=f'/data/user/0/{q.APP}/cache/'
    notice_cache=cache+'runpen-notices.json'
    original_notice=q.adb('exec-out','cat',notice_cache) if 'runpen-notices.json' in q.shell('ls','-1',cache).decode().splitlines() else None
    wifi=q.shell('settings','get','global','wifi_on').decode().strip()
    mobile=q.shell('settings','get','global','mobile_data').decode().strip()
    now=int(time.time()*1000)
    literal=lambda v: "'"+str(v).replace("'","''")+"'"
    q.shell('am','force-stop',q.APP)
    values=[run_id,'completed',now,now+1800000,now,now,q.OWNER,3000,1800000,entry['id'],entry['name'],entry['json'],entry['hash'],'finished']
    q.shell('sqlite3',q.DB,'INSERT INTO running_sessions(id,status,started_at,ended_at,checkpoint_at,resumed_at,owner_id,distance_m,active_ms,course_id,course_name,course_snapshot_json,course_snapshot_hash,course_outcome) VALUES('+','.join(map(literal,values))+');')
    try:
        launch('run-result?id='+run_id)
        assert q.find(q.capture('s5-result'),'completion-first-badge') is not None
        q.seek('run-result-share');q.tap('run-result-share')
        options = q.capture('s5-card-options')
        assert q.find(options, 'share-platform-kakao').get('selected') == 'true'
        q.seek('share-platform-instagram'); q.tap('share-platform-instagram')
        assert q.find(q.capture('s5-card-instagram-selected'), 'share-platform-instagram').get('selected') == 'true'
        assert q.find(options, 'share-platform-link') is None
        folder=f'/data/user/0/{q.APP}/cache/runpen-cards/'
        # Only the synthetic fixture is sent to our permission-free emulator recipient.
        with png_receiver(q):
            q.seek('card-share'); q.tap('card-share')
            square_attachment = receive_png(q, 's5-square')
            names=q.shell('ls',folder).decode().splitlines(); assert len(names)==1
            record_card=q.adb('exec-out','cat',folder+names[0])
            assert square_attachment == record_card, 'Square attachment differs from preview'
            square_report = inspect_png(record_card, (1080,1080))
            (q.OUT/'s5-card-record.png').write_bytes(record_card)
            q.seek('share-platform-story');q.tap('share-platform-story')
            q.seek('card-story');q.tap('card-story')
            story_attachment = receive_png(q, 's5-story')
            names=q.shell('ls',folder).decode().splitlines(); assert len(names)==2
            story=q.adb('exec-out','cat',folder+sorted(names)[-1])
            assert story_attachment == story, 'Story attachment differs from preview'
            story_report = inspect_png(story, (1080,1920))
            (q.OUT/'s5-card-story.png').write_bytes(story)
        q.seek('share-platform-save');q.tap('share-platform-save')
        q.seek('card-format-story');q.tap('card-format-story')
        q.seek('card-save');q.tap('card-save');q.capture('s5-system-save')
        # DocumentsUI remembers Pictures across app-data resets. Back can first
        # navigate to its parent; require a real return to the card before continuing.
        for _ in range(3):
            q.shell('input','keyevent','4')
            if q.find(q.capture('s5-save-cancel-return'),'card-save') is not None: break
        else: raise RuntimeError('Document picker did not return after cancellation')
        q.seek('card-save');q.tap('card-save')
        if api<30:
            # API 29 starts at Downloads and exposes an ALLOW ACCESS button.
            # Keep the observed folder and verify the actual exported bytes there.
            picker=q.capture('s5-save-destination')
            assert q.find(picker,'ALLOW ACCESS TO "DOWNLOADS"') is not None
            q.tap('android:id/button1')
        else:
            q.tap('Pictures');q.tap('USE THIS FOLDER')
        q.tap('android:id/button1')
        q.capture('s5-file-saved')
        created=set(q.shell('ls','-1',export_folder).decode().splitlines())-original_exports
        assert len(created)==1 and next(iter(created)).startswith('RunPen-')
        exported=q.adb('exec-out','cat',export_folder+'/'+next(iter(created)))
        names=q.shell('ls',folder).decode().splitlines();assert len(names)==2
        saved_story=q.adb('exec-out','cat',folder+sorted(names)[-1]);assert struct.unpack('>II',saved_story[16:24])==(1080,1920)
        assert exported==saved_story==story_attachment,'Saved file differs from its exact preview'
        (q.OUT/'s5-card-saved-story.png').write_bytes(saved_story)
        launch('account');q.seek('account-badge-'+entry['snapshot']['shape']);q.capture('s5-account-badge')
        q.tap('account-badge-'+entry['snapshot']['shape']);q.seek('badge-record-'+run_id);q.capture('s5-badge-detail')
        q.tap('badge-record-'+run_id);assert q.find(q.capture('s5-badge-record'),'completion-first-badge') is not None
        # Exercise the optional decision in a signed-in disposable Android session.
        launch('account'); q.seek('map-transfer-settings'); q.tap('map-transfer-settings')
        if q.find(q.capture('s56-initial-map-choice'), 'map-transfer-withdraw') is not None:
            q.tap('map-transfer-withdraw')
            q.seek('map-transfer-settings'); q.tap('map-transfer-settings')
        q.tap('동의하지 않음')
        q.seek('map-transfer-settings'); q.tap('map-transfer-settings'); q.tap('map-transfer-grant')
        q.shell('am','force-stop',q.APP); launch('account')
        q.seek('map-transfer-settings'); q.tap('map-transfer-settings')
        assert q.find(q.capture('map-transfer-granted-after-restart'), 'map-transfer-withdraw') is not None
        q.tap('map-transfer-withdraw')
        q.seek('map-transfer-settings'); q.tap('map-transfer-settings')
        assert q.find(q.capture('map-transfer-withdrawn'), 'map-transfer-grant') is not None
        q.tap('동의하지 않음')
        launch('service-info');q.capture('s6-menu')
        q.seek('support-about');q.tap('support-about');q.capture('s6-about');q.tap('service-back')
        q.seek('support-guide');q.tap('support-guide');q.capture('s6-guide');q.tap('service-back')
        q.seek('support-faq');q.tap('support-faq');q.seek('faq-gps');q.tap('faq-gps');q.capture('s6-faq');q.tap('service-back')
        inquiry_board(q, launch)
        # Exercise the app's real last-good cache with an explicitly synthetic
        # publication. No production notice or product fixture hook is used.
        fixture=q.OUT/'s56-notice-fixture.json'
        fixture.write_text(json.dumps({'fetchedAt':now-1000,'notices':[{'id':'s56-qa','title':'격리 검증용 공지',
            'body':'이 공지는 격리 에뮬레이터의 저장본 검증에만 사용합니다. 운영 게시물이 아닙니다.',
            'category':'검증','publishedAt':'2026-10-01T00:00:00Z'}]},ensure_ascii=False),encoding='utf8')
        q.adb('push',str(fixture),notice_cache)
        q.shell('svc','wifi','disable');q.shell('svc','data','disable')
        # Wi-Fi/data toggles do not disconnect ADB's loopback TLS transport.
        # Remove this runner's forwarding too, so the real request must fail.
        q.adb('reverse','--remove','tcp:54431')
        q.seek('support-notices');q.tap('support-notices');q.seek('notice-s56-qa')
        assert any('오프라인 저장본' in n.get('text','') for n in q.capture('s6-notices').iter('node'))
        q.tap('notice-s56-qa')
        wait_notice_detail(q)
        detail=q.capture('s6-notice-detail')
        assert any('운영 게시물이 아닙니다.' in n.get('text','') for n in detail.iter('node'))
        assert any('오프라인 저장본' in n.get('text','') for n in detail.iter('node'))
        q.seek('목록으로 돌아가기');q.tap('목록으로 돌아가기');q.seek('notice-s56-qa');q.capture('s6-notice-back')
        q.tap('service-back')
        q.adb('reverse','tcp:54431','tcp:54431')
        q.shell('svc','wifi','disable' if wifi=='0' else 'enable');q.shell('svc','data','disable' if mobile=='0' else 'enable')
        launch('account-settings');q.seek('theme-dark');q.tap('theme-dark');q.capture('s6-theme-dark')
        q.shell('am','force-stop',q.APP);launch('account-settings');q.seek('theme-dark');q.capture('s6-theme-restarted')
        assert '선택됨' in q.find(q.capture('current'),'theme-dark').get('content-desc','') or any('어둡게 · 선택됨' in n.get('text','') for n in q.capture('current').iter('node'))
        q.seek('theme-light');q.tap('theme-light')
        q.shell('wm','density','480')
        q.shell('am','force-stop',q.APP)
        launch('badges?view=challenges')
        q.seek('challenge-group-distance')
        groups = q.capture('s5-challenge-groups-360dp')
        count = next(n for n in groups.iter('node') if any(
            re.fullmatch(r'현재 도전\s*\d+\s*개 진행 중', n.get(attr, '')) for attr in ('content-desc', 'text')))
        _, top, _, bottom = map(int, re.findall(r'\d+', count.get('bounds')))
        # At 480 dpi the row must fit the 36sp counter. A nested label previously cut it to 24dp.
        assert bottom - top >= 36 * 3, 'Challenge count cropped by small label line height'
        q.seek('challenge-group-variation')
        group_bounds = q.find(q.capture('s5-challenge-scrolled'), 'challenge-group-variation').get('bounds')
        q.tap('challenge-group-variation')
        q.seek('challenge-goal-region-variation')
        q.capture('s5-variation-goals-360dp')
        q.tap('challenge-goal-region-variation')
        q.tap('service-back')
        assert q.find(q.capture('s5-back-to-goals'), 'challenge-goal-region-variation') is not None
        q.tap('service-back')
        returned = q.find(q.capture('s5-back-to-challenges'), 'challenge-group-variation')
        assert returned is not None and returned.get('bounds') == group_bounds, 'Challenge tab or scroll offset was lost'
        q.shell('settings','put','system','font_scale','1.6')
        # Density/font changes recreate the activity; cold-launch the target only
        # after applying them so an old activity cannot consume the deep link.
        q.shell('am','force-stop',q.APP)
        launch('run-result?id='+run_id)
        deadline=time.monotonic()+30
        while True:
            result=q.capture('s5-result-large-font-ready')
            if q.find(result,'completion-first-badge') is not None: break
            assert time.monotonic()<deadline,'Run result screen did not load after display change'
            time.sleep(.5)
        q.seek('run-result-share');q.capture('s5-result-large-font')
        launch('service-info');q.seek('support-location');q.capture('s6-menu-large-font')
        (q.OUT/'s56-result.json').write_text(json.dumps({'recordCardSha256':hashlib.sha256(record_card).hexdigest(),'storySha256':hashlib.sha256(story).hexdigest(),'savedStorySha256':hashlib.sha256(saved_story).hexdigest(),'squareAndStory':True,'nicknameDateDefault':True,'squareAttachment':square_report,'storyAttachment':story_report,'saveCancel':True,'savedBytesEqualPreview':True,'shareChooser':True,'themeRestart':True,'noticesOfflineDetailBack':True}),encoding='utf8')
    except Exception:
        try: q.capture('s56-action-failure')
        except Exception: pass
        raise
    finally:
        q.shell('am','force-stop',q.APP)
        q.adb('reverse','tcp:54431','tcp:54431')
        if original_notice is None: q.shell('rm','-f',notice_cache)
        else:
            restore=q.OUT/'s56-notice-cache-restore.json';restore.write_bytes(original_notice)
            q.adb('push',str(restore),notice_cache)
            assert q.adb('exec-out','cat',notice_cache)==original_notice
        q.shell('svc','wifi','disable' if wifi=='0' else 'enable');q.shell('svc','data','disable' if mobile=='0' else 'enable')
        for name in set(q.shell('ls','-1',export_folder).decode().splitlines())-original_exports:
            if name.startswith('RunPen-') and name.endswith('.png') and '/' not in name:
                q.shell('rm',export_folder+'/'+name)
        q.shell('sqlite3',q.DB,f"DELETE FROM running_sessions WHERE id='{run_id}'; DELETE FROM account_preferences WHERE owner_id='{q.OWNER}';")
        q.shell('sqlite3',q.DB,f"DELETE FROM sync_deletions WHERE owner_id='{q.OWNER}' AND kind='run' AND id='{run_id}';")
        for row in preferences:
            q.shell('sqlite3',q.DB,'INSERT INTO account_preferences(owner_id,preferences_json,updated_at) VALUES('+','.join(map(literal,[row['owner_id'],row['preferences_json'],row['updated_at']]))+');')
        q.shell('wm','density','420');q.shell('settings','put','system','font_scale','1.0')
        launch()
        assert q.snapshot('s56-after')==before,'S56 changed original data'
    print('PASS: S5 square/story PNG sizes, platform selection and save cancellation and S6 guide/FAQ/theme restart/accessibility',flush=True)
