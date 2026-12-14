"""Identifica o cache a partir do conteúdo da aplicação e da lógica offline."""
import hashlib
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'public'
worker = root / 'sw.js'
pattern = r"const VERSION = '[^']+'"
source = re.sub(pattern, "const VERSION = 'dev'", worker.read_text(encoding='utf-8'))
digest = hashlib.sha256(source.encode())
for asset in sorted(root.iterdir()):
    if asset != worker and asset.is_file():
        digest.update(asset.name.encode())
        digest.update(asset.read_bytes())
version = digest.hexdigest()[:16]
worker.write_text(re.sub(pattern, f"const VERSION = '{version}'", source), encoding='utf-8', newline='\n')
print(version)
