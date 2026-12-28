import importlib.util
import json
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('installer', ROOT / 'install/server.py')
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class ServerInstallerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='plib-server-test-')
        self.addCleanup(self.tmp.cleanup)
        self.directory = Path(self.tmp.name) / 'deployment'

    def test_preserves_credentials_and_data_across_network_changes(self):
        destination, state = installer.prepare(self.directory, 'https://prompts.example.com', locale='it')
        env = (destination / '.env').read_bytes()
        access = (destination / 'ACCESS.txt').read_bytes()
        self.assertEqual(stat.S_IMODE((destination / '.env').stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(destination.stat().st_mode), 0o700)
        values = dict(line.split('=', 1) for line in env.decode().splitlines())
        self.assertNotIn('PROMPT_LIBRARY_OAUTH_ENCRYPTION_KEY', values)
        self.assertEqual(values['PROMPT_LIBRARY_WEB_SETUP'], '1')
        self.assertGreaterEqual(len(values['PROMPT_LIBRARY_SETUP_TOKEN']), 32)
        self.assertIn('#setup=' + values['PROMPT_LIBRARY_SETUP_TOKEN'], access.decode())
        self.assertNotIn(values['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD'], access.decode())
        sentinel = destination / 'data-sentinel'
        sentinel.write_text('saved prompts')
        installer.prepare(self.directory)
        self.assertEqual((destination / '.env').read_bytes(), env)
        self.assertEqual((destination / 'ACCESS.txt').read_bytes(), access)
        _, changed = installer.prepare(self.directory, 'https://other.example.com/library', bind='192.0.2.10', port=43219)
        updated = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines())
        for key in ('PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD', 'PROMPT_LIBRARY_SETUP_TOKEN'):
            self.assertEqual(values[key], updated[key])
        self.assertEqual(updated['PROMPT_LIBRARY_PUBLIC_BASE_URL'], 'https://other.example.com/library')
        self.assertEqual(sentinel.read_text(), 'saved prompts')
        self.assertEqual(changed['project'], state['project'])
        compose = (destination / 'compose.yaml').read_text()
        self.assertIn('192.0.2.10:43219:3001', compose)
        self.assertNotIn('caddy', compose)
        self.assertFalse((destination / 'Caddyfile').exists())
        self.assertIn('/library/setup/', (destination / 'README.txt').read_text())

    def test_preserves_legacy_encryption_key_without_requiring_it(self):
        destination, _ = installer.prepare(self.directory)
        environment = destination / '.env'
        legacy_key = 'legacy-test-value'
        environment.write_text(environment.read_text() + f'PROMPT_LIBRARY_OAUTH_ENCRYPTION_KEY={legacy_key}\n')
        installer.prepare(self.directory)
        values = dict(line.split('=', 1) for line in environment.read_text().splitlines())
        self.assertEqual(values['PROMPT_LIBRARY_OAUTH_ENCRYPTION_KEY'], legacy_key)

    def test_claude_plugin_bundles_skill_and_configured_url_without_secrets(self):
        destination, _ = installer.prepare(self.directory)
        archive_path = destination / 'app/assets/claude-plugin.zip'
        self.assertFalse(archive_path.exists())
        for base in ['https://prompts.example.com', 'https://other.example.com/library']:
            installer.prepare(self.directory, base)
            with zipfile.ZipFile(archive_path) as archive:
                self.assertEqual(set(archive.namelist()), {'.claude-plugin/plugin.json', '.mcp.json',
                    'skills/plib/SKILL.md', 'README.md', 'LICENSE'})
                manifest = json.loads(archive.read('.claude-plugin/plugin.json'))
                self.assertEqual(manifest['version'], json.loads((ROOT / 'package.json').read_text())['version'])
                self.assertEqual(json.loads(archive.read('.mcp.json'))['mcpServers']['prompt-library']['url'], base + '/mcp')
                self.assertIn('bare `plib`', archive.read('skills/plib/SKILL.md').decode())
                contents = b''.join(archive.read(name) for name in archive.namelist()).decode()
                env = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines())
                for name in ['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD', 'PROMPT_LIBRARY_SETUP_TOKEN']:
                    self.assertNotIn(env[name], contents)

    def test_chatgpt_skill_and_personal_lan_link(self):
        destination, state = installer.prepare(self.directory, 'https://prompts.example.com/library')
        env = dict(line.split('=', 1) for line in (destination / '.env').read_text().splitlines())
        self.assertEqual(installer.setup_url(installer.backend_url(state), env),
                         'http://SERVER-IP:3001/library/setup/#setup=' + env['PROMPT_LIBRARY_SETUP_TOKEN'])
        self.assertTrue((destination / 'admreset.sh').stat().st_mode & stat.S_IXUSR)
        self.assertFalse((destination / 'app/assets/chatgpt-plugin.zip').exists())
        with zipfile.ZipFile(destination / 'app/assets/prompt-library-skill.zip') as archive:
            self.assertEqual(archive.namelist(), ['prompt-library/SKILL.md'])
            self.assertEqual(archive.read('prompt-library/SKILL.md'), (ROOT / 'skills/prompt-library/SKILL.md').read_bytes())
            self.assertNotIn(state['publicUrl'].encode(), archive.read('prompt-library/SKILL.md'))
        self.assertEqual((destination / 'app/assets/prompt-library-SKILL.md').read_bytes(),
                         (ROOT / 'skills/prompt-library/SKILL.md').read_bytes())
        # Updating must not carry an obsolete server-specific ChatGPT plugin forward.
        (destination / 'app/assets/chatgpt-plugin.zip').write_bytes(b'old plugin')
        installer.prepare(self.directory)
        self.assertFalse((destination / 'app/assets/chatgpt-plugin.zip').exists())

    def test_legacy_password_configuration_is_preserved(self):
        destination, _ = installer.prepare(self.directory)
        environment = destination / '.env'
        original = dict(line.split('=', 1) for line in environment.read_text().splitlines())
        original.pop('PROMPT_LIBRARY_WEB_SETUP')
        original.pop('PROMPT_LIBRARY_SETUP_TOKEN')
        environment.write_text(''.join(f'{key}={value}\n' for key, value in original.items()))
        installer.prepare(self.directory)
        updated = dict(line.split('=', 1) for line in environment.read_text().splitlines())
        self.assertNotIn('PROMPT_LIBRARY_WEB_SETUP', updated)
        self.assertEqual(updated['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD'], original['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD'])
        self.assertIn('Password: ' + original['PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD'], (destination / 'ACCESS.txt').read_text())

    def test_existing_directory_and_lost_secret_are_not_overwritten(self):
        self.directory.mkdir()
        existing = self.directory / 'user-file'
        existing.write_text('preserve')
        with self.assertRaisesRegex(ValueError, 'empty directory'):
            installer.prepare(self.directory)
        self.assertEqual(existing.read_text(), 'preserve')
        existing.unlink()
        installer.prepare(self.directory)
        (self.directory / '.env').unlink()
        with self.assertRaisesRegex(ValueError, 'missing'):
            installer.prepare(self.directory)
        self.assertFalse((self.directory / '.env').exists())

    def test_no_domain_required_and_ipv6_and_url_validation(self):
        destination, state = installer.prepare(self.directory)
        self.assertTrue(state['publicUrlPending'])
        self.assertEqual(installer.backend_url(state), 'http://SERVER-IP:3001')
        self.assertIn('0.0.0.0:3001:3001', (destination / 'compose.yaml').read_text())
        _, state = installer.prepare(self.directory, 'https://[2001:db8::10]:8443/library', bind='::1')
        self.assertEqual(installer.backend_url(state), 'http://[::1]:3001/library')
        self.assertIn('[::1]:3001:3001', (destination / 'compose.yaml').read_text())
        for value in ['http://example.com', 'https://bad\n.example', 'https://example.com?q=x', 'https://user:pass@example.com', 'https://a..example.com', 'https://example.com/../other', 'https://example.com//other', 'https://example.com:70000']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                installer.validate_public_url(value)
        for value in ['prompts.example.com', '192.0.2.1:3001', '0.0.0.0\nports:', 'fe80::1%interface']:
            with self.assertRaises(ValueError):
                installer.validate_bind(value)
        self.assertEqual(installer.validate_bind('localhost'), '127.0.0.1')
        self.assertEqual(installer.validate_public_url('https://192.0.2.1'), 'https://192.0.2.1')

    def test_legacy_proxy_migration_is_explicit(self):
        destination, state = installer.prepare(self.directory, 'https://prompts.example.com')
        original = (destination / '.env').read_bytes()
        state.update(domain='prompts.example.com', proxy='caddy')
        (destination / 'installer.json').write_text(json.dumps(state))
        with self.assertRaisesRegex(ValueError, 'includes Caddy'):
            installer.prepare(self.directory)
        self.assertEqual((destination / '.env').read_bytes(), original)
        state['proxy'] = 'external'
        state.pop('publicUrl')
        (destination / 'installer.json').write_text(json.dumps(state))
        _, migrated = installer.prepare(self.directory)
        self.assertEqual(migrated['publicUrl'], 'https://prompts.example.com')
        self.assertEqual(migrated['project'], state['project'])

    def test_deploy_checks_only_the_container(self):
        destination, state = installer.prepare(self.directory, 'https://not-resolved.example.invalid/library')
        with patch.object(installer.subprocess, 'run') as run:
            installer.deploy(destination, state, ['docker'])
        self.assertEqual(run.call_count, 3)
        self.assertIn('--wait', run.call_args_list[1].args[0])
        probe = run.call_args_list[2].args[0][-1]
        self.assertIn('http://127.0.0.1:3001', probe)
        self.assertIn("'/setup/'", probe)
        self.assertIn('m.status===401', probe)
        self.assertNotIn('not-resolved.example.invalid', probe)

    def test_server_archive_is_complete_and_executable(self):
        version = json.loads((ROOT / 'package.json').read_text())['version']
        with zipfile.ZipFile(ROOT / f'dist/prompt-library-server-{version}.zip') as archive:
            prefix = 'prompt-library-server/'
            self.assertFalse(any('.DS_Store' in name or '__pycache__' in name for name in archive.namelist()))
            self.assertIn(prefix + 'src/setup.ts', archive.namelist())
            self.assertIn(prefix + 'docs/server-network.it.md', archive.namelist())
            self.assertNotIn(prefix + '.env', archive.namelist())
            mode = archive.getinfo(prefix + 'install-server.sh').external_attr >> 16
            self.assertTrue(mode & stat.S_IXUSR)
            archive.extractall(Path(self.tmp.name) / 'source')
        source = Path(self.tmp.name) / 'source' / 'prompt-library-server'
        installer.prepare(self.directory, source=source)
        self.assertTrue((self.directory / 'app/src/storage.ts').exists())
        subprocess.run(['node', 'scripts/sync-version.mjs', '--check'],
                       cwd=self.directory / 'app', check=True, capture_output=True)
        self.assertTrue((self.directory / 'docs/server-network.it.md').exists())


if __name__ == '__main__':
    unittest.main()
