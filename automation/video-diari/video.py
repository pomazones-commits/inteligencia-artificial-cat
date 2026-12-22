#!/usr/bin/env python3
"""Vídeo diari d'inteligencia-artificial.cat. Ús: python3 video.py edicio.json
Entrades al mateix directori: pres.mp4 (obertura + comiat), veu.mp4 (totes les notícies seguides), look.jpg (retrat del dia), onest.woff2
Surt: final.mp4, miniatura.png, informe.json (durada, capítols, avisos). Si informe.ok és false, NO publicar."""
import json,re,sys,os,subprocess,wave,numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor
from PIL import Image,ImageDraw,ImageFont,ImageEnhance
from scipy.signal import butter,sosfilt,sosfiltfilt
cv2.setNumThreads(1)
W,H,FPS,SR=1920,1080,25,48000
RAW='https://raw.githubusercontent.com/pomazones-commits/inteligencia-artificial-cat/main/public/assets/'
ACC=(217,255,72);INK=(17,21,38)
E=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'edicio.json'))
NEWS=E['noticies'];AV=[]
run=lambda *a:subprocess.run(a,check=True)
# ---------- tipografia ----------
def fonts():
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont as inst
    for w in(500,700,800):
        if not os.path.exists(f'o{w}.ttf'):
            f=TTFont('onest.woff2');f=inst(f,{'wght':w});f.flavor=None;f.save(f'o{w}.ttf')
F=lambda w,s:ImageFont.truetype(f'o{w}.ttf',s)
# ---------- alineació de text i veu per les pauses ----------
def rd(f):
    w=wave.open(f);return np.frombuffer(w.readframes(w.getnframes()),np.int16)
def sil(x):
    h=SR//100;n=len(x)//h;r=20*np.log10(np.sqrt(((x[:n*h].astype(float).reshape(n,h)/32768)**2).mean(1))+1e-7)
    q=r<-38;S=[];i=0
    while i<n:
        if q[i]:
            j=i
            while j<n and q[j]:j+=1
            if j-i>=10:S.append((i/100,j/100))
            i=j
        else:i+=1
    return S,n/100
def align(x,V,nom):
    S,T=sil(x)
    if not S or S[0][0]>0.05:S=[(0,0)]+S
    if S[-1][1]<T-0.05:S=S+[(T,T)]
    C=[]
    for k,t in V:
        for m in re.finditer(r"[^.,:;?!]+[.,:;?!]+",t):
            s=m.group().strip();C.append([k,s,s[-1]!=','])
    L=[len(re.sub(r"[^\w]","",c[1])) for c in C]
    rate=sum(S[j+1][0]-S[j][1] for j in range(len(S)-1))/sum(L)
    n,m=len(C),len(S);D=np.full((n+1,m),1e9);D[0,0]=0;P={}
    for i in range(1,n+1):
        for a in range(max(0,i-4),i):
            p=sum(2.5 if C[k][2] else .25 for k in range(a,i-1));ex=sum(L[a:i])*rate
            for j in range(1,m):
                for b in range(max(0,j-6),j):
                    if D[a,b]>=1e9:continue
                    d=sum(S[q+1][0]-S[q][1] for q in range(b,j));inn=sum(4*(S[q][1]-S[q][0]) for q in range(b+1,j));gap=S[j][1]-S[j][0]
                    c=D[a,b]+(d-ex)**2/(.05+.08*ex)+p+inn+(.8 if C[i-1][2] and gap<.25 else 0)
                    if c<D[i,j]:D[i,j]=c;P[i,j]=(a,b)
    if (n,m-1) not in P:AV.append(f'{nom}: no s\'ha pogut alinear el text amb la veu');raise SystemExit(fi())
    i,j=n,m-1;seg=[]
    while i>0:a,b=P[i,j];seg.append((a,i,S[b][1],S[j][0]));i,j=a,b
    out=[]
    for a,i,t0,t1 in seg[::-1]:
        tot=sum(L[a:i]);t=t0
        for k in range(a,i):e=t+(t1-t0)*L[k]/tot;out.append(dict(k=C[k][0],s=C[k][1],a=t,b=e));t=e
    r=[(c['b']-c['a'])/max(4,len(re.sub(r'[^\w]','',c['s']))) for c in out if len(c['s'])>14];md=float(np.median(r))
    bad=[c['s'][:40] for c,q in zip([c for c in out if len(c['s'])>14],r) if not .55*md<q<1.8*md]
    print(nom,'cost',round(float(D[n,m-1]),1),'ritme',round(rate,4),'sospitoses',bad)
    if len(bad)>max(2,.15*len(r)):AV.append(f'{nom}: massa frases amb ritme estrany (pot faltar text): {bad[:4]}')
    if not .045<rate<.085:AV.append(f'{nom}: velocitat de veu anormal ({rate:.3f})')
    return out
norm=lambda s:s.replace("’","'").lower()
SM=('de','a','la','el','les','els','que','i','per','un','una','amb','dels','se','ha','al','en','del','als','o','com','més','seva','seu')
def caps(ch):
    P=[]
    for c in ch:
        s,a,b=c['s'],c['a'],c['b']
        if len(s)>84:
            ws=s.split();k=min(range(1,len(ws)),key=lambda i:abs(len(' '.join(ws[:i]))-len(s)/2)+(4 if ws[i-1].lower() in SM else 0));x=' '.join(ws[:k]);m=a+(b-a)*len(x)/len(s)
            P+=[[x,a,m,0],[' '.join(ws[k:]),m,b,s[-1] in'.?!']]
        else:P.append([s,a,b,s[-1] in'.?!'])
    O=[]
    for p in P:
        if O and not O[-1][3] and len(O[-1][0])+len(p[0])<76:O[-1]=[O[-1][0]+' '+p[0],O[-1][1],p[2],p[3]]
        else:O.append(p[:])
    for i,o in enumerate(O):
        o[0]=re.sub(r"intel·ligència artificial punt cat",'inteligencia-artificial.cat',o[0]).replace("'","’");o[2]=min(o[2]+.35,O[i+1][1] if i+1<len(O) else 1e9)
    return O
# ---------- dibuix ----------
def wrap(d,t,f,w):
    L=[];c=''
    for x in t.split():
        if d.textlength((c+' '+x).strip(),font=f)>w and c:L.append(c);c=x
        else:c=(c+' '+x).strip()
    L.append(c)
    if len(L)==2:
        ws=t.split();k=min(range(1,len(ws)),key=lambda i:max(d.textlength(' '.join(ws[:i]),font=f),d.textlength(' '.join(ws[i:]),font=f)));L=[' '.join(ws[:k]),' '.join(ws[k:])]
    return L
def cv():im=Image.new('RGBA',(W,H),(0,0,0,0));return im,ImageDraw.Draw(im)
def lay(im):
    bb=im.getbbox();a=np.asarray(im.crop(bb)).astype(np.float32);al=a[...,3:]/255;return bb[0],bb[1],a[...,:3][...,::-1]*al,al
def put(fr,l,k=1.0):
    x,y,p,a=l;h,w=p.shape[:2];r=fr[y:y+h,x:x+w];r[:]=np.clip(r*(1-a*k)+p*k,0,255).astype(np.uint8)
yy=np.arange(H);GR=((1-.82*np.clip(1-yy/380,0,1)**.9)*(1-.80*np.clip((yy-720)/360,0,1)**1.1)).astype(np.float32)[:,None,None]
GR=(np.broadcast_to(GR,(H,W,3))*256).astype(np.uint16)
def bug(news):
    im,d=cv();f=F(700,30);t='inteligencia-artificial.cat';d.text((W-64-d.textlength(t,font=f),56),t,font=f,fill=(255,255,255,235))
    f=F(500,22);t='Imatge generada amb IA' if news else 'Presentador virtual';d.text((W-64-d.textlength(t,font=f),98),t,font=f,fill=(255,255,255,205));return lay(im)
def head(cat,tit):
    im,d=cv();f=F(700,26);w=d.textlength(cat,font=f);d.rounded_rectangle((64,52,104+w,96),22,fill=ACC+(255,));d.text((84,57),cat,font=f,fill=INK+(255,));f=F(800,52)
    for i,l in enumerate(wrap(d,tit,f,1240)):d.text((64,110+i*60),l,font=f,fill=(255,)*4)
    return lay(im)
def sub(t):
    im,d=cv();f=F(700,46);L=wrap(d,t,f,1500);y=1010-58*len(L)
    for i,l in enumerate(L):d.text(((W-d.textlength(l,font=f))/2,y+i*58),l,font=f,fill=(255,)*4,stroke_width=3,stroke_fill=(10,12,24,230))
    return lay(im)
def call(b,s):
    im,d=cv();f=F(800,132);g=F(700,34);L=wrap(d,s,g,620);w=max([d.textlength(b,font=f)]+[d.textlength(l,font=g) for l in L]);h=170+44*len(L);y=850-h
    d.rounded_rectangle((64,y,152+w,y+h+24),28,fill=INK+(225,));d.rounded_rectangle((64,y+30,74,y+h-6),5,fill=ACC+(255,));d.text((106,y+2),b,font=f,fill=ACC+(255,))
    for i,l in enumerate(L):d.text((108,y+158+i*44),l,font=g,fill=(255,)*4)
    return lay(im)
IM={}
def img(n):
    if n not in IM:
        a=cv2.imread('img/'+n);k=2250/a.shape[1];a=cv2.resize(a,None,fx=k,fy=k,interpolation=cv2.INTER_LANCZOS4)
        if k>1.2:b=cv2.GaussianBlur(a,(0,0),2);a=cv2.addWeighted(a,1.35,b,-.35,0)
        IM[n]=a
    return IM[n]
def kb(n,m,u):
    a=img(n);h,w=a.shape[:2];e=lambda p,q:p+(q-p)*u
    z,cx,cy={'in':(e(1,1.1),.5,.42),'out':(e(1.12,1.01),.5,.42),'l':(1.12,e(.58,.42),.45),'r':(1.12,e(.42,.58),.45)}[m]
    vw=w/z;vh=vw*H/W
    if vh>h:vh=h;vw=vh*W/H
    x=np.clip(cx*w-vw/2,0,w-vw);y=np.clip(cy*h-vh/2,0,h-vh);s=W/vw
    return cv2.warpAffine(a,np.float32([[s,0,-x*s],[0,s,-y*s]]),(W,H),flags=cv2.INTER_LINEAR)
fade=lambda t,a,b,f=.25:float(np.clip(min((t-a)/f,(b-t)/f),0,1))
def when(S,p):
    if p=='':return None
    for c in S['ch']:
        if norm(c['s']).startswith(norm(p)):return c['a']-S['a']+S['lead']
    for c in S['ch']:
        i=norm(c['s']).find(norm(p))
        if i>=0:return c['a']+(c['b']-c['a'])*i/len(c['s'])-S['a']+S['lead']
    return None
def prep(S):
    S['cap']=[(sub(o[0]),o[1]-S['a']+S['lead'],o[2]-S['a']+S['lead']) for o in caps(S['ch'])];n=S.get('n_');S['bug']=bug(n is not None)
    if n:
        S['head']=head(n['categoria'],n['titular']);sh=[(max(0,(when(S,x.get('quan','')) or 0)-.12),x['fitxer'],x.get('mov','in')) for x in n['imatges']];sh[0]=(0,)+sh[0][1:]
        if [x[0] for x in sh]!=sorted(set(x[0] for x in sh)):sh=[(S['n']/FPS*i/len(sh),)+x[1:] for i,x in enumerate(sh)]
        T=[x[0] for x in sh]+[S['n']/FPS];S['sh']=[(T[i],T[i+1],x[1],x[2]) for i,x in enumerate(sh)];S['call']=[]
        for c in n.get('dades',[]):
            t=when(S,c['quan'])
            if t is not None:S['call'].append([call(c['gran'],c['petit']),t+.2,t+4.8])
        for i in range(len(S['call'])-1):S['call'][i][2]=min(S['call'][i][2],S['call'][i+1][1]-.1)
def frame(S,f,cap=None):
    t=f/FPS
    if 'sh' in S:
        for j,(a,b,n,m) in enumerate(S['sh']):
            if a<=t<b or j==len(S['sh'])-1:break
        fr=kb(n,m,min(1,(t-a)/(b-a)))
        if j and t-a<.32:p=S['sh'][j-1];fr=cv2.addWeighted(kb(p[2],p[3],1),1-(t-a)/.32,fr,(t-a)/.32,0)
    else:fr=cap
    fr=((fr.astype(np.uint16)*GR)>>8).astype(np.uint8);put(fr,S['bug'])
    if 'head' in S:put(fr,S['head'],fade(t,.15,1e9,.35))
    for c,a,b in S.get('call',[]):
        q=fade(t,a,b)
        if q>0:put(fr,c,q)
    for c,a,b in S['cap']:
        if a-.05<=t<b:put(fr,c);break
    return fr
def card():
    y,x=np.mgrid[0:H,0:W];u=((x/W+y/H)/2)[...,None].astype(np.float32);bg=(np.array([255,99,61])*(1-u)+np.array([255,91,140])*u);im,d=cv()
    for f,t,yp in((F(800,104),'inteligencia-artificial.cat',410),(F(700,40),'Totes les notícies del dia, amb les fonts',560),(F(500,28),'Presentador, veu i imatges generats amb IA · Una iniciativa de l’Associació Amics de la Ciència',960)):d.text(((W-d.textlength(t,font=f))/2,yp),t,font=f,fill=(255,)*4)
    fr=bg.astype(np.uint8).copy();put(fr,lay(im));return fr
def seg(i,S):
    out=f's{i:02d}.mp4';p=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','20','-preset','veryfast','-threads','1','-pix_fmt','yuv420p','t_'+out],stdin=subprocess.PIPE)
    if S['k']=='card':
        c=card()
        for f in range(S['n']):p.stdin.write((c if f>7 else (c*(f/8)).astype(np.uint8)).tobytes())
    else:
        prep(S);v=None;last=None
        if 'n_' not in S:v=cv2.VideoCapture('pres25.mp4');[v.grab() for _ in range(round(S['a']*FPS))]
        for f in range(S['n']):
            c=None
            if v is not None:ok,x=v.read();c=x if ok else last;last=c
            p.stdin.write(frame(S,f,c).tobytes())
    p.stdin.close()
    if p.wait():raise RuntimeError(out)
    os.replace('t_'+out,out);return out
# ---------- so ----------
def veu(SEG,wav):
    tot=sum(S['n'] for S in SEG)*SR//FPS;o=np.zeros(tot+SR);pos=0
    for S in SEG:
        if S['k']!='card':
            a=max(0,int(S['a']*SR));n=int((S['n']/FPS-S['lead'])*SR);x=wav[S['s']][a:a+n].astype(float)/32768;r=int(.02*SR);x[:r]*=np.linspace(0,1,r);x[-r:]*=np.linspace(1,0,r);q=pos+int(S['lead']*SR);o[q:q+len(x)]+=x
        pos+=S['n']*SR//FPS
    w=wave.open('mix.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((np.clip(o[:tot],-1,1)*32767).astype('<i2').tobytes());w.close()
    run('ffmpeg','-loglevel','error','-y','-i','mix.wav','-af','highpass=f=70,loudnorm=I=-15:TP=-1.5:LRA=9','-ar','48000','-ac','2','m2.wav')
def musica(D,cuts):
    N=int(D*SR);B=60/140;S=B/4;rng=np.random.default_rng(7);bp=lambda x,t,f:sosfilt(butter(2,f,t,fs=SR,output='sos'),x);T=lambda d:np.arange(int(d*SR))/SR
    def add(buf,x,t,g=1):
        i=int(t*SR)
        if 0<=i<N:n=min(len(x),N-i);buf[i:i+n]+=x[:n]*g
    t=T(.32);kick=np.tanh(1.8*np.sin(2*np.pi*(48*t+(150/38)*(1-np.exp(-38*t))))*np.exp(-9*t));kick[-500:]*=np.linspace(1,0,500)
    t=T(.05);ch=bp(rng.standard_normal(len(t)),'high',8000)*np.exp(-90*t);t=T(.18);oh=bp(rng.standard_normal(len(t)),'high',7000)*np.exp(-20*t);t=T(.2);cl=bp(rng.standard_normal(len(t)),'band',[1100,5000])*np.exp(-24*t)
    saw=lambda f,d,det=0:sum(2*((f*(1+k*det)*T(d)+.37*k)%1)-1 for k in(-1,0,1))/3;hz=lambda m:440*2**((m-69)/12)
    root=[33,33,36,31];arp=[0,12,7,12,3,12,10,7,0,15,12,7,10,12,3,7];dr,bs,ac,pad=(np.zeros(N) for _ in range(4));q=[round(c/B)*B for c in cuts]
    for i in range(int(D/S)+1):
        t=i*S;r=root[(i//32)%4];br=any(c-2*B<=t<c-1e-6 for c in q)
        if t>D-.9:break
        if i%4==0 and not br:add(dr,kick,t)
        if i%4==2:add(dr,oh,t,.30)
        add(dr,ch,t,.12 if i%2 else .2)
        if i%8==4:add(dr,cl,t,.42)
        if br and i%2==0:add(dr,cl,t,.25)
        if i%4 and not br:x=saw(hz(r),S*.9);e=np.exp(-9*T(S*.9));e[-300:]*=np.linspace(1,0,300);add(bs,x*e,t,.8)
        x=saw(hz(r+36+arp[i%16]),S*.8,.004);e=np.exp(-16*T(S*.8));e[-200:]*=np.linspace(1,0,200);add(ac,x*e,t,.5)
        if i%32==0:
            d=min(32*S,D-t)
            for n in(0,3 if r==33 else 4,7,10):x=saw(hz(r+24+n),d,.006);x*=np.minimum(1,np.minimum(T(d)/.3,(d-T(d))/.3));add(pad,x,t,.12)
    for c in q:
        t=T(4*B);add(dr,bp(rng.standard_normal(len(t)),'high',2500)*(t/t[-1])**2.5,c-4*B,.22);t=T(1.4);add(dr,bp(rng.standard_normal(len(t)),'high',4000)*np.exp(-3.2*t),c,.30)
    tt=np.arange(N)/SR;bs=bp(np.tanh(1.5*bp(bs,'low',420)),'high',38);lo=bp(ac,'low',900);hi=bp(ac,'low',4200);l=.5-.5*np.cos(2*np.pi*tt/(32*B));ac=lo*(1-l)+hi*l;pad=bp(pad,'low',1500)
    sc=.25+.75*np.minimum(1,(tt%B)/B*1.6);dl=np.zeros(N);k=int(3*S*SR);dl[k:]=ac[:-k]*.45;d2=np.zeros(N);d2[2*k:]=ac[:-2*k]*.25
    dr=dr-.5*bp(dr,'low',110);bs=bs-.35*bp(bs,'low',120);mid=dr*.85+(bs*.7+pad*1.6)*sc;m=np.stack([mid+ac*1.9+dl*2,mid+ac*1.9+d2*2]);m/=np.abs(m).max();m=np.tanh(1.6*m);m-=.25*sosfiltfilt(butter(1,[700,3500],'band',fs=SR,output='sos'),m,axis=1)
    v=rd('m2.wav').reshape(-1,2).T/32768;v=np.pad(v,((0,0),(0,max(0,N-v.shape[1]))))[:,:N];h=int(.02*SR);on=np.sqrt(np.add.reduceat(v[0]**2,np.arange(0,N,h))/h)>.012;g=np.zeros(len(on));cur=0
    for i in range(len(on)):o=1. if on[i:i+6].any() else 0.;cur+=(o-cur)*(.35 if o>cur else .045);g[i]=cur
    g=np.interp(np.arange(N),np.arange(len(g))*h,g);rm=lambda x:np.sqrt((x**2).mean());vr=rm(bp(v[0],'high',200)[np.repeat(on,h)[:N]]);mr=rm(bp(m[0],'high',200))
    lo,hi=vr/mr*10**(-19/20),vr/mr*10**(-10/20);out=v+m*hi*(lo/hi)**g*np.minimum(1,tt/.05)*np.clip((D-tt)/1.8,0,1);p=np.abs(out).max();out*=min(1,.89/p)
    w=wave.open('mm.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((out.T*32767).astype('<i2').tobytes());w.close()
# ---------- miniatura ----------
def miniatura():
    f=cv2.imread('look.jpg');h=720*1.14;s=h/f.shape[0];g=cv2.resize(f,None,fx=s,fy=s,interpolation=cv2.INTER_AREA);x0=945-int(E.get('cara_x',.505)*g.shape[1]);bg=np.zeros((720,1280,3),np.uint8);bg[:]=(60,22,30);p=g[0:720];a=max(0,x0);w=min(1280-a,p.shape[1]-(a-x0));bg[:,a:a+w]=p[:,a-x0:a-x0+w]
    im=Image.fromarray(cv2.cvtColor(bg,cv2.COLOR_BGR2RGB));im=ImageEnhance.Color(ImageEnhance.Contrast(im).enhance(1.06)).enhance(1.1)
    x=np.linspace(0,1,1280);al=np.clip(1-(x*1280-450)/270,0,1);al=al*al*(3-2*al);y=np.linspace(0,1,720)[:,None];gr=((1-y)[...,None]*np.array([58,60,235])+y[...,None]*np.array([108,48,214]))*.62;A=np.repeat((al*.97)[None,:,None],720,0);im=Image.fromarray((np.asarray(im)*(1-A)+gr*A).astype(np.uint8));d=ImageDraw.Draw(im);L=(212,255,46)
    t=E['data_curta'].upper();w=d.textlength(t,font=F(800,36));d.rounded_rectangle((56,54,56+w+56,120),33,fill=L);d.text((84,87),t,font=F(800,36),fill=(18,14,50),anchor='lm')
    li=[l.upper() for l in E['miniatura']][:3];z=126
    while max(d.textlength(l,font=F(800,z)) for l in li)>625:z-=2
    if z<84:AV.append('miniatura: paraules massa llargues, fes-les més curtes')
    yy=368-(len(li)-1)*z*1.05/2
    for i,l in enumerate(li):d.text((52,yy+i*z*1.05),l,font=F(800,z),fill=L if i==len(li)-1 else 'white',anchor='lm',stroke_width=2,stroke_fill=L if i==len(li)-1 else 'white')
    d.text((56,600),'Les notícies d’IA del dia',font=F(700,42),fill='white',anchor='lm');d.text((56,655),'inteligencia-artificial.cat',font=F(700,34),fill=(214,214,255),anchor='lm');im.save('miniatura.png')
INF={}
def fi():
    INF['avisos']=AV;INF['ok']=not AV;json.dump(INF,open('informe.json','w'),ensure_ascii=False,indent=1);print(json.dumps(INF,ensure_ascii=False,indent=1));return 0 if not AV else 2
def main():
    fonts();os.makedirs('img',exist_ok=True)
    for n in NEWS:
        for x in n['imatges']:
            if not os.path.exists('img/'+x['fitxer']):run('curl','-sf','--retry','3','-m','60','-o','img/'+x['fitxer'],RAW+x['fitxer'])
            if cv2.imread('img/'+x['fitxer']) is None:AV.append('imatge il·legible: '+x['fitxer']);return fi()
        if re.search(r'\d',n['text']):AV.append('números en xifres al text parlat: '+n['id'])
    run('ffmpeg','-loglevel','error','-y','-i','pres.mp4','-an','-vf','scale=1920:1080:flags=lanczos,fps=25','-c:v','libx264','-crf','14','-preset','veryfast','pres25.mp4')
    for a,b in(('pres','v0'),('veu','v1')):run('ffmpeg','-loglevel','error','-y','-i',a+'.mp4','-vn','-ac','1','-ar','48000','-c:a','pcm_s16le',b+'.wav')
    wav={k:rd(k+'.wav') for k in('v0','v1')};al={'v0':align(wav['v0'],[('ob',E['obertura']),('fi',E['comiat'])],'presentador'),'v1':align(wav['v1'],[(n['id'],n['text']) for n in NEWS],'notícies')}
    SEG=[]
    def mk(k,s,n_=None):
        ch=[c for c in al[s] if c['k']==k];lead=.6 if n_ else 0.;i=al[s].index(ch[0]);j=al[s].index(ch[-1]);T=len(wav[s])/SR
        pa=al[s][i-1]['b'] if i else 0;pb=al[s][j+1]['a'] if j+1<len(al[s]) else T;mg=(.12,.28) if n_ else (.35,.40)
        a=max(ch[0]['a']-mg[0],pa+(ch[0]['a']-pa)*.4,0);b=min(ch[-1]['b']+mg[1],pb-(pb-ch[-1]['b'])*.4,T-.04);S=dict(k=k,s=s,ch=ch,lead=lead,a=a,n=round((lead+b-a)*FPS));
        if n_:S['n_']=n_
        SEG.append(S)
    mk('ob','v0')
    for n in NEWS:mk(n['id'],'v1',n)
    mk('fi','v0');SEG.append(dict(k='card',n=round(2.6*FPS),lead=0));t=0;INF['capitols']=[]
    for S in SEG:
        if S['k'] not in('fi','card'):INF['capitols'].append([f"{int(t)//60}:{int(t)%60:02d}",S['k']])
        S['t']=t;t+=S['n']/FPS
    D=sum(S['n'] for S in SEG)/FPS;INF['durada']=round(D,1);INF['presentador_s']=round(sum(S['n'] for S in SEG if S.get('s')=='v0')/FPS,1)
    if not 70<=D<=150:AV.append(f'durada anormal: {D:.0f} s')
    with ProcessPoolExecutor(2) as ex:fs=[x.result() for x in [ex.submit(seg,i,S) for i,S in enumerate(SEG)]]
    open('l.txt','w').write(''.join(f"file '{f}'\n" for f in fs));run('ffmpeg','-loglevel','error','-y','-f','concat','-safe','0','-i','l.txt','-c','copy','v.mp4')
    veu(SEG,wav);musica(D,[S['t'] for S in SEG[1:-1]]);run('ffmpeg','-loglevel','error','-y','-i','v.mp4','-i','mm.wav','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart','final.mp4');miniatura()
    q=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,duration','-of','json','final.mp4']))['streams'];du={s['codec_type']:float(s['duration']) for s in q};INF['MB']=round(os.path.getsize('final.mp4')/1e6,1)
    if len(du)!=2 or max(abs(x-D) for x in du.values())>.3:AV.append(f'el fitxer final no quadra: {du}')
    if subprocess.run(['ffmpeg','-v','error','-i','final.mp4','-f','null','-'],capture_output=True).stderr:AV.append('el fitxer final té errors')
    run('ffmpeg','-loglevel','error','-y','-i','final.mp4','-vf','fps=1/5,scale=320:-1,tile=6x5','-frames:v','1','-q:v','6','revisio.jpg')
    return fi()
if __name__=='__main__':sys.exit(main())
