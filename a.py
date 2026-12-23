# Bước 1: tạo cặp khoá ngay trên máy Colab, chỉ in ra khoá công khai
import os,subprocess
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
from cryptography.hazmat.primitives import serialization as s
if not os.path.exists('/content/k'):
    k=X25519PrivateKey.generate(); open('/content/k','wb').write(k.private_bytes(s.Encoding.Raw,s.PrivateFormat.Raw,s.NoEncryption()))
k=X25519PrivateKey.from_private_bytes(open('/content/k','rb').read()); b=k.public_key().public_bytes(s.Encoding.Raw,s.PublicFormat.Raw)
print('CONG KHAI',' '.join(str(x) for x in b)); print(subprocess.run('nvidia-smi --query-gpu=name,memory.total --format=csv,noheader; nproc; free -g | head -2 | tail -1; df -h /content | tail -1',shell=True,capture_output=True,text=True).stdout)
