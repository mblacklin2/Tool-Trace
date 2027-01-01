import sys
def patch(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            raise SystemExit(f'PATCH FAIL ({n} matches) in {path}:\n{old[:200]}')
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print('patched', path, len(pairs))

if __name__ == '__main__':
    # usage: patch.py FILE OLD NEW   (exactly one match required, else exit 1)
    if len(sys.argv) != 4:
        raise SystemExit('usage: patch.py FILE OLD NEW')
    patch(sys.argv[1], [(sys.argv[2], sys.argv[3])])
