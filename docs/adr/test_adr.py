"""Tests for adr.py on a folder with numbered and task records. Run: python3 docs/adr/test_adr.py"""

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "adr.py"


class AdrTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo = Path(folder.name)
        self.adr = self.repo / "docs/adr"
        self.adr.mkdir(parents=True)
        shutil.copy(SCRIPT, self.adr)
        (self.repo / "src").mkdir()
        (self.repo / "src/app.ts").write_text("")
        self.git("init", "-q")
        self.branch("main")
        self.write("0026-apps.md")

    def git(self, *args):
        subprocess.run(["git", "-C", str(self.repo), *args], check=True)

    def branch(self, name):
        self.git("symbolic-ref", "HEAD", f"refs/heads/{name}")

    def run_adr(self, *args, fails=False):
        result = subprocess.run(
            [sys.executable, str(self.adr / "adr.py"), *args], capture_output=True, text=True, cwd=self.repo
        )
        output = result.stdout + result.stderr
        self.assertEqual(result.returncode != 0, fails, output)
        return output

    def new(self, title, *args, fails=False):
        return self.run_adr("new", title, "--new-topics", "api", "--paths", "src/**", *args, fails=fails)

    def write(self, name, extra=""):
        header = f'---\ndate: 2026-01-01\ntopics: ["api"]\npaths: ["src/**"]\n{extra}---\n'
        (self.adr / name).write_text(f"{header}\n# {name}\n")

    def finish(self):
        """Replace the TODOs that new leaves, so check can pass."""
        for path in self.adr.rglob("*.md"):
            path.write_text(path.read_text().replace("TODO:", "Done:"))

    def names(self):
        return sorted(path.relative_to(self.adr).as_posix() for path in self.adr.rglob("*.md"))

    def test_branch_names_a_tasks_records(self):
        self.branch("orbit/t48-do-and-log-a-workout")
        for title in ("5 sets", "Second", "Third"):
            self.new(title)
        self.assertEqual(self.names(), ["0026-apps.md", "T48-5-sets.md", "T48b-second.md", "T48c-third.md"])

    def test_task_option_works_on_any_branch_and_wins(self):
        self.new("On main", "--task", "t48")
        self.branch("orbit/t9-other")
        self.new("Elsewhere", "--task", "T48")
        self.assertEqual(self.names(), ["0026-apps.md", "T48-on-main.md", "T48b-elsewhere.md"])

    def test_without_a_task_only_number_creates_a_record(self):
        for branch in ("main", "orbit/title-case"):
            self.branch(branch)
            output = self.new("No task", fails=True)
            self.assertIn("--task", output)
            self.assertIn("--number", output)
        self.assertEqual(self.names(), ["0026-apps.md"])
        self.write("T48-workouts.md")
        self.new("Numbered", "--number")
        self.assertIn("0027-numbered.md", self.names())

    def test_each_kind_supersedes_and_amends_the_other(self):
        self.write("0027-sets.md")
        self.write("T48-workouts.md")
        self.write("T48b-offline.md")
        (self.repo / "README.md").write_text("[a](docs/adr/0026-apps.md) [b](docs/adr/T48-workouts.md)\n")
        self.new("Task replaces number", "--task", "T50", "--supersedes", "0026")
        self.new("Task amends number", "--task", "T51", "--amends", "27")
        self.new("Number replaces task", "--number", "--supersedes", "t48")
        self.new("Number amends task", "--number", "--amends", "T48B")
        self.finish()
        self.run_adr("check")

        names = self.names()
        self.assertIn("superseded/0026-apps.md", names)
        self.assertIn("superseded/T48-workouts.md", names)
        self.assertEqual(
            (self.repo / "README.md").read_text(),
            "[a](docs/adr/superseded/0026-apps.md) [b](docs/adr/superseded/T48-workouts.md)\n",
        )
        self.assertIn("superseded_by: [T50]", (self.adr / "superseded/0026-apps.md").read_text())
        self.assertIn("superseded_by: [28]", (self.adr / "superseded/T48-workouts.md").read_text())
        self.assertIn("amended_by: [T51]", (self.adr / "0027-sets.md").read_text())
        self.assertIn("amended_by: [29]", (self.adr / "T48b-offline.md").read_text())

        found = self.run_adr("find", "src/app.ts")
        self.assertIn("changes part of T48b", found)
        self.assertIn("changed in part by T51", found)
        self.assertNotIn("superseded/", found)
        for reference in ("26", "0026", "T50", "t50"):
            history = self.run_adr("history", reference)
            self.assertIn("superseded by T50", history)
        self.assertIn("superseded by 0028", self.run_adr("history", "t48"))
        self.assertIn("changed in part by 0029", self.run_adr("history", "T48B"))

    def test_frontmatter_links_either_kind_and_sync_fills_in_the_rest(self):
        self.write("T48-workouts.md", "supersedes: [0026]\n")
        self.write("0027-sets.md", "amends: [t48]\n")
        self.assertIn("run sync", self.run_adr("check", fails=True))
        self.run_adr("sync")
        self.run_adr("check")
        self.assertIn("superseded_by: [T48]", (self.adr / "superseded/0026-apps.md").read_text())
        self.assertIn("amended_by: [27]", (self.adr / "T48-workouts.md").read_text())

    def test_renumber_fixes_a_clash_of_either_kind(self):
        self.write("0026-clash.md")
        self.write("T48-workouts.md")
        self.write("T48-clash.md")
        self.write("T48b-offline.md")
        (self.repo / "README.md").write_text(
            "[ADR 0026](docs/adr/0026-clash.md) [T48](docs/adr/T48-clash.md)\n"
        )
        output = self.run_adr("check", fails=True)
        self.assertIn("0026 is also", output)
        self.assertIn("T48 is also", output)
        self.assertIn("Run renumber", output)
        self.run_adr("renumber", "docs/adr/0026-clash.md")
        self.run_adr("renumber", "docs/adr/T48-clash.md")
        self.run_adr("check")
        self.assertEqual(
            self.names(),
            ["0026-apps.md", "0027-clash.md", "T48-workouts.md", "T48b-offline.md", "T48c-clash.md"],
        )
        self.assertEqual(
            (self.repo / "README.md").read_text(),
            "[ADR 0027](docs/adr/0027-clash.md) [T48c](docs/adr/T48c-clash.md)\n",
        )


if __name__ == "__main__":
    unittest.main()
