import importlib.util
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('public_build', ROOT / 'tools/build_public_site.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

class PublicPdfCataloguesTest(unittest.TestCase):
    def test_only_runtime_catalogues_are_public(self):
        for path in build.PUBLIC_PDF_CATALOGUES:
            self.assertTrue(build.should_copy(path))
            data = json.loads((ROOT / path).read_text())
            collection = 'documents' if path.endswith('/archive-index.json') else 'subjects'
            self.assertIsInstance(data[collection], list)
        self.assertFalse(build.should_copy('docs/internal.json'))
        self.assertFalse(build.should_copy('docs/pdf-archive/manifests/internal.json'))

    def test_hidden_public_assets_are_strictly_allowlisted(self):
        self.assertTrue(build.should_copy('.well-known/assetlinks.json'))
        self.assertTrue(build.should_copy('.nojekyll'))
        for path in ('.env', '.git/config', '.well-known/secret.json', '.jules/private.json', 'assets/.cache/private.json'):
            self.assertFalse(build.should_copy(path), path)
        links = json.loads((ROOT / '.well-known/assetlinks.json').read_text())
        self.assertEqual(links[0]['target']['package_name'], 'org.diplomanotes.polytechnicstudyhub')
        # Exact fingerprint independently verified against the public v4.0.15
        # APK whose SHA-256 matches downloads/app-update.json.
        self.assertEqual(links[0]['target']['sha256_cert_fingerprints'], [
            'A7:5F:9C:96:08:63:7A:DB:FA:0E:BF:E9:22:29:E5:33:68:47:1E:EB:6A:54:BB:6A:F5:31:AC:A6:46:9C:C5:94',
        ])

    def test_both_pages_uploads_preserve_the_allowlisted_well_known_file(self):
        for name in ('deploy-github-pages.yml', 'github-pages-production-diagnostic.yml'):
            text = (ROOT / '.github/workflows' / name).read_text()
            upload = text.split('actions/upload-pages-artifact@', 1)[1].split('\n\n', 1)[0]
            self.assertIn('include-hidden-files: true', upload, name)

    def test_build_copies_catalogues_and_fails_when_one_is_missing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for name in build.REQUIRED:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('{}' if name.endswith('.json') else '<html><head></head></html>')
            hidden_private = root / '.well-known/private.json'
            hidden_private.write_text('{}')
            restore = types.SimpleNamespace(restore=lambda *args: 0)
            with patch.object(build, 'ROOT', root), patch.object(build, 'tracked_files', return_value=list(build.REQUIRED) + ['.well-known/private.json']), patch.dict(sys.modules, restore_archived_pdfs=restore):
                target = root / '_site'
                build.build(target, optimize=False)
                for name in build.PUBLIC_PDF_CATALOGUES:
                    self.assertTrue((target / name).is_file())
                self.assertTrue((target / '.well-known/assetlinks.json').is_file())
                self.assertTrue((target / '.nojekyll').is_file())
                self.assertFalse((target / '.well-known/private.json').exists())
                (root / 'docs/pdf-archive/manifests/notes-2026.json').unlink()
                with self.assertRaises(FileNotFoundError):
                    build.build(target, optimize=False)

if __name__ == '__main__':
    unittest.main()
