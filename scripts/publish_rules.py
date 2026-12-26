"""Publish only the default Firestore release. Never log live rule source."""
import json
import os
from pathlib import Path
import subprocess
import urllib.request

PROJECT = 'projects/marvel-ops-4d6c2'
RELEASE = PROJECT + '/releases/cloud.firestore'


def api(method, name, body=None):
    req = urllib.request.Request(
        'https://firebaserules.googleapis.com/v1/' + name,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + os.environ['RULES_TOKEN'],
                 'Content-Type': 'application/json'}, method=method)
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def current():
    return api('GET', RELEASE)['rulesetName']


def publish():
    if git('rev-parse', 'HEAD') != git('rev-parse', 'origin/main'):
        raise SystemExit('Stale workflow. Run the latest main revision.')
    previous = current()
    print('Rollback ruleset', previous)
    files = api('GET', previous)['source']['files']
    if len(files) != 1:
        raise SystemExit('Review multi-file production rules manually.')
    live = files[0]['content'].replace('\r\n', '\n').strip()
    desired = Path('firestore.rules').read_text()
    if live == desired.strip():
        print('Verified production already matches.')
        return
    base = os.getenv('BEFORE') or git('log', '-1', '--format=%H', '--', 'firestore.rules') + '^'
    if live != git('show', base + ':firestore.rules'):
        raise SystemExit('Live rules differ from the expected base. Reconcile before release.')
    source = {'files': [{'name': 'firestore.rules', 'content': desired}]}
    new = api('POST', PROJECT + '/rulesets', {'source': source})['name']
    if current() != previous:
        raise SystemExit('Production changed during compilation. Stopping.')
    api('PATCH', RELEASE, {'release': {'name': RELEASE, 'rulesetName': new},
                           'updateMask': 'rulesetName'})
    if current() != new:
        raise SystemExit('Release verification failed. Inspect the Firebase console.')
    print('Verified production release', new)


if __name__ == '__main__':
    publish()
