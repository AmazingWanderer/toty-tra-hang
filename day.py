# Dạy mô hình nhận hàng TOTY trên GPU: toàn bộ TinyViT-11M, ảnh biến đổi ngay trên GPU (cả nguyên món lẫn vài mảnh).
import torch,torch.nn as nn,torch.nn.functional as F,numpy as np,json,time,math,sys,copy,cv2,os
from concurrent.futures import ThreadPoolExecutor
D=sys.argv[1]; PHUT=float(sys.argv[2]) if len(sys.argv)>2 else 65; THU=os.environ.get('THU'); dev='cuda' if torch.cuda.is_available() else 'cpu'; S=int(os.environ.get('CO','384')); N=224; torch.manual_seed(0)
torch.backends.cudnn.benchmark=True
J=json.load(open(D+'/muc.json')); buf=np.fromfile(D+'/anh.bin',np.uint8); L=J['anh']; n=len(L); C=J['ma']; y=torch.tensor([a['y'] for a in L]); thi=np.array([a['thi'] for a in L]); t0=time.time()
P=torch.zeros((n,4,S,S),dtype=torch.uint8)
def giai(i):
    a=L[i]; m=cv2.imdecode(buf[a['o']:a['o']+a['n']],cv2.IMREAD_UNCHANGED); m=np.dstack([m,np.full(m.shape[:2],255,np.uint8)]) if m.shape[2]==3 else m; h,w=m.shape[:2]; k=S/max(h,w)
    if abs(k-1)>.01: m=cv2.resize(m,(max(1,round(w*k)),max(1,round(h*k))),interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_LINEAR); h,w=m.shape[:2]
    h,w=min(h,S),min(w,S); yy,xx=(S-h)//2,(S-w)//2; P[i,:3,yy:yy+h,xx:xx+w]=torch.from_numpy(m[:h,:w,2::-1].copy()).permute(2,0,1); P[i,3,yy:yy+h,xx:xx+w]=torch.from_numpy(m[:h,:w,3].copy())
with ThreadPoolExecutor(4) as X: list(X.map(giai,range(n)))
nb=np.fromfile(D+'/nen.bin',np.uint8); B=torch.zeros((len(J['nen']),3,256,256),dtype=torch.uint8)
for i,(o,k) in enumerate(J['nen']): B[i]=torch.from_numpy(cv2.imdecode(nb[o:o+k],1)[...,::-1].copy()).permute(2,0,1)
B=B.to(dev); print('ảnh',n,'mã',len(C),'nền',len(B),'| để riêng thi',int(thi.sum()),'| giải nén',round(time.time()-t0),'s',dev,torch.cuda.get_device_name(0) if dev=='cuda' else '',flush=True)
MEAN=torch.tensor([.485,.456,.406],device=dev).view(1,3,1,1); STD=torch.tensor([.229,.224,.225],device=dev).view(1,3,1,1); U=lambda b,a=0.,c=1.: torch.rand(b,device=dev)*(c-a)+a
LOW=64; gy,gx=torch.meshgrid(torch.linspace(-1,1,LOW,device=dev),torch.linspace(-1,1,LOW,device=dev),indexing='ij'); XY=torch.stack([gx,gy],-1).view(1,-1,2); VIEN=((gx.abs()>.9)|(gy.abs()>.9)).float().view(1,-1)
R2=int(os.environ.get('R2','384')); oy,ox=torch.meshgrid((torch.arange(R2,device=dev)+.5)/R2*2-1,(torch.arange(R2,device=dev)+.5)/R2*2-1,indexing='ij'); OXY=torch.stack([ox,oy],-1); ln2=(torch.arange(N,device=dev)+.5)/N*2-1; OX2=torch.stack(torch.meshgrid(ln2,ln2,indexing='xy'),-1)
@torch.no_grad()
def chia(low,K=12):
    """chia mỗi món thành K vùng theo màu + vị trí -> nhãn (b,LOW²), hạt (vị trí)"""
    b=len(low); al=(low[:,3].flatten(1)>.35).float(); idx=torch.multinomial(al+1e-7,K); rgb=low[:,:3].flatten(2).transpose(1,2); wc=U(b,0,2.6)*(U(b)<.62); ws=U(b,1,2.5); nz=F.interpolate(torch.randn(b,2,7,7,device=dev),size=(LOW,LOW),mode='bicubic',align_corners=True).flatten(2).transpose(1,2)*U(b,0,.09).view(-1,1,1)
    f=torch.cat([rgb*wc.view(-1,1,1),(XY+nz)*ws.view(-1,1,1)],-1); g=f.gather(1,idx[...,None].expand(-1,-1,5)); d=torch.cdist(f,g); lab=d.argmin(-1); xy=XY.expand(b,-1,-1).gather(1,idx[...,None].expand(-1,-1,2)); dt=torch.zeros(b,K,device=dev).scatter_add_(1,lab,al)
    vien=al*VIEN; cv=vien.sum(1,keepdim=True); mc=(rgb*vien[...,None]).sum(1)/cv.clamp(min=1); noi=torch.where(cv>40,((rgb-mc[:,None]).abs().mean(-1)>.07).float(),torch.ones_like(al)); du=torch.zeros(b,K,device=dev).scatter_add_(1,lab,al*(noi+.02)); return al,lab,xy,dt,du
@torch.no_grad()
def manh(al,lab,xy,dt,du,lo,hi):
    """chọn một nhóm vùng kề nhau chiếm lo..hi diện tích -> mặt nạ (b,1,LOW,LOW), tâm, bán kính"""
    b,K=dt.shape; a=torch.multinomial(du+1e-6,1);      # mảnh bắt đầu từ chỗ có hình, không phải nền ảnh
    d=(xy-xy.gather(1,a[...,None].expand(-1,-1,2))).norm(dim=-1); o=d.argsort(1); s=dt.gather(1,o); c=s.cumsum(1)-s; dich=al.sum(1,keepdim=True)*(torch.rand(b,1,device=dev)*(hi-lo)+lo); chon=torch.zeros(b,K,dtype=torch.bool,device=dev).scatter(1,o,c<dich); m=(chon.gather(1,lab)&(al>0)).float(); w=m.sum(1).clamp(min=1); tam=(XY*m[...,None]).sum(1)/w[:,None]; r=((XY-tam[:,None]).norm(dim=-1)*m).amax(1).clamp(min=.06); return m.view(b,1,LOW,LOW),tam,r
def nho(x,g): return F.grid_sample(x,g,mode='bilinear',padding_mode='zeros',align_corners=False)
def nhoe(x,s):
    """làm nhoè Gauss, mỗi ảnh một mức"""
    b=len(x); k=torch.arange(-4,5,device=x.device).float(); w=torch.exp(-.5*(k[None]/s.clamp(min=.05)[:,None])**2); w=w/w.sum(1,keepdim=True); c=x.shape[1]; x=x.reshape(1,b*c,*x.shape[2:]); w=w.repeat_interleave(c,0); x=F.conv2d(F.pad(x,(4,4,0,0),mode='replicate'),w.view(b*c,1,1,9),groups=b*c); x=F.conv2d(F.pad(x,(0,0,4,4),mode='replicate'),w.view(b*c,1,9,1),groups=b*c); return x.view(b,c,*x.shape[2:])
@torch.no_grad()
def nen(b,other):
    i=torch.randint(0,len(B),(b,),device=dev); x=B[i].float()/255; s=U(b,.2,1.); cx,cy=(1-s)*U(b,-1,1),(1-s)*U(b,-1,1); fl=(U(b)<.5).float()*2-1; g=OXY[None]*s.view(-1,1,1,1)*torch.stack([fl,torch.ones_like(fl)],-1).view(-1,1,1,2)+torch.stack([cx,cy],-1).view(-1,1,1,2); x=F.grid_sample(x,g[:,::4,::4],mode='bilinear',padding_mode='reflection',align_corners=False); x=nhoe(x,U(b,0,2.6)*(U(b)<.65))
    k=U(b).view(-1,1,1,1); tr=torch.where(U(b)<.6,U(b,.85,1.),U(b,0,.7)).view(-1,1,1,1).expand(-1,3,R2//4,R2//4); mau=(U((b,3),.1,1.)).view(-1,3,1,1)+F.interpolate(torch.randn(b,1,9,9,device=dev),size=(R2//4,R2//4),mode='bicubic',align_corners=True)*.06+F.interpolate(torch.randn(b,1,40,40,device=dev),size=(R2//4,R2//4),mode='bilinear',align_corners=True)*.03; kh=F.interpolate(other,size=(R2//4,R2//4),mode='bilinear',align_corners=False)
    x=torch.where(k<.56,x,torch.where(k<.72,mau,torch.where(k<.88,tr,nhoe(kh,torch.full((b,),2.2,device=dev))*.8))); return F.interpolate(x,size=(R2,R2),mode='bilinear',align_corners=False).clamp(0,1)
@torch.no_grad()
def tao(p,kieu):
    """p: uint8 (b,4,S,S); kieu: 0 = nguyên món, 1..4 = số mảnh -> (b,3,224,224) đã chuẩn hoá"""
    b=len(p); x=p.to(dev,non_blocking=True).float()/255; kieu=kieu.to(dev); a=x[:,3:4]; trang=x[:,:3]*a+1-a; X=torch.cat([x[:,:3]*a,a],1); out=nen(b,trang.roll(1,0)); ph=torch.zeros(b,1,R2,R2,device=dev); low=F.interpolate(x,size=(LOW,LOW),mode='area'); al,lab,xy,dt,du=chia(low)
    ys=al.view(b,LOW,LOW); cot=(ys.amax(1)>0).float(); hng=(ys.amax(2)>0).float(); ln=torch.linspace(-1,1,LOW,device=dev); bx=lambda q:(torch.where(q>0,ln,torch.full_like(ln,9.)).amin(1),torch.where(q>0,ln,torch.full_like(ln,-9.)).amax(1)); x0,x1=bx(cot); y0,y1=bx(hng); tam0=torch.stack([(x0+x1)/2,(y0+y1)/2],-1); r0=torch.maximum(x1-x0,y1-y0).clamp(min=.2)/2
    ng=(kieu==0); O=torch.tensor([[[0,0]]*4,[[-.5,0],[.5,0],[0,0],[0,0]],[[-.5,-.45],[.5,-.45],[0,.5],[0,0]],[[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]]],device=dev,dtype=torch.float32)
    b0=b
    for j in range(4):
        ix=torch.arange(b0,device=dev) if j==0 else torch.nonzero(kieu>j)[:,0]          # mảnh thứ 2 trở đi: chỉ tính cho khung có nhiều mảnh
        b=len(ix)
        if b==0: break
        kj,nj=kieu[ix],ng[ix]; v4=nj.view(-1,1,1,1); m,tam,r=manh(al[ix],lab[ix],xy[ix],dt[ix],du[ix],.07,torch.where(kj<=2,.5,.32).view(-1,1)); M=torch.where(v4,torch.ones_like(m),m)
        tam=torch.where(nj[:,None],tam0[ix],tam); r=torch.where(nj,r0[ix],r); co=torch.where(nj,torch.where(U(b)<.8,U(b,.62,1.12),U(b,.42,.7)),torch.where(kj==1,U(b,.55,1.),torch.where(kj==2,U(b,.42,.62),U(b,.34,.5)))); s=co/r
        g=torch.where(nj&(U(b)<.88),torch.randn(b,device=dev)*.16,torch.where(U(b)<.8,U(b,-math.pi,math.pi),torch.randn(b,device=dev)*.3)); t=torch.randn(b,2,device=dev)*.1+torch.where(nj[:,None],torch.zeros(b,2,device=dev),O[(kj-1).clamp(min=0),j]); ax,ay=torch.randn(b,device=dev)*.33,torch.randn(b,device=dev)*.33
        q=OXY[None]-t.view(b,1,1,2); den=1+(q[...,0]*torch.sin(ay).view(-1,1,1)+q[...,1]*torch.sin(ax).view(-1,1,1))*.3; q=q/den[...,None]; cg,sg=torch.cos(g).view(-1,1,1),torch.sin(g).view(-1,1,1); u=(q[...,0]*cg+q[...,1]*sg)/torch.cos(ay).clamp(min=.5).view(-1,1,1); v=(-q[...,0]*sg+q[...,1]*cg)/torch.cos(ax).clamp(min=.5).view(-1,1,1); G=torch.stack([u,v],-1)/s.view(-1,1,1,1)+tam.view(-1,1,1,2)
        w=nho(X[ix] if j else X,G); mk=torch.where(v4,torch.ones_like(w[:,:1]),((nho(M,G)-.5)*3+.5).clamp(0,1)); w=w*mk; o_=out[ix] if j else out
        sh=F.interpolate(F.avg_pool2d(F.avg_pool2d(w[:,3:4].roll((12,int(torch.randint(-12,13,(1,)))),(2,3)),4),7,1,3),size=(R2,R2),mode='bilinear',align_corners=False); o_=o_*(1-sh*(U(b,0,.5)*(U(b)<.6)).view(-1,1,1,1)); o_=o_*(1-w[:,3:4])+w[:,:3]
        if j: out[ix]=o_
        else: out=o_
    b=b0
    # tay hoặc vật che một góc
    e=(U(b)<torch.where(ng,.32,.2)).float().view(-1,1,1); an=U(b,0,6.28); ex,ey=torch.cos(an)*1.05,torch.sin(an)*1.05; dx,dy=OXY[None,...,0]-ex.view(-1,1,1),OXY[None,...,1]-ey.view(-1,1,1); el=((dx*torch.cos(an).view(-1,1,1)+dy*torch.sin(an).view(-1,1,1))/U(b,.3,.75).view(-1,1,1))**2+((-dx*torch.sin(an).view(-1,1,1)+dy*torch.cos(an).view(-1,1,1))/U(b,.14,.36).view(-1,1,1))**2; mm=(((1-el)*9).clamp(0,1)*e).unsqueeze(1); da=torch.tensor([[.8,.63,.5],[.88,.72,.61],[.59,.41,.31],[.16,.16,.18],[.92,.92,.92]],device=dev)[torch.randint(0,5,(b,),device=dev)].view(-1,3,1,1)*U(b,.8,1.1).view(-1,1,1,1); out=out*(1-mm)+da*mm
    x=F.interpolate(out,size=(N,N),mode='area') if R2!=2*N else F.avg_pool2d(out,2)
    x=x*(1+torch.randn(b,3,1,1,device=dev)*.07); an=U(b,0,6.28); gr=(OX2[None,...,0]*torch.cos(an).view(-1,1,1)+OX2[None,...,1]*torch.sin(an).view(-1,1,1)).unsqueeze(1); x=x*(1+gr*(torch.rand(b,1,1,1,device=dev)*.45-.22)); x=x.clamp(1e-4,4)**U(b,.75,1.5).view(-1,1,1,1)*U(b,.5,1.2).view(-1,1,1,1)
    lo=(U(b)<.3).float().view(-1,1,1); lx,ly=U(b,-1,1),U(b,-1,1); la=((OX2[None,...,0]-lx.view(-1,1,1))/U(b,.05,.5).view(-1,1,1))**2+((OX2[None,...,1]-ly.view(-1,1,1))/U(b,.04,.25).view(-1,1,1))**2; x=x+(torch.exp(-la*1.5)*lo*U(b,.3,1.).view(-1,1,1)).unsqueeze(1); x=x.clamp(0,1)
    if torch.rand(1)<.5:                                     # ảnh nhỏ phóng to, giống camera xa hoặc nén mạnh
        k=int(torch.randint(90,200,(1,))); z=F.interpolate(F.interpolate(x,size=(k,k),mode='area'),size=(N,N),mode='bilinear',align_corners=False); x=torch.where((U(b)<.35).view(-1,1,1,1),z,x)
    x=nhoe(x,U(b,.2,1.6)*(U(b)<.5)); x=(x+torch.randn_like(x)*(U(b,0,.035)*(U(b)<.5)).view(-1,1,1,1)).clamp(0,1); return (x-MEAN)/STD
def tao_lo(p,k,c=80): return torch.cat([tao(p[i:i+c],k[i:i+c]) for i in range(0,len(p),c)])
@torch.no_grad()
def sach(p,dx=0.,dy=0.,z=1.):
    """ảnh sạch trên nền trắng, dùng làm ảnh mẫu; dx, dy, z: lấy một góc của món hàng"""
    x=p.to(dev).float()/255; a=x[:,3:4]; low=F.interpolate(a,size=(LOW,LOW),mode='area')[:,0]>.35; ln=torch.linspace(-1,1,LOW,device=dev); f=lambda q:(torch.where(q,ln,torch.full_like(ln,9.)).amin(1),torch.where(q,ln,torch.full_like(ln,-9.)).amax(1)); x0,x1=f(low.any(1)); y0,y1=f(low.any(2)); r=(torch.maximum(x1-x0,y1-y0)/2).clamp(.1,1)/.94; G=OXY[None]*r.view(-1,1,1,1)*z+torch.stack([(x0+x1)/2+dx*(x1-x0)/2,(y0+y1)/2+dy*(y1-y0)/2],-1).view(-1,1,1,2); w=nho(torch.cat([x[:,:3]*a,a],1),G); return (F.interpolate(w[:,:3]+1-w[:,3:4],size=(N,N),mode='area')-MEAN)/STD
import timm
class Net(nn.Module):
    """TinyViT-11M + gộp có trọng số ở hai tầng cuối -> vector 256"""
    def __init__(s,pre=True,dim=256):
        super().__init__(); m=timm.create_model('tiny_vit_11m_224.dist_in22k',pretrained=pre,num_classes=0); s.pe=m.patch_embed; s.st=m.stages; d=m.num_features; d2=256; s.att=nn.Linear(d,1); s.norm=nn.LayerNorm(d); s.proj=nn.Linear(d,dim,bias=False); s.att2=nn.Linear(d2,1); s.norm2=nn.LayerNorm(d2); s.proj2=nn.Linear(d2,dim,bias=False)
        for q in (s.att,s.att2): nn.init.zeros_(q.weight); nn.init.zeros_(q.bias)
        nn.init.orthogonal_(s.proj.weight); nn.init.normal_(s.proj2.weight,std=.01)
    def forward(s,x):
        x=s.pe(x); h=None
        for i,q in enumerate(s.st):
            if i==3: h=x
            x=q(x)
        g=lambda x,a,no,pr: pr(no((lambda t:(t*a(t).softmax(1)).sum(1))(x.flatten(2).transpose(1,2))))
        return F.normalize((g(x,s.att,s.norm,s.proj)+g(h,s.att2,s.norm2,s.proj2)).float(),dim=-1)
@torch.no_grad()
def xuat(net):
    """vector của mọi ảnh: sạch, trung bình 8 lượt giả lập camera, và 5 góc cắt của ảnh sạch"""
    net.eval(); ac=torch.autocast(dev,torch.float16,enabled=dev=='cuda'); f=lambda x: net(x.contiguous(memory_format=torch.channels_last)).float(); A=[];Q=[];G=[]; GOC=[(-.45,-.45),(.45,-.45),(-.45,.45),(.45,.45),(0,0)]
    for i in range(0,n,80):
        p=P[i:i+80]
        with ac:
            A.append(f(sach(p)).cpu()); m=sum(f(tao(p,torch.zeros(len(p),dtype=torch.long))) for _ in range(8)); Q.append(F.normalize(m,dim=-1).cpu()); G.append(torch.stack([f(sach(p,a,b,.56)) for a,b in GOC],1).cpu())
    r=lambda L_: (torch.cat(L_)*127).round().clamp(-127,127).to(torch.int8).numpy(); np.savez_compressed(D+'/vec.npz',sach=r(A),tb=r(Q),goc=r(G),ten=np.array([a['t'] for a in L]),ma=np.array([C[a['y']] for a in L]),thi=thi); print('đã tính vector',n,'ảnh',flush=True)
class SubArc(nn.Module):
    def __init__(s,C,d=256,K=3,sc=32.,mg=.28): super().__init__(); s.W=nn.Parameter(torch.randn(C,K,d)); s.sc,s.mg=sc,mg
    def forward(s,z,y,ex,w):
        c=(z@F.normalize(s.W,dim=-1).flatten(0,1).T).view(len(z),-1,s.W.shape[1]).amax(-1); t=c.gather(1,y[:,None]); m=s.mg*w[:,None]; t2=torch.where(t>-.8,torch.cos(torch.acos(t.clamp(-1+1e-5,1-1e-5))+m),t-.1); o=c.scatter(1,y[:,None],t2)*s.sc; o=o.masked_fill(ex[y],-1e4); return (F.cross_entropy(o,y,reduction='none')*w).mean()
def supcon(z,y,ex,w,t=.07):
    s=z@z.T/t; b=len(y); I=torch.eye(b,dtype=torch.bool,device=z.device); pos=(y[:,None]==y[None])&~I; bad=ex[y][:,y]&(y[:,None]!=y[None]); s=s.masked_fill(I|bad,-1e4); lp=s-torch.logsumexp(s,1,keepdim=True); return (-((lp*pos).sum(1)/pos.sum(1).clamp(min=1))*w).mean()
@torch.no_grad()
def do(net,ten):
    net.eval(); f=lambda x: net(x.contiguous(memory_format=torch.channels_last)); ac=torch.autocast(dev,torch.float16,enabled=dev=='cuda'); g=np.where(~thi)[0]; q=np.where(thi)[0]
    with ac: Zg=torch.cat([f(sach(P[g[i:i+128]])) for i in range(0,len(g),128)]).float()
    yg,yq=y[g].to(dev),y[q].to(dev); ra=[]; ds=[(0,1,'nguyên món'),(1,1,'1 mảnh'),(1,3,'3 mảnh soi lần lượt'),(3,1,'3 mảnh một khung')]
    for k,lan,t in ds:
        D_=0; torch.manual_seed(5)
        for _ in range(lan):
            with ac: Zq=torch.cat([f(tao(P[q[i:i+128]],torch.full((len(q[i:i+128]),),k))) for i in range(0,len(q),128)]).float()
            s=torch.full((len(q),len(C)),-1.,device=dev); s=s.scatter_reduce(1,yg[None].expand(len(q),-1),Zq@Zg.T,'amax'); D_=D_+s
        o=D_.topk(6,1).indices; dung=(o==yq[:,None])|EX[yq[:,None].expand(-1,6),o]*0; ra.append(f"{t}: {100*dung[:,0].float().mean():.1f}/{100*dung.any(1).float().mean():.1f}")
    print('  ĐO',ten,'(đúng ngay / trong 6 mã):',' | '.join(ra),flush=True); net.train()
EX=torch.zeros(len(C),len(C),dtype=torch.bool); 
for a,b in J['trung']: EX[a,b]=EX[b,a]=True
EX=EX.to(dev)
def dong_bn(m):
    for q in m.modules():
        if isinstance(q,nn.BatchNorm2d): q.eval()
if __name__=='__main__':
    net=Net(pre=not THU).to(dev).to(memory_format=torch.channels_last); arc=SubArc(len(C)).to(dev); by=[[] for _ in C]
    for i in np.where(~thi)[0]: by[int(y[i])].append(int(i))
    av=[c for c in range(len(C)) if by[c]]; lr=2e-4; nhom=[]
    than=[(p,.35 if 'st.0' in k or k.startswith('pe') else .6 if 'st.1' in k else .8 if 'st.2' in k else 1.) for k,p in net.named_parameters() if k.startswith(('pe','st'))]; dau=[p for k,p in net.named_parameters() if not k.startswith(('pe','st'))]
    for he in sorted({h for _,h in than}): nhom.append({'params':[p for p,h in than if h==he and p.ndim>1],'lr':lr*he,'weight_decay':.05}); nhom.append({'params':[p for p,h in than if h==he and p.ndim<=1],'lr':lr*he,'weight_decay':0.})
    nhom+=[{'params':dau,'lr':lr*4,'weight_decay':.01},{'params':arc.parameters(),'lr':lr*20,'weight_decay':0.}]; opt=torch.optim.AdamW(nhom); goc=[g['lr'] for g in opt.param_groups]; sc=torch.amp.GradScaler(dev,enabled=dev=='cuda'); ema=copy.deepcopy(net).eval(); BC=int(os.environ.get('LO','60')); V=4; rg=np.random.RandomState(0); hang=[]; st=0; t0=time.time(); tb=[0,0,0]; TG=PHUT*60; toi=int(os.environ.get('BUOC','10**9').replace('10**9','1000000000'))
    def lo():
        global hang
        cs=[]
        while len(cs)<BC:
            if not hang: hang=list(rg.permutation(av))
            cs.append(int(hang.pop()))
        i=[]; k=[]
        for c in cs:
            b=by[c]; e=rg.permutation(len(b)); i+=[b[e[j%len(b)]] for j in range(V)]; k+=[0,0,1,int(rg.choice([1,2,3,4]))]
        return P[torch.tensor(i)],y[torch.tensor(i)],torch.tensor(k)
    ex_=ThreadPoolExecutor(2); cho=[ex_.submit(lo)]       # chuẩn bị trước một lô
    if not THU: do(net,'trước khi dạy')
    while time.time()-t0<TG and st<toi:
        cho.append(ex_.submit(lo)); p,yb,k=cho.pop(0).result(); f=min(1,(time.time()-t0)/TG); h=min(1,(st+1)/300)*(.5+.5*math.cos(math.pi*f))+.005
        for g,l in zip(opt.param_groups,goc): g['lr']=l*h
        ta=time.time(); x=tao_lo(p,k).contiguous(memory_format=torch.channels_last); yb=yb.to(dev); w=torch.where(k.to(dev)==0,1.,.75); (torch.cuda.synchronize() if st<30 and dev=='cuda' else None); tb_=time.time(); net.train(); dong_bn(net)
        with torch.autocast(dev,torch.float16,enabled=dev=='cuda'): z=net(x)
        l1=arc(z,yb,EX,w); l2=supcon(z,yb,EX,w); opt.zero_grad(set_to_none=True); sc.scale(l1+l2).backward(); sc.unscale_(opt); nn.utils.clip_grad_norm_(net.parameters(),5.); sc.step(opt); sc.update(); st+=1; d=min(.9993,(st+1)/(st+20))
        with torch.no_grad(): torch._foreach_lerp_(list(ema.parameters()),list(net.parameters()),1-d)
        tb[0]+=l1.item(); tb[1]+=l2.item(); tb[2]+=1
        if st in (10,20,30): (torch.cuda.synchronize() if dev=='cuda' else None); print(f'   bước {st}: tạo ảnh {tb_-ta:.2f}s, học {time.time()-tb_:.2f}s, tổng {(time.time()-t0)/st:.2f}s/bước',flush=True)
        if st%100==0 or THU: print(f'bước {st} | {(time.time()-t0)/60:.1f} phút | arc {tb[0]/tb[2]:.3f} con {tb[1]/tb[2]:.3f} | {st*BC*V/(time.time()-t0):.0f} ảnh/s',flush=True); tb=[0,0,0]
        if st%1500==0: do(ema,f'bước {st}'); torch.save({'net':{k:v.half() if v.is_floating_point() else v for k,v in ema.state_dict().items()},'C':C,'st':st},D+'/mohinh.pt')
    do(ema,f'cuối, bước {st}'); torch.save({'net':{k:v.half() if v.is_floating_point() else v for k,v in ema.state_dict().items()},'C':C,'st':st},D+'/mohinh.pt'); print('XONG',os.path.getsize(D+'/mohinh.pt')//1000,'KB',flush=True)
    xuat(ema); import zipfile
    with zipfile.ZipFile('/content/toty_mo_hinh.zip' if os.path.isdir('/content') else D+'/toty_mo_hinh.zip','w') as zf: zf.write(D+'/mohinh.pt','mohinh.pt'); zf.write(D+'/vec.npz','vec.npz')
    print('ĐÃ GÓI KẾT QUẢ',flush=True)
