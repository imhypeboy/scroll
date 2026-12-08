"""Read-only, redacted scan of reachable Git text blobs and the local build.

This is a pattern check, not proof that arbitrary secrets never existed.
Only file paths, object IDs and finding categories are printed.
"""
import base64
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def inspect(text):
    findings = set()
    if re.search(r'sb_secret_[A-Za-z0-9_-]{12,}', text):
        findings.add('supabase-secret-key')
    if re.search(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', text):
        findings.add('private-key')
    if re.search(r'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})', text):
        findings.add('github-token')
    if re.search(r'\bAKIA[A-Z0-9]{16}\b', text):
        findings.add('aws-access-key')
    if re.search(r'(?im)^\s*(?:KAKAO_CLIENT_SECRET|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|DATABASE_PASSWORD|DB_PASSWORD)\s*=\s*[\x22\x27]?[A-Za-z0-9_+/=-]{16,}', text):
        findings.add('server-secret-assignment')
    for token in re.findall(r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', text):
        try:
            payload = token.split('.')[1]
            claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
            if claims.get('role') in ('service_role', 'authenticated'):
                findings.add('privileged-or-user-jwt')
        except (ValueError, TypeError):
            pass
    return sorted(findings)


def main():
    objects = {}
    env_paths = set()
    binary = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.woff', '.woff2', '.mp4', '.ico', '.zip'}
    for line in git('rev-list', '--objects', '--all').decode('utf8').splitlines():
        parts = line.split(' ', 1)
        if len(parts) != 2:
            continue
        oid, path = parts
        name = Path(path).name
        if (name == '.env' or name.startswith('.env.')) and name != '.env.example':
            env_paths.add(path)
        if Path(path).suffix.lower() not in binary:
            objects[oid] = path
    proc = subprocess.run(['git', 'cat-file', '--batch'], input=('\n'.join(objects) + '\n').encode(), stdout=subprocess.PIPE, check=True, cwd=ROOT)
    data, pos, checked = proc.stdout, 0, 0
    findings = []
    for oid, path in objects.items():
        end = data.index(b'\n', pos)
        header = data[pos:end].split()
        size = int(header[2])
        blob = data[end+1:end+1+size]
        pos = end+size+2
        if header[1] != b'blob' or b'\0' in blob:
            continue
        checked += 1
        categories = inspect(blob.decode('utf8', errors='replace'))
        if categories:
            findings.append({'path': path, 'object': oid[:12], 'categories': categories})
    build_checked = 0
    for path in (ROOT / 'dist').rglob('*'):
        if path.is_file() and path.suffix in ('.js', '.css', '.html', '.json', '.map'):
            build_checked += 1
            categories = inspect(path.read_text(encoding='utf8', errors='replace'))
            if categories:
                findings.append({'path': str(path.relative_to(ROOT)), 'categories': categories})
    local_ignored = subprocess.run(['git', 'check-ignore', '-q', '.env.local'], cwd=ROOT).returncode == 0
    result = {'git_text_blobs_checked': checked, 'build_text_files_checked': build_checked, 'committed_env_paths': sorted(env_paths), 'env_local_ignored': local_ignored, 'findings': findings, 'scope': 'current reachable Git refs + local dist; public publishable/anon keys are not server secrets'}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(1 if findings or env_paths or not local_ignored else 0)


if __name__ == '__main__':
    main()
