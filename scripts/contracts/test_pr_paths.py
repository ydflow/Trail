import unittest

from pr_paths import classify


class PullRequestPaths(unittest.TestCase):
    def test_only_repository_documentation_skips_desktop(self):
        self.assertEqual(classify(b"README.md\0docs/chart.png\0artifacts/run.csv\0"),
                         dict(memory=False, windows=False, docs_only=True))
        self.assertFalse(classify(b"docs/chart.png\0packages/ui/theme.ts\0")["docs_only"])

    def test_packaged_markdown_runs_windows_checks(self):
        for path in (b"skills/longbridge/SKILL.md", b"skills/pkg/references/exam\nple.md",
                     b"docs/releases/windows-archive.md", b"scripts/package-windows.cjs"):
            with self.subTest(path=path):
                self.assertEqual(classify(b"README.md\0" + path + b"\0"),
                                 dict(memory=False, windows=True, docs_only=False))

    def test_service_and_windows_are_independent(self):
        for path in (b"scripts/milvus-memory/server.py", b"apps/electron/src/main/mem0-memory.ts",
                     b"start-trail.cmd"):
            self.assertEqual(classify(path), dict(memory=True, windows=False, docs_only=False))
            self.assertEqual(classify(path + b"\0skills/index.json\0"),
                             dict(memory=True, windows=True, docs_only=False))
        self.assertFalse(classify(b"notes\nstart-trail.cmd")["memory"])
