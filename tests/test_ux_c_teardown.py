"""Run the adjacent portable fixture instrument with plain pytest; no conftest."""
import subprocess
from pathlib import Path


def test_fixture_browser_lifetime():
    """Every admitted tree/profile ends with its owner, including hard death."""
    result = subprocess.run(
        ["node", "--test", "--test-isolation=none", str(Path(__file__).with_name("ux-c-teardown.test.mjs"))],
        capture_output=True, text=True, timeout=250,
    )
    assert result.returncode == 0, result.stdout + result.stderr
