# Bước 2: tải gói ảnh đã mã hoá, mở bằng khoá riêng của máy này, rồi dạy
import os,subprocess,sys,tarfile,io,urllib.request,time
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey,X25519PublicKey
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
G=sys.argv[1]; lay=lambda f:urllib.request.urlopen(G+'/'+f+'?t='+str(time.time())).read(); D='/content/d'; os.makedirs(D,exist_ok=True)
if not os.path.exists(D+'/muc.json'):
    q=lay('khoa.bin'); k=X25519PrivateKey.from_private_bytes(open('/content/k','rb').read()); z=k.exchange(X25519PublicKey.from_public_bytes(q[:32])); w=HKDF(hashes.SHA256(),32,None,b'toty').derive(z); K=AESGCM(w).decrypt(q[32:44],q[44:],None); g=AESGCM(K); n=int(lay('so.txt')); buf=io.BytesIO()
    for i in range(n): b=lay(f'g{i}'); buf.write(g.decrypt(b[:12],b[12:],str(i).encode())); print('gói',i+1,'/',n,len(b)//10**6,'MB',flush=True)
    buf.seek(0); tarfile.open(fileobj=buf).extractall(D)
open(D+'/day.py','wb').write(lay('day.py')); subprocess.run([sys.executable,'-m','pip','-q','install','timm==1.0.32'],check=False)
sys.stdout.flush(); sys.exit(subprocess.run([sys.executable,'-u',D+'/day.py',D]+sys.argv[2:]).returncode)
