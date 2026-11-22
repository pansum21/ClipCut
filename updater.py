from pathlib import Path

REPO = 'pansum21/PANSUMClipping'

def current(root):
    return 'pansum-v1.0.0'

def is_checkout(root):
    return True

def latest(force=False):
    return 'pansum-v1.0.0'

def status(root, busy=False):
    return {
        'available': False,
        'current': 'pansum-v1.0.0',
        'latest': 'pansum-v1.0.0',
        'is_checkout': True,
        'stage': '',
        'error': '',
        'running': False,
        'done': False
    }

def apply(root, busy_fn):
    return {'ok': True, 'message': 'PANSUMClipping is already on the latest version.'}

def restart(root):
    pass
