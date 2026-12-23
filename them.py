# Sau khi dạy: tính thêm vector để hiệu chỉnh (khung camera đơn, khung trống, mảnh rời) và đo thêm các cách gộp mảnh
import sys,os; D='/content/d'; sys.argv=['day.py',D,'0']; src=open(D+'/day.py').read().split("if __name__=='__main__':")[0]; exec(src)
c=torch.load(D+'/mohinh.pt',map_location='cpu',weights_only=False); net=Net(pre=False); net.load_state_dict({k:v.float() if v.is_floating_point() else v for k,v in c['net'].items()}); net=net.to(dev).to(memory_format=torch.channels_last).eval(); print('bước',c['st'],flush=True); r8=lambda t:(t*127).round().clamp(-127,127).to(torch.int8).cpu().numpy()
@torch.no_grad()
def e(x):
    with torch.autocast(dev,torch.float16,enabled=dev=='cuda'): return net(x.contiguous(memory_format=torch.channels_last)).float()
torch.manual_seed(77); ra={}
def chay(idx,k,lan): return torch.stack([torch.cat([e(tao(P[idx[i:i+80]],torch.full((len(idx[i:i+80]),),k,dtype=torch.long))) for i in range(0,len(idx),80)]) for _ in range(lan)],1)
moi=torch.arange(n); ith=torch.from_numpy(np.where(thi)[0]); ra['cam']=r8(chay(moi,0,3)); ra['cam_thi']=r8(chay(ith,0,8)); ra['m1_thi']=r8(chay(ith,1,10)); ra['m3_thi']=r8(chay(ith,3,4)); itr=torch.from_numpy(np.random.RandomState(1).choice(np.where(~thi)[0],3000,False)); ra['m1_tr']=r8(chay(itr,1,6)); ra['i_tr']=itr.numpy(); ra['i_thi']=ith.numpy()
def trong(m):
    L_=[]
    for i in range(0,m,80):
        b=80; x=nen(b,torch.ones(b,3,8,8,device=dev)); x=F.interpolate(x,size=(N,N),mode='area'); x=(x*(1+torch.randn(b,3,1,1,device=dev)*.07)).clamp(1e-4,4)**U(b,.75,1.5).view(-1,1,1,1)*U(b,.5,1.2).view(-1,1,1,1); x=nhoe(x.clamp(0,1),U(b,.2,1.6)*(U(b)<.5)); L_.append(e((x-MEAN)/STD))
    return torch.cat(L_)
ra['trong']=r8(trong(4000)); print('đã tính',{k:v.shape for k,v in ra.items()},flush=True)
# so các loại vector mẫu và cách gộp mảnh trên ảnh để riêng
Z=np.load(D+'/vec.npz'); g=np.where(~thi)[0]; f=lambda k:torch.from_numpy(Z[k][g].astype(np.float32)/127).to(dev); S1,S2,S3=f('sach'),f('tb'),f('goc'); yg=y[g].to(dev); yq=y[ith].to(dev); TB=F.normalize(S1+S2,dim=-1)
def ma(q,G,yy): s=torch.full((len(q),len(C)),-1.,device=dev); return s.scatter_reduce(1,yy[None].expand(len(q),-1),q@G.T,'amax')
def tl(s): o=s.topk(6,1).indices; d=o==yq[:,None]; return f'{100*d[:,0].float().mean():.1f}/{100*d.any(1).float().mean():.1f}'
q=torch.from_numpy(ra['cam_thi'].astype(np.float32)/127).to(dev); m=torch.from_numpy(ra['m1_thi'].astype(np.float32)/127).to(dev); m3=torch.from_numpy(ra['m3_thi'].astype(np.float32)/127).to(dev); go=torch.cat([S1,S2,S3.flatten(0,1)]); yo=torch.cat([yg,yg,yg.repeat_interleave(5)])
for ten,G,yy in (('sạch',S1,yg),('trung bình',S2,yg),('trộn',TB,yg),('hai vector',torch.cat([S1,S2]),torch.cat([yg,yg])),('hai vector + góc',go,yo)):
    s1=[ma(m[:,j],G,yy) for j in range(10)]; lp=[torch.log_softmax(a/.06,1) for a in s1]; print(ten.ljust(18),'nguyên món',tl(ma(q[:,0],G,yy)),'| 1 mảnh',tl(s1[0]),'| 3 mảnh TB',tl(sum(s1[:3])),'logP',tl(sum(lp[:3])),'| 5 mảnh TB',tl(sum(s1[:5])),'logP',tl(sum(lp[:5])),'| 10 góc TB',tl(sum(s1)),'logP',tl(sum(lp)),'| 3 mảnh chung khung',tl(ma(m3[:,0],G,yy)),flush=True)
np.savez_compressed(D+'/them.npz',**ra); import zipfile
with zipfile.ZipFile('/content/toty_mo_hinh.zip','w') as zf:
    for a in ('mohinh.pt','vec.npz','them.npz'): zf.write(D+'/'+a,a)
print('ĐÃ GÓI',os.path.getsize('/content/toty_mo_hinh.zip')//10**6,'MB',flush=True)
