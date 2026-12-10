import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

import autopost


class AutoPostTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.folder.cleanup)
        self.data_dir = Path(self.folder.name)
        self.clip_id = 'clip001'
        self.clip_path = self.data_dir / f'{self.clip_id}.mp4'
        self.clip_path.write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'0' * 128)
        self.clip_id2 = 'clip002'
        (self.data_dir / f'{self.clip_id2}.mp4').write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'1' * 128)
        self.mgr = autopost.AutoPostManager(self.data_dir, autostart=False)

    def test_account_save_mask_and_delete(self):
        saved = self.mgr.save_account('youtube', {
            'access_token': 'ya29.super_secret_token_abcd',
            'refresh_token': '1//0g_refresh_token_wxyz',
            'client_id': 'client-123',
            'client_secret': 'sec_123456',
        })
        self.assertTrue(saved['configured'])
        self.assertEqual(saved['access_token'], '***abcd')
        self.assertEqual(saved['refresh_token'], '***wxyz')
        self.assertEqual(saved['client_secret'], '***3456')
        self.assertEqual(saved['client_id'], 'client-123')

        # Re-saving masked values preserves real secrets untouched
        self.mgr.save_account('youtube', {'access_token': '***abcd', 'client_id': 'client-456'})
        raw = self.mgr.get_accounts_raw()['youtube']
        self.assertEqual(raw['access_token'], 'ya29.super_secret_token_abcd')
        self.assertEqual(raw['client_id'], 'client-456')

        self.mgr.delete_account('youtube')
        self.assertFalse(self.mgr.get_accounts_masked()['youtube']['configured'])

    def test_youtube_resumable_upload(self):
        calls = []

        def fake_http(url, method='GET', headers=None, body=None, timeout=60):
            calls.append((method, url, headers or {}, body))
            if 'upload/youtube/v3/videos' in url:
                return 200, {'location': 'https://upload.example.com/session1'}, b''
            if url == 'https://upload.example.com/session1':
                return 200, {}, json.dumps({'id': 'ytShort999'}).encode()
            raise AssertionError(f'Unexpected URL: {url}')

        res = autopost.publish_youtube(
            self.clip_path, 'Insane Clutch', 'Gaming highlight',
            {'access_token': 'tok123'}, http_fn=fake_http,
        )
        self.assertTrue(res['ok'])
        self.assertEqual(res['post_id'], 'ytShort999')
        self.assertEqual(res['url'], 'https://youtube.com/shorts/ytShort999')
        self.assertEqual(calls[0][0], 'POST')
        self.assertIn(b'#Shorts', calls[0][3])
        self.assertEqual(calls[1][0], 'PUT')

    def test_instagram_requires_https_and_publishes_3_stage(self):
        with self.assertRaises(RuntimeError):
            autopost.publish_instagram(
                self.clip_path, 'Test', 'Cap',
                {'ig_user_id': '1784', 'access_token': 'ig_tok'},
                public_video_url='http://127.0.0.1:8770/media/clip001',
            )

        calls = []

        def fake_json(url, method='GET', headers=None, payload=None, timeout=60):
            calls.append((method, url, payload))
            if url.endswith('/1784/media'):
                return {'id': 'cont_11'}
            if 'cont_11?' in url:
                return {'status_code': 'FINISHED', 'status': 'OK'}
            if url.endswith('/1784/media_publish'):
                return {'id': 'reel_777'}
            raise AssertionError(f'Unexpected {url}')

        res = autopost.publish_instagram(
            self.clip_path, 'Reel Title', 'Reel Cap #gaming',
            {'ig_user_id': '1784', 'access_token': 'ig_tok'},
            public_video_url='https://clipcut-engine2.onrender.com/media/clip001',
            http_json=fake_json, sleep_fn=lambda _: None,
        )
        self.assertTrue(res['ok'])
        self.assertEqual(res['post_id'], 'reel_777')
        self.assertEqual(calls[0][2]['media_type'], 'REELS')

    def test_facebook_reels_binary_upload(self):
        def fake_json(url, method='GET', headers=None, payload=None, timeout=60):
            if payload and payload.get('upload_phase') == 'start':
                return {'video_id': 'fb_vid_1', 'upload_url': 'https://rupload.facebook.com/video-upload/v21.0/fb_vid_1'}
            if payload and payload.get('upload_phase') == 'finish':
                return {'success': True}
            raise AssertionError(url)

        uploaded = []

        def fake_http(url, method='GET', headers=None, body=None, timeout=60):
            uploaded.append((url, headers, len(body or b'')))
            return 200, {}, b'{"success":true}'

        res = autopost.publish_facebook(
            self.clip_path, 'FB Reel', 'Check this out!',
            {'page_id': '555', 'access_token': 'fb_tok'},
            http_fn=fake_http, http_json=fake_json,
        )
        self.assertTrue(res['ok'])
        self.assertEqual(res['post_id'], 'fb_vid_1')
        self.assertEqual(uploaded[0][2], self.clip_path.stat().st_size)

    def test_threads_and_pinterest_publish(self):
        def fake_threads(url, method='GET', headers=None, payload=None, timeout=60):
            if '/threads?' in url:
                return {'id': 'th_c1'}
            if 'th_c1?' in url:
                return {'status': 'FINISHED'}
            if '/threads_publish?' in url:
                return {'id': 'th_pub_9'}
            raise AssertionError(url)

        th_res = autopost.publish_threads(
            self.clip_path, 'T', 'Threads post',
            {'threads_user_id': 'th_u1', 'access_token': 'th_tok'},
            public_video_url='https://clipcut-engine2.onrender.com/media/clip001',
            http_json=fake_threads, sleep_fn=lambda _: None,
        )
        self.assertEqual(th_res['post_id'], 'th_pub_9')

        def fake_pin_json(url, method='GET', headers=None, payload=None, timeout=60):
            if url == 'https://api.pinterest.com/v5/media' and method == 'POST':
                return {'media_id': 'pm_1', 'upload_url': 'https://s3.pin.example/up', 'upload_parameters': {'key': 'k1'}}
            if url == 'https://api.pinterest.com/v5/media/pm_1':
                return {'status': 'succeeded'}
            if url == 'https://api.pinterest.com/v5/pins':
                return {'id': 'pin_888'}
            raise AssertionError(url)

        pin_res = autopost.publish_pinterest(
            self.clip_path, 'Pin Title', 'Pin Desc',
            {'board_id': 'b_12', 'access_token': 'pin_tok'},
            http_fn=lambda *a, **k: (204, {}, b''),
            http_json=fake_pin_json, sleep_fn=lambda _: None,
        )
        self.assertEqual(pin_res['post_id'], 'pin_888')

    def test_schedule_stagger_repeat_and_api_routes(self):
        app = FastAPI()
        autopost.attach(app, self.data_dir)
        client = TestClient(app)

        r0 = client.post('/social/accounts', json={
            'platform': 'youtube',
            'creds': {'access_token': 'yt_token_xyz'},
        })
        self.assertEqual(r0.status_code, 200)
        self.assertTrue(r0.json()['account']['configured'])

        t_before = time.time()
        r1 = client.post('/social/schedule', json={
            'clip_ids': [self.clip_id, self.clip_id2],
            'platforms': ['youtube'],
            'title': 'Apex Highlight',
            'caption': '#Shorts',
            'delay_hours': 1,
            'delay_minutes': 30,
            'stagger_hours': 2,
            'stagger_minutes': 15,
            'repeat_hours': 12,
        })
        self.assertEqual(r1.status_code, 200)
        created = r1.json()['created']
        self.assertEqual(len(created), 2)
        self.assertAlmostEqual(created[0]['scheduled_at'] - t_before, 5400, delta=5)
        self.assertAlmostEqual(created[1]['scheduled_at'] - created[0]['scheduled_at'], 8100, delta=1)
        self.assertEqual(created[0]['title'], 'Apex Highlight · Part 1')
        self.assertEqual(created[1]['title'], 'Apex Highlight · Part 2')

        with mock.patch('autopost.publish_youtube', return_value={'ok': True, 'platform': 'youtube', 'post_id': 'v123', 'url': 'https://youtube.com/shorts/v123'}):
            r2 = client.post(f"/social/schedule/{created[0]['id']}/run")
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.json()['schedule']['status'], 'done')
            # Recurring repeat_seconds (12h) created a 3rd queued schedule
            self.assertEqual(len(r2.json()['schedules']), 3)

        r3 = client.delete(f"/social/schedule/{created[1]['id']}")
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(len(r3.json()['schedules']), 2)

    def test_oauth_status_start_and_youtube_callback(self):
        app = FastAPI()
        autopost.attach(app, self.data_dir)
        client = TestClient(app)

        # Unconfigured OAuth returns apps False cleanly and 400 on /start
        st = client.get('/social/oauth/status')
        self.assertEqual(st.status_code, 200)
        self.assertIn('apps', st.json())
        self.assertFalse(st.json()['apps']['youtube'])
        missing = client.get('/social/oauth/youtube/start')
        self.assertEqual(missing.status_code, 400)

        # Save server/client credentials so OAuth becomes ready
        client.post('/social/accounts', json={
            'platform': 'youtube',
            'creds': {'client_id': 'yt_cid_1', 'client_secret': 'yt_sec_1'},
        })
        st2 = client.get('/social/oauth/status')
        self.assertTrue(st2.json()['apps']['youtube'])

        started = client.get('/social/oauth/youtube/start?base_url=https://clipcut.example.com')
        self.assertEqual(started.status_code, 200)
        auth_url = started.json()['url']
        self.assertIn('accounts.google.com/o/oauth2/v2/auth', auth_url)
        state = auth_url.split('state=')[1].split('&')[0]

        def fake_http(url, method='GET', headers=None, body=None, timeout=60):
            return 200, {}, json.dumps({
                'access_token': 'ya29.oauth_access_tok',
                'refresh_token': '1//refresh_tok',
            }).encode('utf-8')

        def fake_json(url, method='GET', headers=None, payload=None, timeout=60):
            return {'items': [{'snippet': {'title': 'PANSUM Gaming'}}]}

        with mock.patch('autopost._http', side_effect=fake_http), mock.patch('autopost._http_json', side_effect=fake_json):
            cb = client.get(f'/social/oauth/youtube/callback?code=auth_code_99&state={state}')
            self.assertEqual(cb.status_code, 200)
            self.assertIn('PANSUM Gaming', cb.text)

        accs = client.get('/social/accounts').json()['accounts']
        self.assertTrue(accs['youtube']['configured'])
        self.assertEqual(accs['youtube']['account_name'], 'PANSUM Gaming')


if __name__ == '__main__':
    unittest.main()
