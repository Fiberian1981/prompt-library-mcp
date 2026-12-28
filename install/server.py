#!/usr/bin/env python3
"""Prepare/re-run an owner-operated deployment, without touching other stacks."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import ipaddress
import zipfile
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
APP_FILES = ['Dockerfile', '.dockerignore', 'package.json', 'package-lock.json',
             'tsconfig.json', 'vite.config.ts', 'src', 'web', 'assets',
             'scripts/sync-version.mjs', 'scripts/admin-reset.mjs', 'manifest.json', 'plugin.json',
             '.codex-plugin/plugin.json', 'claude/plugin/.claude-plugin/plugin.json']


def package_claude_plugin(source, output, public_url, version):
    """Bundle skill and this installation's public URL; never credentials."""
    template = source / 'claude/plugin'
    manifest = json.loads((template / '.claude-plugin/plugin.json').read_text())
    manifest['version'] = version
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('.claude-plugin/plugin.json', json.dumps(manifest, indent=2) + '\n')
        archive.writestr('.mcp.json', json.dumps({'mcpServers': {'prompt-library': {
            'type': 'http', 'url': public_url + '/mcp'}}}, indent=2) + '\n')
        archive.writestr('skills/plib/SKILL.md', (source / 'claude/skills/plib/SKILL.md').read_text())
        archive.writestr('README.md', (template / 'README.md').read_text())
        archive.writestr('LICENSE', (source / 'LICENSE').read_text())


def package_command_skill(source, output):
    """Instructions only: no plugin manifest, MCP dependency or account data."""
    skill = (source / 'skills/prompt-library/SKILL.md').read_bytes()
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('prompt-library/SKILL.md', skill)
    (output.parent / 'prompt-library-SKILL.md').write_bytes(skill)


def setup_url(base, environment):
    suffix = '#setup=' + environment['PROMPT_LIBRARY_SETUP_TOKEN'] if environment.get('PROMPT_LIBRARY_WEB_SETUP') == '1' else ''
    return base + '/setup/' + suffix


def atomic_write(filename, text, private=False):
    filename = Path(filename)
    filename.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(dir=filename.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf8') as stream:
            stream.write(text)
        os.chmod(temporary, 0o600 if private else 0o644)
        os.replace(temporary, filename)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def validate_bind(value):
    value = value.strip()
    if value == 'localhost':
        return '127.0.0.1'
    try:
        if '%' in value:
            raise ValueError('Scoped IPv6 binds are not supported.')
        return str(ipaddress.ip_address(value))
    except ValueError as error:
        raise ValueError('--bind must be localhost or an IPv4/IPv6 address on the Docker host.') from error


def validate_public_url(value):
    value = value.strip().rstrip('/')
    url = urlsplit(value)
    if (url.scheme != 'https' or not url.hostname or url.username or url.password
            or url.query or url.fragment or not re.fullmatch(r'[A-Za-z0-9.:/\[\]_~-]+', value)):
        raise ValueError('--public-url must be an HTTPS base URL without credentials, query or fragment.')
    host = url.hostname
    try:
        ipaddress.ip_address(host)
    except ValueError:
        if len(host) > 253 or not all(re.fullmatch(r'[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?', part) for part in host.split('.')):
            raise ValueError('Invalid hostname in --public-url.')
    if url.port is not None and not 1 <= url.port <= 65535:
        raise ValueError('Invalid port in --public-url.')
    if '//' in url.path or any(part in ('.', '..') for part in url.path.split('/')):
        raise ValueError('The public URL path cannot contain double slashes or dot segments.')
    return value


def backend_url(state):
    host = {'0.0.0.0': 'SERVER-IP', '::': 'SERVER-IP'}.get(state['bind'], state['bind'])
    if ':' in host:
        host = f'[{host}]'
    return f"http://{host}:{state['port']}" + urlsplit(state['publicUrl']).path


def prepare(destination, public_url=None, bind=None, port=None, locale=None, username=None, source=ROOT):
    destination = Path(destination).expanduser().resolve()
    source = Path(source).resolve()
    if destination == source or source in destination.parents or destination in source.parents:
        raise ValueError('Choose an installation directory outside the downloaded source directory.')
    statefile = destination / 'installer.json'
    state = json.loads(statefile.read_text()) if statefile.exists() else {}
    if state and state.get('managedBy') != 'prompt-library-server-installer':
        raise ValueError('This directory belongs to another installer.')
    if destination.exists() and any(destination.iterdir()) and not state:
        raise ValueError('Choose an empty directory. Existing files were not changed.')
    if state.get('proxy') == 'caddy':
        raise ValueError('This older deployment includes Caddy. Stop and migrate that proxy separately before using the Docker-only installer; existing files were not changed.')
    public_url = validate_public_url(public_url or state.get('publicUrl') or
                                    (f"https://{state['domain']}" if state.get('domain') else 'https://localhost'))
    pending = public_url == 'https://localhost'
    bind = validate_bind(bind if bind is not None else state.get('bind', '0.0.0.0'))
    port = port if port is not None else state.get('port', 3001)
    locale = locale or state.get('locale', 'en')
    username = username or state.get('username', 'owner')
    if not isinstance(port, int) or not 1 <= port <= 65535 or locale not in ('it', 'en'):
        raise ValueError('Invalid port or language.')
    if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,64}', username):
        raise ValueError('Username: use 1–64 letters, digits, dots, hyphens or underscores.')
    if state and state.get('username') != username:
        raise ValueError('Changing the owner requires a separate account migration.')
    if state and not (destination / '.env').exists():
        raise ValueError('Existing .env is missing. Restore it from your backup; credentials were not regenerated.')
    environment = {}
    if state:
        environment = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines() if line and not line.startswith('#'))
        if not environment.get('PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD'):
            raise ValueError('Existing credentials are missing. Restore .env from your backup.')
    for item in APP_FILES:
        if not (source / item).exists():
            raise ValueError(f'Missing distribution file: {item}')
    destination.mkdir(parents=True, exist_ok=True)
    os.chmod(destination, 0o700)
    staging = destination / 'app.new'
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()
    for item in APP_FILES:
        original, target = source / item, staging / item
        if original.is_dir():
            shutil.copytree(original, target)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(original, target)
    version = json.loads((source / 'package.json').read_text())['version']
    if not pending:
        package_claude_plugin(source, staging / 'assets/claude-plugin.zip', public_url, version)
    (staging / 'assets/chatgpt-plugin.zip').unlink(missing_ok=True)
    package_command_skill(source, staging / 'assets/prompt-library-skill.zip')
    previous = destination / 'app.previous'
    if previous.exists():
        shutil.rmtree(previous)
    if (destination / 'app').exists():
        (destination / 'app').rename(previous)
    staging.rename(destination / 'app')
    if not state:
        environment = {
            'PROMPT_LIBRARY_DATA_DIR': '/data/prompts',
            'PROMPT_LIBRARY_OAUTH_DATABASE': '/data/oauth.sqlite',
            'PROMPT_LIBRARY_WEB_SETUP': '1',
            'PROMPT_LIBRARY_SETUP_TOKEN': secrets.token_urlsafe(32),
            'PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME': username,
            'PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD': secrets.token_urlsafe(24),
            'PROMPT_LIBRARY_TRUST_PROXY': '1', 'HOST': '0.0.0.0', 'PORT': '3001'}
    environment.update(PROMPT_LIBRARY_PUBLIC_BASE_URL=public_url,
                       PROMPT_LIBRARY_PUBLIC_URL_PENDING='1' if pending else '0',
                       PROMPT_LIBRARY_LOCALE=locale)
    atomic_write(destination / '.env', ''.join(f'{k}={v}\n' for k, v in environment.items()), True)
    password = environment['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD']
    if environment.get('PROMPT_LIBRARY_WEB_SETUP') == '1':
        access = f'Prompt Library\n{public_url}/setup/#setup={environment["PROMPT_LIBRARY_SETUP_TOKEN"]}\n\nFirst setup only: choose your username and password in the browser. Once created, this link cannot replace the account. Change credentials from /setup/ using your current password. Back up .env and the Docker data volume.\n'
    else:
        access = f'Prompt Library\n{public_url}/mcp\nUsername: {username}\nPassword: {password}\n\nSign in with username and password. Keep .env and the Docker data volume in your backups.\n'
    atomic_write(destination / 'ACCESS.txt', access, True)
    project = state.get('project') or 'prompt-library-' + hashlib.sha256(str(destination).encode()).hexdigest()[:10]
    version = json.loads((source / 'package.json').read_text())['version']
    state = dict(managedBy='prompt-library-server-installer', schemaVersion=2, project=project, version=version,
                 publicUrl=public_url, publicUrlPending=pending, bind=bind, port=port, locale=locale, username=username)
    atomic_write(statefile, json.dumps(state, indent=2) + '\n', True)
    address = f'[{bind}]' if ':' in bind else bind
    health_script = "const p=new URL(process.env.PROMPT_LIBRARY_PUBLIC_BASE_URL).pathname.replace(/\\/$/,'');fetch('http://127.0.0.1:3001'+p+'/health').then(async r=>{const h=await r.json();process.exit(r.ok&&h.status==='ok'&&h.service==='prompt-library'&&h.mode==='server'?0:1)}).catch(()=>process.exit(1))"
    compose = f'''name: {project}
services:
  prompt-library:
    build: ./app
    restart: unless-stopped
    env_file: .env
    ports:
      - "{address}:{port}:3001"
    volumes:
      - prompt-library-data:/data
    healthcheck:
      test: {json.dumps(['CMD', 'node', '-e', health_script])}
      interval: 5s
      timeout: 3s
      retries: 12
      start_period: 20s
volumes:
  prompt-library-data:
'''
    atomic_write(destination / 'compose.yaml', compose)
    shutil.copy2(source / 'install/admreset.sh', destination / 'admreset.sh')
    os.chmod(destination / 'admreset.sh', 0o755)
    docs = source / 'docs'
    if docs.exists():
        shutil.copytree(docs, destination / 'docs', dirs_exist_ok=True)
    atomic_write(destination / 'README.txt', f'''Prompt Library {version}
Install directory: {destination}
HTTP backend: {backend_url(state)}
First account guide: {setup_url(backend_url(state), environment)}
SERVER-IP means a reachable IP or hostname of your server when binding all interfaces.
Client HTTPS URL: {public_url}/mcp
HTTPS URL status: {'placeholder: set --public-url before connecting clients' if pending else 'configured; network and TLS must be provided separately'}
Account: create credentials using the personal setup link printed by the installer; change them from /setup/.
Forgot credentials: bash ./admreset.sh (interactive reset; prompts preserved; reconnect providers).
Legacy installations: credentials in ACCESS.txt. Do not publish that file.
Claude plugin: app/assets/claude-plugin.zip (generated only with a configured HTTPS URL)
ChatGPT: create a custom MCP connection manually from the web.
Optional command skill: app/assets/prompt-library-skill.zip (instructions only; no connection).
Network examples: docs/server-network.md and docs/server-network.it.md
Run Docker commands from this installation directory:
Start/update: docker compose up -d --build --wait
Status: docker compose ps
Stop: docker compose stop
Data: Docker volume {project}_prompt-library-data
Back up .env, ACCESS.txt and the data volume. Do not use docker compose down -v: it deletes data.
Rerun the downloaded installer with --install-dir {destination} to update.
--bind, --port and --public-url may be changed without replacing credentials or the data volume.
Changing --public-url changes the OAuth issuer: reconnect and authorize clients again.
The installer manages the app container only. Configure DNS, TLS, proxy and routing yourself.
''', True)
    return destination, state


def docker_prefix(allow_install):
    if not shutil.which('docker'):
        if not allow_install:
            raise ValueError('Docker is missing. Rerun with --install-docker to install it on Debian/Ubuntu.')
        prefix = [] if os.geteuid() == 0 else ['sudo']
        subprocess.run(prefix + ['bash', str(ROOT / 'install' / 'docker.sh')], check=True)
    for prefix in ([], ['sudo'] if shutil.which('sudo') else []):
        if subprocess.run(prefix + ['docker', 'info'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            subprocess.run(prefix + ['docker', 'compose', 'version'], check=True)
            return prefix + ['docker']
    raise ValueError('Docker daemon is unavailable. Start Docker and rerun.')


def deploy(destination, state, docker):
    subprocess.run(docker + ['compose', 'config', '--quiet'], cwd=destination, check=True)
    subprocess.run(docker + ['compose', 'up', '-d', '--build', '--wait', '--wait-timeout', '120'], cwd=destination, check=True)
    # Check only the app container. Public DNS, TLS and routing belong to the operator.
    script = "const p=new URL(process.env.PROMPT_LIBRARY_PUBLIC_BASE_URL).pathname.replace(/\\/$/,'');const base='http://127.0.0.1:3001'+p;const h=await fetch(base+'/health');const body=await h.json();const m=await fetch(base+'/mcp');const g=await fetch(base+'/setup/');process.exit(h.ok&&body.status==='ok'&&body.service==='prompt-library'&&body.mode==='server'&&m.status===401&&m.headers.has('www-authenticate')&&g.ok?0:1)"
    subprocess.run(docker + ['compose', 'exec', '-T', 'prompt-library', 'node', '--input-type=module', '-e', script], cwd=destination, check=True)


def main():
    parser = argparse.ArgumentParser(description='Linux Docker-only installer for Prompt Library; network and TLS are configured separately')
    parser.add_argument('--public-url', help='Final HTTPS base URL for OAuth; optional until clients are connected')
    parser.add_argument('--domain', help='Compatibility shortcut for --public-url https://DOMAIN')
    parser.add_argument('--install-dir', default=str(Path.home() / 'prompt-library-server'))
    parser.add_argument('--bind', help='Published host IP (default: 0.0.0.0); localhost, LAN/public IP or 0.0.0.0')
    parser.add_argument('--port', type=int, help='Published host port (default: 3001)')
    parser.add_argument('--lang', choices=['en', 'it'])
    parser.add_argument('--username')
    parser.add_argument('--proxy', choices=['external'], help=argparse.SUPPRESS)
    parser.add_argument('--prepare-only', action='store_true', help='Write configuration without installing Docker or starting services')
    parser.add_argument('--install-docker', action='store_true', help='Install Docker CE on Debian/Ubuntu if absent (uses sudo)')
    parser.add_argument('--yes', action='store_true', help='Use saved settings or defaults without interactive prompts')
    args = parser.parse_args()
    if args.domain and args.public_url:
        parser.error('Use either --public-url or --domain.')
    public_url = args.public_url or (f'https://{args.domain}' if args.domain else None)
    existing_file = Path(args.install_dir).expanduser() / 'installer.json'
    if not existing_file.exists() and not public_url and not args.yes and sys.stdin.isatty():
        public_url = input('Final HTTPS URL (optional; Enter to configure later) / URL HTTPS finale (facoltativo): ').strip() or None
    locale = args.lang
    if not existing_file.exists() and not locale:
        locale = 'it' if os.environ.get('LANG', '').startswith('it') else 'en'
    destination, state = prepare(args.install_dir, public_url, args.bind, args.port, locale, args.username)
    print(f'Prepared / Preparato: {destination}', flush=True)
    if args.prepare_only:
        print('Configuration only; no services started. / Solo configurazione; nessun servizio avviato.')
        return
    allow_install = args.install_docker
    if not shutil.which('docker') and not allow_install and not args.yes and sys.stdin.isatty():
        allow_install = input('Install Docker on this Linux server using sudo? / Installare Docker? [y/N] ').lower() in ('y', 'yes', 's', 'si', 'sì')
    deploy(destination, state, docker_prefix(allow_install))
    print('Docker app verified / Applicazione Docker verificata (health, protected MCP, setup guide).')
    print(f'HTTP backend / Backend HTTP: {backend_url(state)}')
    environment = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines() if line and not line.startswith('#'))
    print(f'Guide / Guida: {setup_url(backend_url(state), environment)}')
    if state['bind'] in ('0.0.0.0', '::'):
        print('SERVER-IP: use a reachable server IP or hostname / usa un IP o nome host raggiungibile del server.')
    environment = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines() if line and not line.startswith('#'))
    if environment.get('PROMPT_LIBRARY_WEB_SETUP') == '1':
        entry = state['publicUrl'] if not state['publicUrlPending'] else backend_url(state)
        print(f'First account setup / Primo account: {setup_url(entry, environment)}')
        print('Choose username and password in the browser. Existing accounts are preserved. / Scegli utente e password nel browser. Gli account esistenti restano invariati.')
    else:
        print(f'Credentials / Credenziali: {destination}/ACCESS.txt')
    print(f'Reset account / Recupero account: cd {destination} && bash ./admreset.sh')
    print('Set --public-url before connecting clients.' if state['publicUrlPending'] else f"Client HTTPS URL / URL HTTPS client: {state['publicUrl']}/mcp")
    print('Configure DNS, HTTPS and routing separately. / Configura DNS, HTTPS e rete separatamente.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f'Installer: {error}', file=sys.stderr)
        sys.exit(1)
