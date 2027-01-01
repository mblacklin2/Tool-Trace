"""Stamp a release version onto every local script, stylesheet and worker URL so browsers
never mix files from two releases (GitHub Pages caches files for ~10 minutes).
Usage: python3 tools/stamp.py [version]   (default: current git short hash + '-dev' if dirty)"""
import re, subprocess, sys, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v = sys.argv[1] if len(sys.argv) > 1 else subprocess.check_output(['git', 'rev-parse', '--short', 'HEAD'], cwd=root, text=True).strip()
p = os.path.join(root, 'index.html')
s = open(p).read()
s = re.sub(r'(href="css/app\.css)(\?v=[^"]*)?"', r'\1?v=' + v + '"', s)
s = re.sub(r'(src="js/[a-z-]+\.js)(\?v=[^"]*)?"', r'\1?v=' + v + '"', s)
s = re.sub(r"window\.TT_VERSION = '[^']*'", "window.TT_VERSION = '" + v + "'", s)
open(p, 'w').write(s)
print('stamped', v)
