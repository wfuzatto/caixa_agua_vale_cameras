"""Geometria em imagens sintéticas lisas e fotos locais opcionais."""
import sys,json,subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from collector.monitor import analyze,cv2,np,analyze_sequence

def run(frames,anchors):
    h,w=frames[0].shape[:2]
    raw=b''.join(cv2.cvtColor(p,cv2.COLOR_BGR2RGB).tobytes() for p in frames)
    return json.loads(subprocess.check_output(['node','tests/geometry.cjs',json.dumps([w,h,anchors])],input=raw))

rng=np.random.default_rng(24)
w,h=480,520
def tank(radius,cy,ry):
    pic=np.full((h,w,3),125,np.uint8)
    yy,xx=np.mgrid[:h,:w]
    pic[:]=np.clip(125+(xx[:,:,None]*.025)+np.zeros((h,w,3)),0,255).astype(np.uint8)
    mask=((xx-w*.5)/(radius*w/2))**2+((yy-h*cy)/(ry*w))**2<=1
    noise=rng.normal(0,13,(h,w))
    for k in range(3):
        wall=pic[:,:,k].astype(float)+(k-1)*18
        pic[:,:,k]=np.clip(np.where(mask,70+(k-1)*14+noise,wall),0,255).astype(np.uint8)
    return pic
anchors=[[.5,.74,.22,.11],[.5,.50,.84,.43]]
frames=[tank(.22,.74,.11),tank(.45,.65,.23),tank(.84,.50,.43)]
for mode in ['color','gray','dim']:
    sample=frames if mode=='color' else [cv2.cvtColor(cv2.cvtColor(p,cv2.COLOR_BGR2GRAY),cv2.COLOR_GRAY2BGR) for p in frames]
    if mode=='dim':sample=[cv2.convertScaleAbs(p,alpha=.45,beta=12) for p in sample]
    result=run(sample,[a.copy() for a in anchors])
    print(mode,[(r.get('size'),r.get('reason'),r['quality']['mode']) for r in result['result']])
    for i,expected in [(0,.22),(2,.84)]:
        assert result['result'][i]['size'] and abs(result['result'][i]['size']-expected)<.035
    assert result['result'][1]['quality']['mode']==('diurno' if mode=='color' else 'monocromático')
    assert abs(result['result'][1]['size']-.45)<.06
# A sharp wall ring must not win over the smaller, textured surface.
wall=np.full((480,480,3),75,np.uint8)
for radius in range(150,315,16):
    cv2.ellipse(wall,(220,340),(radius,round(radius*.9)),0,0,360,(135,)*3,3)
pool=wall.copy()
yy,xx=np.mgrid[:480,:480]
mask=((xx-220)/140)**2+((yy-340)/128)**2<=1
pool[mask]=rng.integers(20,90,(mask.sum(),1),dtype=np.uint8)
for frame in (pool,wall):
    r=analyze(frame)
    if frame is wall:
        assert r['size'] is None,r
        assert analyze(frame,[],[[.46,.71,.2,.09],[.46,.71,.9,.405]])['size'] is None
    else:
        assert r['size'] and abs(r['size']-280/480)<.055 and abs(r['top']-212/480)<.045,r
# Sparse infrared reflections stop well before the actual boundary.
dim_rng=np.random.default_rng(47)
for x,y,rx,ry in [(224,375,71,64),(245,350,62,57),(210,328,85,80)]:
    d=np.hypot((xx-x)/rx,(yy-y)/ry)
    noise=dim_rng.normal(0,1,d.shape)
    side=np.clip(18+90*(d-1)+2*np.sin(43*d),14,128)+noise
    surface=17+18*np.maximum(0,1-d)+noise
    highlights=dim_rng.random(d.shape)<(.003+.38*np.maximum(0,.8-d))
    surface[highlights]+=dim_rng.uniform(5,110,highlights.sum())
    surface[(d>.96)&(d<1)&(dim_rng.random(d.shape)<.035)]+=22
    for visible in (True,False):
        image=np.where(d<=1,surface,side) if visible else side
        image=image.clip(0,255).astype(np.uint8)
        cv2.line(image,(460,160),(x+rx-8,y-30),105,8)
        r=analyze(cv2.cvtColor(image,cv2.COLOR_GRAY2BGR))
        if visible:
            assert r['size'] and abs(r['size']*240-rx)<5,r
            assert abs(r['top']*480-(y-ry))<6 and abs(r['bottom']*480-(y+ry))<6,r
        else:
            assert r['size'] is None,r
print('IR profundo e parede sem água OK')
for value in [0,127,255]:
    r=analyze(np.full((500,480,3),value,dtype=np.uint8))
    assert r['size'] is None and 'Visibilidade insuficiente' in r['reason']
if len(sys.argv)>1:
    folder=Path(sys.argv[1])
    pics=[cv2.resize(cv2.imread(str(folder/(n+'.png'))),(480,525)) for n in ['empty','middle','full']]
    result=run(pics,[[.48646,.74381,.21667,.0947],[.47292,.50104,.87292,.4531]])
    print('Fotos fornecidas',[(r.get('size'),r.get('reason')) for r in result['result']])
    assert abs(result['result'][0]['size']-.21667)<.035
    assert abs(result['result'][2]['size']-.87292)<.035
print('Vision OK')
