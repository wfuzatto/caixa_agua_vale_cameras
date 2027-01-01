import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from collector.monitor import analyze,cv2,np

folder=Path(sys.argv[1]) if len(sys.argv)>1 else None
for name in (['empty','middle','full'] if folder else []):
    frame=cv2.imread(str(folder/(name+'.png')))
    assert frame is not None
    result=analyze(frame)
    print(name,result)
    low,high={'empty':(.20,.23),'middle':(.53,.63),'full':(.84,.94)}[name]
    assert low<result['size']<high and result['flow'] and result['jets']==[None,None]
    for factor in [.85,1,1.15]:
        scaled=cv2.convertScaleAbs(frame,alpha=factor)
        jpg=cv2.imencode('.jpg',scaled,[cv2.IMWRITE_JPEG_QUALITY,88])[1]
        test=analyze(cv2.imdecode(jpg,1))
        print(factor,test['size'],test['flow'])
        assert test['size'] and abs(test['size']-result['size'])<.08
for value in [0,127,255]:
    assert analyze(np.full((500,480,3),value,dtype=np.uint8))['size'] is None
# Synthetic cylinder with independent bright streaks in two known windows.
rng=np.random.default_rng(42)
for a,b in [(False,False),(True,False),(False,True),(True,True)]:
    pic=np.zeros((480,480,3),np.uint8)
    pic[:]=[30,80,120]
    cv2.circle(pic,(240,280),150,(83,62,24),-1)
    pic=cv2.add(pic,rng.integers(0,25,pic.shape,dtype=np.uint8))
    for active,y in [(a,240),(b,320)]:
        if active:
            pic[y:y+16,310:370]=rng.integers(0,60,(16,60,1))+np.array([190,165,140])
    test=analyze(pic,[[.24,-.13,.40,-.08],[.24,.14,.40,.18]])
    print('A/B',a,b,test['jets'])
    assert test['jets']==[a,b]
print('Vision OK')
