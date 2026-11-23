import urllib.request, json, time, sys

LAYOUTS = [
    ('stack', 'Face + Gameplay (Camera Above)', 'gta', [
        {'start': 0.2, 'end': 2.0, 'text': 'WATCH THE REACTION'},
        {'start': 2.1, 'end': 4.2, 'text': 'UNREAL 1v4 CLUTCH'}
    ], 0.0, 4.5),
    ('bottom', 'Gameplay + Face (Camera Below)', 'bold', [
        {'start': 0.2, 'end': 2.0, 'text': 'LOOK AT HIS AIM'},
        {'start': 2.1, 'end': 4.2, 'text': 'HEADSHOT ONLY'}
    ], 5.0, 9.5),
    ('blur', 'Blurred Fill (Cinematic 9:16)', 'mrbeast', [
        {'start': 0.2, 'end': 2.2, 'text': 'FULL SCREEN INTENSITY'},
        {'start': 2.3, 'end': 4.4, 'text': '100% PURE ADRENALINE'}
    ], 10.0, 14.5),
    ('fill', 'Fill Screen (Centre Crop)', 'hormozi', [
        {'start': 0.2, 'end': 2.0, 'text': 'MAXIMUM ZOOM ACTION'},
        {'start': 2.1, 'end': 4.3, 'text': 'ZERO TIME TO REACT'}
    ], 15.0, 19.5),
    ('game', 'Gameplay Only (Direct Focus)', 'clean', [
        {'start': 0.2, 'end': 2.0, 'text': 'PRO LEVEL CROSSHAIR'},
        {'start': 2.1, 'end': 4.2, 'text': 'PERFECT RECOIL CONTROL'}
    ], 20.0, 24.5),
    ('pip_tl', 'Floating Facecam (Top-Left PiP)', 'gta', [
        {'start': 0.2, 'end': 2.0, 'text': 'TOP LEFT CAM PUNCH'},
        {'start': 2.1, 'end': 4.3, 'text': 'STREAMER CANNOT BELIEVE IT'}
    ], 25.0, 29.5),
    ('pip_tr', 'Floating Facecam (Top-Right PiP)', 'bold', [
        {'start': 0.2, 'end': 2.0, 'text': 'TOP RIGHT FACE OVERLAY'},
        {'start': 2.1, 'end': 4.3, 'text': 'BIGGEST MOMENT OF STREAM'}
    ], 30.0, 34.5),
    ('pip_bl', 'Floating Facecam (Bottom-Left PiP)', 'mrbeast', [
        {'start': 0.2, 'end': 2.0, 'text': 'BOTTOM LEFT ANGLE'},
        {'start': 2.1, 'end': 4.3, 'text': 'CHAT IS SPAMMING W'}
    ], 35.0, 39.5),
    ('pip_br', 'Floating Facecam (Bottom-Right PiP)', 'hormozi', [
        {'start': 0.2, 'end': 2.0, 'text': 'BOTTOM RIGHT REACTION'},
        {'start': 2.1, 'end': 4.3, 'text': 'CAN HE WIN THIS?'}
    ], 40.0, 44.5),
    ('circle', 'Circular Facecam (Round Top)', 'gta', [
        {'start': 0.2, 'end': 2.0, 'text': 'ROUND BUBBLE CAM'},
        {'start': 2.1, 'end': 4.3, 'text': 'BEST VIRAL SHORT FORMAT'}
    ], 45.0, 49.5),
    ('side', 'Side by Side (Split Columns)', 'bold', [
        {'start': 0.2, 'end': 2.0, 'text': 'SPLIT DUAL PERSPECTIVE'},
        {'start': 2.1, 'end': 4.3, 'text': 'GAMEPLAY AND CAM SYNCD'}
    ], 50.0, 54.5)
]

print(f'Starting generation of {len(LAYOUTS)} clips in 11 different layouts...', flush=True)
generated_jobs = []

for i, (l_id, l_name, style, words, start_t, end_t) in enumerate(LAYOUTS, 1):
    body = {
        'id': '2e766f31dc71458c94ca728797a3890c',
        'cam': {'x': 0.72, 'y': 0.05, 'w': 0.25, 'h': 0.32},
        'game': {'x': 0.0, 'y': 0.0, 'w': 0.72, 'h': 1.0},
        'layout': l_id,
        'aspect': 'vertical',
        'resolution': 1080,
        'fps': 30,
        'punch_zoom': False,
        'top': 0.32,
        'start': start_t,
        'end': end_t,
        'captions': True,
        'caption_style': style,
        'caption_y': 1450,
        'title': f'Layout {i:02d}/11 · {l_name}',
        'words': words
    }
    req = urllib.request.Request('http://127.0.0.1:8770/export', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    res = urllib.request.urlopen(req)
    job = json.loads(res.read())['job']
    print(f'[{i}/{len(LAYOUTS)}] Exporting layout: {l_id} (Job: {job})...', flush=True)
    for _ in range(40):
        s_res = urllib.request.urlopen(f'http://127.0.0.1:8770/status/{job}')
        s = json.loads(s_res.read())
        if s.get('status') == 'done':
            f_name = s.get('file')
            w = s.get('meta', {}).get('w')
            h = s.get('meta', {}).get('h')
            print(f'  ✓ Done: {f_name} ({w}x{h})', flush=True)
            generated_jobs.append((l_id, f_name))
            break
        elif s.get('status') == 'error':
            print(f'  ✗ Error: {s.get("error")}', flush=True)
            break
        time.sleep(0.5)

print(f'\nFinished: Successfully generated {len(generated_jobs)}/{len(LAYOUTS)} layout clips!', flush=True)
