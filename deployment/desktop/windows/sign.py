import os
import re
import subprocess
import sys
from pathlib import Path


def windows_path(path):
    if os.name == 'nt':
        return str(path)
    return subprocess.check_output(['wslpath', '-w', str(path)], text=True).strip()


def sign(path):
    thumbprint = os.environ.get('OVERDOT_WINDOWS_CERT_SHA1', '')
    if not re.fullmatch('[a-fA-F0-9]{40}', thumbprint):
        raise ValueError('Set OVERDOT_WINDOWS_CERT_SHA1 to the certificate thumbprint in the Windows personal store')
    tool = os.environ.get('OVERDOT_SIGNTOOL', 'signtool.exe')
    file = windows_path(path.resolve(strict=True))
    subprocess.run([tool, 'sign', '/sha1', thumbprint, '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com',
                    '/td', 'SHA256', '/d', 'Overdot Community', file], check=True)
    subprocess.run([tool, 'verify', '/pa', '/all', '/tw', file], check=True)


if __name__ == '__main__':
    sign(Path(sys.argv[1]))
