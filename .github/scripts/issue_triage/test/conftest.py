"""Pytest bootstrap: make the sibling issue_triage/*.py modules importable.

The scripts (flags.py, gather.py, judge.py, render.py, publish.py) live one
directory up from this test/ folder and are plain top-level modules, not an
installed package. Adding that directory to sys.path lets tests do
`from flags import ...` without needing a setup.py or src layout.
"""

import os
import sys

PACKAGE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PACKAGE_DIR not in sys.path:
    sys.path.insert(0, PACKAGE_DIR)
