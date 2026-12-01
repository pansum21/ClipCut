from pathlib import Path

REPO = 'pansum21/ClipCut'

def current(root):
    return 'clipcut-v1.0.0'

def is_checkout(root):
    return True

def latest(force=False):
    return 'clipcut-v1.0.0'

def status(root, busy=False):
    return {
        'available': False,
        'current': 'clipcut-v1.0.0',
        'latest': 'clipcut-v1.0.0',
        'is_checkout': True,
        'stage': '',
        'error': '',
        'running': False,
        'done': False
    }

def apply(root, busy_fn):
    return {'ok': True, 'message': 'ClipCut Studio is already on the latest version.'}

def restart(root):
    pass
