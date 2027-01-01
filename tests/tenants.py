"""Isolated multi-tenant API smoke and authorization checks."""
import json, sys, uuid
from pathlib import Path
import requests

url, creds, photos = sys.argv[1:]
assert '_qa/' in url
endpoint = url + 'api.php?action='
auth = json.loads(Path(creds).read_text())
tag = uuid.uuid4().hex[:10]

def client():
    s = requests.Session()
    s.headers['X-Monitor'] = '1'
    return s

def post(s, action, body, code=200, token=None):
    r = s.post(endpoint + action, json=body, headers={'X-Collector': token} if token else {})
    assert r.status_code == code, (action, r.status_code, r.text[:160])
    return r.json()

def get(s, action, code=200, **params):
    r = s.get(endpoint + action, params=params)
    assert r.status_code == code, (action, r.status_code, r.text[:160])
    return r

platform = client()
post(platform, 'login', {k:auth[k] for k in ('login','password')})
tenants = [post(platform, 'tenant', {'name':f'Empresa {tag} {i}'}) for i in range(2)]
a, b = [t['id'] for t in tenants]
camera = dict(ip='192.168.1.20',port=80,protocol='http',path='/snapshot',user='viewer',password='test-secret')
def create(tenant):
    return post(platform, 'create', dict(tenant=tenant,name='Caixa',height=30,diameter=2,capacity=150000,camera=camera))['id']
ta, tb = create(a), create(b)
assert ta != tb
post(platform,'create',dict(tenant=a,name='Incompleta'),422)
post(platform, 'create', dict(tenant=a,name='Caixa',height=30,diameter=2,camera=camera), 422)
users=[]
for i, tenant in enumerate((a,b)):
    login=f'test_{tag}_{i}'
    password='qa-password-12345'
    post(platform,'user',dict(tenant=tenant,login=login,password=password,role='admin'))
    s=client()
    post(s,'login',dict(login=login,password=password))
    users.append(s)
sa,sb=users
for s, tenant, tank, other in ((sa,a,ta,tb),(sb,b,tb,ta)):
    ctx=post(s,'context',dict(tenant=999999))
    assert ctx['tenant']==tenant and not ctx['platform']
    assert [x['id'] for x in ctx['tanks']]==[tank]
    assert len(ctx['tenants'])==1
    st=get(s,'state',tank=tank).json()
    assert st['s']['height']==30 and st['s']['diameter']==2 and st['s']['capacity']==150000
    get(s,'state',404,tank=other)
    get(s,'csv',404,tank=other)
    post(s,'camInfo',dict(tank=other),404)
    post(s,'simulate',dict(tank=other,vision=dict(size=.5)),404)
    info=post(s,'camInfo',dict(tank=tank))
    assert info['rev']==0 and not info['enabled'] and 'password' not in info['camera']
    post(s,'camToggle',dict(tank=tank,rev=0),422)
    post(s,'tenant',dict(name='Forbidden'),403)
    post(s,'config',dict(tank=other,version=1,settings=st['s']),404)

# Each collector sees only its own jobs and cannot write to another tenant.
post(sa,'camPoll',{},403)
post(sa,'camTest',dict(tank=ta,**camera,reuse=True),503)
post(platform,'camPoll',{},403)
s=client()
post(s,'camPoll',{},token=tenants[0]['token'])
ticket=post(sa,'camTest',dict(tank=ta,**camera,reuse=True))['ticket']
assert post(s,'camPoll',{},token=tenants[1]['token'])['test'] is None
job=post(s,'camPoll',{},token=tenants[0]['token'])['test']
assert job['ticket']==ticket and job['camera']['ip']==camera['ip']
post(s,'camResult',dict(ticket=ticket),404,token=tenants[1]['token'])
post(s,'save',dict(tank=tb),404,token=tenants[0]['token'])
post(s,'regions',dict(tank=ta),404,token=tenants[1]['token'])
assert post(s,'tick',{},token=tenants[0]['token'])['ok']
# A stored image must also be inaccessible by its direct identifier.
import cv2
import base64
image=cv2.imread(str(Path(photos)/'middle.png'))
ok,buf=cv2.imencode('.jpg',image)
assert ok
body=dict(tank=ta,uid=uuid.uuid4().hex,image=base64.b64encode(buf).decode(),
          vision=dict(size=.5,cx=.48,cy=.65,top=.4,bottom=.9,flow=True,jets=[True,None]))
rid=post(sa,'save',body)['id']
get(sa,'photo',id=rid)
get(sb,'photo',404,id=rid)
get(platform,'photo',id=rid)
print('Multi-tenant: cadastros, isolamento, fotos, câmeras e coletores OK')
