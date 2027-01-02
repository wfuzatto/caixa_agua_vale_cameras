"""Run against an isolated test installation. Creates a unique tank and operator."""
import json,sys,time,uuid,requests,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from collector import monitor as m
url,creds,photos=sys.argv[1:]
assert '_qa/' in url
endpoint=url+'api.php?action='
user=json.loads(Path(creds).read_text())
token={'X-Collector':user.pop('token')}
s=requests.Session()
s.headers['X-Monitor']='1'

def post(k,body,code=200):
    r=s.post(endpoint+k,json=body)
    assert r.status_code==code,(r.status_code,r.text[:120])
    return r.json()

def state():
    r=s.get(endpoint+'state',params={'tank':tank})
    assert r.status_code==200
    return r.json()

assert requests.get(endpoint+'state').status_code==401
assert requests.get(url+'local.php').status_code==403
assert requests.get(endpoint+'photo&id=1').status_code==401
assert requests.post(endpoint+'save',headers={'X-Collector':'invalid'},json={}).status_code==403
post('login',user)
tag=uuid.uuid4().hex[:12]
def create(name):
    return post('create',dict(name=name,height=30,diameter=2.52,capacity=150000,
        camera=dict(ip='192.168.1.20',port=80,protocol='http',path='/snapshot',user='',password='')))['id']
tank=create('QA '+tag)
cfg=state()['s']
cfg['regions']=[[.1,.1,.3,.3]]
post('config',dict(tank=tank,settings=dict(cfg,points=[[.4,20],[.3,30]]),version=1),422)
post('config',dict(tank=tank,settings=cfg,version=1))
post('config',dict(tank=tank,settings=cfg,version=1),409)
print('Auth/config OK')
pic=m.cv2.imread(str(Path(photos)/'middle.png'))
v=m.analyze(pic)
v=dict(size=.5,cx=.48,cy=.65,top=.4,bottom=.9,flow=True,jets=[True,None])  # Dados sintéticos para testar a API.
now=int(time.time())-12
def send(i,size,freeze=False,jets=None):
    frame=pic.copy()
    if not freeze:frame[:100,:100]=i*7%256
    body=dict(tank=tank,vision=dict(v,size=size,jets=jets or [True,None]),ts=now+round(i*60),
              image=m.encode(frame),uid=uuid.uuid4().hex)
    def save():
        r=requests.post(endpoint+'save',headers=token,json=body)
        assert r.status_code==200,r.text[:150]
        return r.json()
    row=save()
    assert save()['duplicate']
    return row
for i in range(-15,1):send(i,.32-i*.015)
st=state()
assert st['trend']['label']=='Caindo' and st['trend']['rate']<0,st['trend']
assert any(a['kind']=='Reposição insuficiente' and not a['ended'] for a in st['alerts'])
post('ack',dict(tank=tank,id=st['alerts'][0]['id']))
assert state()['alerts'][0]['ack']=='admin'
assert len(st['history'])==16
assert s.get(endpoint+'csv&tank='+str(tank)).text.count('\n')==17
assert s.get(endpoint+'photo&id='+str(st['last']['id'])).content.startswith(b'\xff\xd8')
assert send(-100,.5)['pct'] and state()['last']['id']==st['last']['id']
print('Trend/alerts/CSV/photo/replay OK')
for i in range(3,7):send(-i,.21667)
assert send(.05,.21667,True)['pct']==0
send(.10,.21667,True)
assert send(.15,.21667,True)['reason']=='Imagem congelada'
assert state()['last']['pct'] is None and state()['valid']['pct']==0
print('Frozen frame OK')
with tempfile.TemporaryDirectory() as temp:
    src=Path(temp)/'camera.avi'
    out=m.cv2.VideoWriter(str(src),m.cv2.VideoWriter_fourcc(*'MJPG'),4,(480,524))
    for i in range(5):out.write(m.cv2.resize(pic,(480,524)))
    out.release()
    config=dict(url=url,tank=tank,source=str(src),token='x'*64)
    assert m.run(config,True)==1
    config['token']=token['X-Collector']
    assert m.run(config,True)==0
    assert not list((m.ROOT/'queue'/str(tank)).glob('*.json'))
    assert state()['last']['pct'] is None  # A caixa de QA ainda não tem elipses calibradas.
print('Camera, queue and retry OK')
rid=state()['last']['id']
post('review',dict(tank=tank,id=rid,height=12,note='Aferição QA'))
assert state()['last']['liters']==60000
assert json.loads(state()['last']['vision'])['reviewed']
day=s.get(endpoint+'state',params=dict(tank=tank,since=now-110,until=now-50)).json()
assert len(day['history'])==1
assert requests.get(endpoint+'tick',headers=token).json()['ok']
print('Review and date filter OK')
geo_tank=create('Geometria '+uuid.uuid4().hex[:8])
refs=[]
for _ in range(2):
    refs.append(post('save',dict(tank=geo_tank,uid=uuid.uuid4().hex,reference=True,
        vision=v,image=m.encode(pic)))['id'])
post('reanalyze',dict(tank=geo_tank,id=refs[0],version=1,vision=dict(v,algorithm=2)))
uncalibrated=s.get(endpoint+'state',params={'tank':geo_tank}).json()
detected=next(r for r in uncalibrated['refs'] if str(r['id'])==str(refs[0]))
assert json.loads(detected['vision'])['size']==v['size']
assert all(detected[k] is None for k in ('pct','height','liters'))
geo_cfg=uncalibrated['s']
geo_cfg.update(geometry=[[.5,.74,.22,.11,[.05,.1,.04,.5]],[.5,.50,.84,.42,[.1,.15,.05,.7]]],geometryRefs=[int(r) for r in refs])
post('config',dict(tank=geo_tank,settings=geo_cfg,version=1))
sim=post('simulate',dict(tank=geo_tank,vision=dict(size=.22)))
assert sim['pct']==0 and sim['liters']==0
post('config',dict(tank=geo_tank,settings=dict(geo_cfg,geometryRefs=[refs[0],99999999]),version=2),422)
print('Geometria e referências OK')
before=s.get(endpoint+'state',params={'tank':geo_tank}).json()['refs'][0]
listed=post('reanalysisList',dict(tank=geo_tank,after=0))
assert before['id'] in listed['ids']
post('reanalyze',dict(tank=geo_tank,id=before['id'],version=1,vision=v),409)
post('reanalyze',dict(tank=geo_tank,id=before['id'],version=2,vision=v))
after=next(r for r in s.get(endpoint+'state',params={'tank':geo_tank}).json()['refs'] if r['id']==before['id'])
assert after['ts']==before['ts'] and after['photo']
print('Reanálise de foto salva OK')
oper=post('save',dict(tank=geo_tank,uid=uuid.uuid4().hex,vision=v,image=m.encode(pic)))['id']
post('config',dict(tank=geo_tank,settings=dict(geo_cfg,geometryRefs=[int(oper),int(refs[1])]),version=2))
assert s.get(endpoint+'state',params={'tank':geo_tank}).json()['s']['geometryRefs'][0]==int(oper)
post('deletePhoto',dict(tank=geo_tank,id=oper),409)
unused=post('save',dict(tank=geo_tank,uid=uuid.uuid4().hex,vision=v,image=m.encode(pic),reference=True))['id']
post('deletePhoto',dict(tank=geo_tank,id=unused))
assert s.get(endpoint+'photo',params={'id':unused}).status_code==404
assert s.get(endpoint+'state',params={'tank':geo_tank}).status_code==200
print('Exclusão de foto e proteção de calibração OK')
print('Calibração com foto operacional salva OK')
operator=dict(login='qa'+tag,password=uuid.uuid4().hex)
post('user',dict(**operator,role='operador'))
post('logout',{})
post('login',operator)
post('create',{'name':'denied'},403)
post('config',dict(tank=tank,settings=cfg,version=2),403)
post('save',dict(tank=tank),403)
post('reanalysisList',dict(tank=tank),403)
print('Roles OK')
