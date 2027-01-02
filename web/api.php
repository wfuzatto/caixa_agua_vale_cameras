<?php
declare(strict_types=1);
require __DIR__.'/core.php';
require __DIR__.'/camera_helpers.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors','0');
set_exception_handler(function(Throwable $e){
    error_log('Monitor: '.get_class($e).' '.$e->getCode().' linha '.$e->getLine());
    fail('Falha interna. Confira o registro PHP.',500);
});
function out($v){global $db;if($db->inTransaction())$db->commit();echo json_encode($v);exit;}
if(!is_file(__DIR__.'/local.php'))fail('Configure local.php',503);
$c=require __DIR__.'/local.php';
$db=new PDO($c['dsn'],$c['user'],$c['password'],[PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
$action=$_GET['action']??'state';
$post=$_SERVER['REQUEST_METHOD']==='POST';
if(($_SERVER['CONTENT_LENGTH']??0)>3000000)fail('Foto grande demais',413);
$in=$post?json_decode(file_get_contents('php://input'),true):$_GET;
if(!is_array($in))fail('Dados inválidos');
$agent=isset($_SERVER['HTTP_X_COLLECTOR']);
$scope=null;
if($agent){
    $token=$_SERVER['HTTP_X_COLLECTOR'];
    if(strlen($c['token'])<32||!in_array($action,['regions','save','tick','notifyTick','camPoll','camResult']))fail('Coletor não autorizado',403);
    if(hash_equals($c['token'],$token)){
        $scope=1;
    }else{
        $tenant=one('SELECT id FROM tenants WHERE collector_hash=?',hash('sha256',$token));
        if(!$tenant)fail('Coletor não autorizado',403);
        $scope=(int)$tenant['id'];
    }
    $role='coletor';
}else{
    session_name('vale_nivel');
    session_set_cookie_params(['httponly'=>true,'secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','samesite'=>'Strict','path'=>dirname($_SERVER['SCRIPT_NAME'])]);
    session_start();
    if($post&&($_SERVER['HTTP_X_MONITOR']??'')!=='1')fail('Requisição inválida',403);
    if($action==='login'&&$post){
        $u=one('SELECT * FROM users WHERE login=?',$in['login']??'');
        if(!$u||!password_verify($in['password']??'',$u['secret'])){usleep(500000);fail('Usuário ou senha incorretos',401);}
        session_regenerate_id(true);
        $_SESSION=['login'=>$u['login']];
        out(['ok'=>true]);
    }
    if(!isset($_SESSION['login']))fail('Entre para continuar',401);
    $account=one('SELECT * FROM users WHERE login=?',$_SESSION['login']);
    if(!$account)fail('Entre para continuar',401);
    if($action==='logout'&&$post){session_destroy();out(['ok'=>true]);}
    $role=$account['role'];
    // A conta inicial da plataforma é o administrador master.
    // O ID físico desta conta é 1 na instalação existente.
    $isMaster=(int)$account['id']===1&&$account['tenant']===null&&$role==='admin';
    $scope=$isMaster?null:(int)($account['tenant']??0);
    if($scope===0)fail('Empresa não configurada',403);
    session_write_close();
}
function requireTankScope($id){
    global $scope;
    $t=one('SELECT tenant FROM tanks WHERE id=?',$id);
    if(!$t||($scope!==null&&(int)$t['tenant']!==$scope))fail('Caixa não encontrada',404);
}
function selectedTenant(){
    global $scope,$in;
    $id=$scope??(int)($in['tenant']??1);
    if(!one('SELECT id FROM tenants WHERE id=?',$id))fail('Empresa inválida',404);
    return $id;
}
if(!$post&&in_array($action,['context','tenant','user','create'],true))fail('Use POST',405);
$master=!$agent&&$isMaster;
if($action==='tenant'&&!$master)fail('Cadastro de empresas exclusivo do admin master',403);
if(in_array($action,['user','create'],true)&&$role!=='admin')fail('Acesso restrito',403);
if($action==='context'){
    $tenant=selectedTenant();
    $tenants=$scope===null?sql('SELECT id,name FROM tenants ORDER BY name')->fetchAll():sql('SELECT id,name FROM tenants WHERE id=?',$scope)->fetchAll();
    $tanks=sql('SELECT id,name FROM tanks WHERE tenant=? ORDER BY name',$tenant)->fetchAll();
    out(compact('tenant','tenants','tanks','role')+['platform'=>$master,'login'=>$_SESSION['login']]);
}
if($action==='tenant'&&$master){
    $name=trim($in['name']??'');
    if(!$name||strlen($name)>100||one('SELECT id FROM tenants WHERE name=?',$name))fail('Nome de empresa inválido ou já utilizado');
    $token=bin2hex(random_bytes(32));
    sql('INSERT INTO tenants(name,collector_hash) VALUES(?,?)',$name,hash('sha256',$token));
    $id=(int)$db->lastInsertId();
    audit(0,'Empresa criada',['id'=>$id,'nome'=>$name]);
    out(['id'=>$id,'token'=>$token]);
}
if(!in_array($action,['login','logout','context','tenant','user','create','tick','notifyTick','zapConfig','zapSave','zapTemplates','zapDisable','camPoll','camResult','photo'],true))
    requireTankScope((int)($in['tank']??1));
if(!in_array($action,['state','photo','regions','tick','csv','history'])&&!$post)fail('Use POST',405);
if(in_array($action,['camPoll','camResult'],true)&&!$agent)fail('Acesso restrito',403);
if($action==='notifyTick'){
    if(!$agent)fail('Acesso restrito',403);
    foreach(sql('SELECT id FROM tanks WHERE tenant=?',$scope)->fetchAll() as $item){
        $db->beginTransaction();
        $tank=one('SELECT * FROM tanks WHERE id=? FOR UPDATE',$item['id']);
        evaluate($tank['id'],json_decode($tank['settings'],true),recent($tank['id'],$tank['version']),time());
        $db->commit();
    }
    zapDispatch($scope);out(['ok'=>true]);
}
if(in_array($action,['zapConfig','zapSave','zapTemplates','zapDisable'],true)){
    if($agent||$role!=='admin'||!$post)fail('Acesso restrito',403);
    $tenant=selectedTenant();
    if($action==='zapDisable'){
        $db->beginTransaction();
        sql('UPDATE zap_settings SET enabled=0 WHERE tenant=?',$tenant);
        sql("UPDATE zap_outbox SET status='cancelled' WHERE tenant=? AND status='pending'",$tenant);
        out(['ok'=>true]);
    }
    $cfg=zapConfig($tenant);
    if($action==='zapConfig'){
        $cfg['hasToken']=!empty($cfg['token']);unset($cfg['token']);
        $cfg['deliveries']=sql('SELECT o.event,o.status,o.created,o.sent,o.error,o.attempts,a.kind FROM zap_outbox o JOIN alerts a ON a.id=o.alert_id WHERE o.tenant=? ORDER BY o.id DESC LIMIT 30',$tenant)->fetchAll();
        out($cfg);
    }
    $token=trim($in['token']??'')?:($cfg['token']??'');
    if(!preg_match('/^[A-Za-z0-9_.-]{12,512}$/D',$token))fail('Informe um token ZapAPI válido.');
    try{$templates=zapTemplates($token);}
    catch(Throwable $e){fail($e instanceof RuntimeException?$e->getMessage():'Falha ao consultar ZapAPI.',502);}
    if($action==='zapTemplates'){
        out(['templates'=>array_map(fn($t)=>['name'=>$t['name'],'language'=>$t['language'],
            'components'=>$t['components']??[]],$templates)]);
    }
    $enabled=!empty($in['enabled']);
    $dest=preg_replace('/[\\s()+-]/','',trim($in['destination']??''));
    $name=trim($in['template']??'');$lang=trim($in['language']??'pt_BR');
    $vars=$in['variables']??[];
    if(!preg_match('/^\d{10,15}$/D',$dest)||!preg_match('/^[a-z0-9_]{1,100}$/D',$name)||
       !preg_match('/^[a-zA-Z_]{2,16}$/D',$lang)||!is_array($vars)||!array_is_list($vars)||count($vars)>4)
        fail('Confira destino com DDI, template e idioma.');
    foreach($vars as $v)if(!in_array($v,['caixa','alerta','status','data'],true))fail('Variável inválida.');
    $approved=null;
    foreach($templates as $t)if($t['name']===$name&&$t['language']===$lang)$approved=$t;
    if(!$approved)fail('Template não aprovado para este número e idioma.');
    $body='';$unsupported=false;
    foreach($approved['components']??[] as $part){
        $type=strtoupper($part['type']??'');
        if($type==='BODY')$body=$part['text']??'';
        elseif(($type==='HEADER'&&str_contains($part['text']??'','{{'))||
            ($type==='HEADER'&&strtoupper($part['format']??'TEXT')!=='TEXT')||
            ($type==='BUTTONS'&&str_contains(json_encode($part),'{{'))) $unsupported=true;
    }
    preg_match_all('/\{\{(\d+)\}\}/',$body,$matches);
    $count=$matches[1]?max(array_map('intval',$matches[1])):0;
    if($unsupported||$count!==count($vars))fail('Configure as variáveis do corpo na ordem do template. Cabeçalhos e botões dinâmicos não são suportados.');
    $secret=sealCamera(['token'=>$token],'zap-'.$tenant);
    sql('INSERT INTO zap_settings(tenant,enabled,destination,template,language,variables,secret) VALUES(?,?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE enabled=VALUES(enabled),destination=VALUES(destination),template=VALUES(template),
        language=VALUES(language),variables=VALUES(variables),secret=VALUES(secret)',
        $tenant,(int)$enabled,$dest,$name,$lang,json_encode($vars),$secret);
    out(['ok'=>true]);
}
if(str_starts_with($action,'cam'))require __DIR__.'/cameras.php';
if($action==='photo'){
    $r=one('SELECT tank FROM readings WHERE id=?',(int)($in['id']??0));
    if(!$r)fail('Foto indisponível',404);
    requireTankScope($r['tank']);
    $row=one('SELECT image FROM photos WHERE reading_id=?',(int)($in['id']??0));
    if(!$row)fail('Foto expirada',404);
    header('Content-Type: image/jpeg');echo $row['image'];exit;
}
if($action==='user'&&$role==='admin'){
    $tenant=selectedTenant();
    if(!preg_match('/^[a-zA-Z0-9_.-]{3,50}$/D',$in['login'])||strlen($in['password'])<12||!in_array($in['role'],['admin','tecnico','operador'],true))fail('Confira usuário, perfil e senha de 12 caracteres');
    if(one('SELECT id FROM users WHERE login=?',$in['login']))fail('Login já utilizado');
    sql('INSERT INTO users(login,secret,role,tenant) VALUES(?,?,?,?)',$in['login'],password_hash($in['password'],PASSWORD_DEFAULT),$in['role'],$tenant);
    audit(0,'Usuário criado',$in['login']);out(['ok'=>true]);
}
if($action==='create'&&$role==='admin'){
    $tenant=selectedTenant();
    $name=trim($in['name']??'');
    if(!$name||strlen($name)>100||one('SELECT id FROM tanks WHERE tenant=? AND name=?',$tenant,$name))fail('Nome inválido ou já utilizado');
    $s=defaults();
    if(!isset($in['height'],$in['diameter'],$in['camera']))fail('Informe altura, diâmetro e câmera');
    {
        $height=filter_var($in['height'],FILTER_VALIDATE_FLOAT);
        $diameter=filter_var($in['diameter']??0,FILTER_VALIDATE_FLOAT);
        $capacity=filter_var($in['capacity']??0,FILTER_VALIDATE_FLOAT);
        if(!$height||$height<=0||!$diameter||$diameter<=0||!is_finite($height)||!is_finite($diameter))fail('Informe altura e diâmetro válidos');
        if(isset($in['capacity'])&&$in['capacity']!==''&&($capacity===false||$capacity<=0))fail('Capacidade inválida');
        if(!$capacity)$capacity=round(M_PI*$diameter*$diameter*$height*250);
        if($capacity<=0||!is_finite($capacity))fail('Capacidade inválida');
        $s['height']=$s['full']=$height;$s['diameter']=$diameter;$s['capacity']=$capacity;
        $s['points']=[[0.21667,0],[0.87292,$height]];
    }
    $camera=cameraSource($in['camera']);
    $db->beginTransaction();
    sql('INSERT INTO tanks(tenant,name,settings) VALUES(?,?,?)',$tenant,$name,json_encode($s));
    $id=(int)$db->lastInsertId();
    if($camera)sql('INSERT INTO cameras(tank,secret,enabled,rev) VALUES(?,?,0,0)',$id,sealCamera($camera,$id));
    audit($id,'Cadastro',$name);out(['id'=>$id]);
}
if($action==='tick'&&$agent){
    foreach(sql('SELECT id FROM tanks WHERE (? IS NULL OR tenant=?)',$scope,$scope)->fetchAll() as $x){
        $db->beginTransaction();$id=$x['id'];
        $tank=one('SELECT * FROM tanks WHERE id=? FOR UPDATE',$id);
        evaluate($id,json_decode($tank['settings'],true),recent($id,$tank['version']),time());$db->commit();
    }
    out(['ok'=>true]);
}
$id=(int)($in['tank']??1);
$db->beginTransaction();
$t=one('SELECT * FROM tanks WHERE id=? FOR UPDATE',$id);
if(!$t)fail('Caixa não encontrada',404);
$s=json_decode($t['settings'],true);$version=$t['version'];$now=time();
if($action==='simulate'){
    if(!$post||!in_array($role,['admin','tecnico'],true))fail('Acesso restrito',403);
    $v=$in['vision']??null;
    if(!is_array($v)||!is_numeric($v['size']??null)||$v['size']<=0||$v['size']>1)fail('Índice inválido');
    if(empty($s['geometry']))out(['pct'=>null,'reason'=>'Calibre as fotos de 0% e 100%.']);
    [$height,$liters,$pct,$reason]=measure((float)$v['size'],$s);
    out(compact('height','liters','pct','reason'));
}
if($action==='deletePhoto'){
    if(!$post||!in_array($role,['admin','tecnico'],true))fail('Acesso restrito',403);
    $rid=(int)($in['id']??0);
    if(!one('SELECT id FROM readings WHERE id=? AND tank=? FOR UPDATE',$rid,$id))
        fail('Registro indisponível',404);
    $level=in_array($rid,array_map('intval',$s['geometryRefs']??[]),true);
    $jet=in_array($rid,array_column($s['jetRefs']??[],'id'),true);
    $evidence=one('SELECT id FROM alerts WHERE tank=? AND evidence=? LIMIT 1',$id,$rid);
    if(($level||$jet||$evidence)&&empty($in['detach']))
        fail('Foto vinculada à calibração ou a um alerta. Confirme a remoção dos vínculos.',409);
    if($level||$jet){
        if($level){$s['geometry']=[];$s['geometryRefs']=[];}
        if($jet)$s['jetRefs']=[];
        audit($id,'Calibração ajustada por exclusão de foto',['foto'=>$rid]);
        sql('UPDATE tanks SET version=version+1,settings=? WHERE id=?',json_encode($s),$id);
    }
    if($evidence)sql('UPDATE alerts SET evidence=NULL WHERE tank=? AND evidence=?',$id,$rid);
    sql('DELETE FROM photos WHERE reading_id=?',$rid);
    audit($id,'Foto apagada',['foto'=>$rid,'calibracao'=>$level||$jet,'evidencia'=>(bool)$evidence]);
    out(['ok'=>true]);
}
if(in_array($action,['reanalysisList','reanalyze'],true)){
    if(!$post||!in_array($role,['admin','tecnico'],true))fail('Acesso restrito',403);
    if($action==='reanalysisList'){
        $rows=sql('SELECT r.id,r.ts,r.source FROM readings r JOIN photos p ON p.reading_id=r.id WHERE r.tank=? AND r.id>? ORDER BY r.id LIMIT 100',$id,(int)($in['after']??0))->fetchAll();
        out(['ids'=>array_column($rows,'id'),'photos'=>$rows,'version'=>$version]);
    }
    if(($in['version']??null)!=$version)fail('Calibração alterada. Reinicie a reanálise.',409);
    $rid=(int)($in['id']??0);
    $row=one('SELECT r.* FROM readings r JOIN photos p ON p.reading_id=r.id WHERE r.id=? AND r.tank=? FOR UPDATE',$rid,$id);
    if(!$row)fail('Foto indisponível',404);
    $old=json_decode($row['vision'],true);
    if(!empty($old['reviewed']))out(['skipped'=>true]);
    $v=$in['vision']??null;
    if(!is_array($v)||!array_key_exists('size',$v)||strlen(json_encode($v))>2000)fail('Análise inválida');
    if(!is_array($v['jets']??null)||count($v['jets'])!==2)fail('Fluxo inválido');
    foreach([$v['flow']??null,...$v['jets']] as $b)if($b!==null&&!is_bool($b))fail('Fluxo inválido');
    if($v['size']!==null){
        foreach(['size','cx','cy','top','bottom'] as $k)
            if(!is_numeric($v[$k]??null)||$v[$k]<0||$v[$k]>1)fail('Geometria inválida');
    }
    $v=array_intersect_key($v,array_flip(['size','cx','cy','top','bottom','reason','jets','flow','regions','fixedRegions','quality','algorithm']));
    $ref=array_search($rid,array_map('intval',$s['geometryRefs']??[]),true);
    if($ref!==false&&isset($s['geometry'][$ref])){
        $g=$s['geometry'][$ref];$v['size']=$g[2];$v['cx']=$g[0];$v['cy']=$g[1];
        $pic=one('SELECT image FROM photos WHERE reading_id=?',$rid);
        $dim=getimagesizefromstring($pic['image']);
        $ry=$g[3]*$dim[0]/$dim[1];
        $v['top']=max(0,$g[1]-$ry);$v['bottom']=min(1,$g[1]+$ry);
    }
    [$h,$l,$pct,$why]=readingValues($v,$s,true);
    audit($id,'Reanálise de foto',['foto'=>$rid,'anterior'=>$row,'versao'=>$version]);
    sql('UPDATE readings SET vision=?,height=?,liters=?,pct=?,reason=?,version=? WHERE id=?',json_encode($v),$h,$l,$pct,$why,$version,$rid);
    out(['ok'=>true]);
}
if($action==='regions')out(['regions'=>$s['regions'],'geometry'=>$s['geometry']??[],'jetRefs'=>$s['jetRefs']??[],'fixedRegions'=>$s['fixedRegions']??false,'version'=>$version]);
if($action==='config'&&in_array($role,['admin','tecnico'])){
    if(($in['version']??0)!=$version)fail('Configuração alterada, recarregue',409);
    $next=settings($in['settings']??null);
    foreach(array_merge($next['geometryRefs'],array_column($next['jetRefs'],'id')) as $rid){
        if(!one("SELECT r.id FROM readings r JOIN photos p ON p.reading_id=r.id WHERE r.id=? AND r.tank=?",$rid,$id))
            fail('Foto de calibração indisponível');
    }
    audit($id,'Calibração v'.$version,['antes'=>$s,'depois'=>$next]);
    sql('UPDATE tanks SET version=version+1,settings=? WHERE id=?',json_encode($next),$id);
    out(['ok'=>true]);
}
if($action==='ack'){
    sql('UPDATE alerts SET ack=?,ack_ts=? WHERE id=? AND tank=? AND ack IS NULL',$_SESSION['login'],$now,$in['id'],$id);
    audit($id,'Reconhecimento',$in['id']);out(['ok'=>true]);
}
if($action==='review'&&in_array($role,['admin','tecnico'])){
    $rid=(int)($in['id']??0);
    $r=one('SELECT * FROM readings WHERE tank=? AND id=?',$id,$rid);
    $note=trim($in['note']??'');
    $h=$in['height']??null;
    if(!$r||$r['version']!=$version||!is_numeric($h)||$h<0||$h>$s['height']||!$note||strlen($note)>400)fail('Confira altura, motivo e versão da leitura');
    $l=$s['table']?interpolate($h,$s['table']):$s['capacity']*$h/$s['height'];
    audit($id,'Revisão manual',['anterior'=>$r,'altura'=>$h,'motivo'=>$note]);
    $v=json_decode($r['vision'],true);
    $v['reviewed']=true;
    sql('UPDATE readings SET height=?,liters=?,pct=?,reason=NULL,vision=? WHERE id=?',$h,$l,levelPct((float)$h,$s),json_encode($v),$rid);
    out(['ok'=>true]);
}
if($action==='save'&&$role!=='operador'){
    $uid=$in['uid']??'';
    if(!preg_match('/^[a-f0-9]{32}$/D',$uid))fail('Identificador inválido');
    if($existing=one('SELECT id,tank FROM readings WHERE uid=?',$uid)){
        if((int)$existing['tank']!==$id)fail('Identificador já utilizado',409);
        out(['ok'=>true,'id'=>$existing['id'],'duplicate'=>true]);
    }
    $ts=$agent?(int)($in['ts']??0):$now;
    if($ts<=0||$ts>$now+30)fail('Relógio de captura inválido');
    $source=$agent?'camera':(!empty($in['reference'])?'referencia':'manual');
    $v=$in['vision']??[];
    if(!is_array($v)||!array_key_exists('size',$v)||count($v['jets']??[])!==2||strlen(json_encode($v))>1000)fail('Análise inválida');
    foreach([$v['flow']??null,...$v['jets']] as $b)if($b!==null&&!is_bool($b))fail('Estado inválido');
    if(!array_is_list($v['jets'])||!array_key_exists('flow',$v)||!is_string($v['reason']??'')||strlen($v['reason']??'')>155)fail('Campos inválidos');
    $v=array_intersect_key($v,array_flip(['size','cx','cy','top','bottom','reason','jets','flow','regions','fixedRegions','quality','algorithm']));
    if(isset($v['regions'])){
        if(!is_array($v['regions'])||count($v['regions'])>2)fail('Regiões inválidas');
        foreach($v['regions'] as $box){
            if(!is_array($box)||count($box)!==4)fail('Região inválida');
            foreach($box as $n)if(!is_numeric($n)||$n < -1||$n > 1)fail('Região inválida');
            if($box[0]>=$box[2]||$box[1]>=$box[3])fail('Região inválida');
        }
    }
    if($v['size']!==null)foreach(['size','cx','cy','top','bottom'] as $key)
        if(!is_numeric($v[$key]??null)||$v[$key]<0||$v[$key]>1)fail('Posição inválida');
    $image=base64_decode($in['image']??'',true);
    $info=$image?@getimagesizefromstring($image):false;
    if(!$info||$info[2]!==IMAGETYPE_JPEG||strlen($image)>1800000||$info[0]*$info[1]>4000000)fail('JPEG inválido');
    $digest=hash('sha256',$image);
    if($agent){
        if(isset($in['version'])&&(int)$in['version']!==$version)$v=['size'=>null,'flow'=>null,'jets'=>[null,null],'reason'=>'Revisar captura de calibração anterior'];
        if(isset($in['camera_rev'])){
            $camera=one('SELECT rev,enabled FROM cameras WHERE tank=?',$id);
            if(!$camera||!$camera['enabled']||$camera['rev']!=$in['camera_rev'])out(['ok'=>true,'discarded'=>true]);
        }
        $last=sql("SELECT digest FROM readings WHERE tank=? AND source='camera' AND ts<? ORDER BY ts DESC LIMIT 2",$id,$ts)->fetchAll(PDO::FETCH_COLUMN);
        if($last===[$digest,$digest])$v=['size'=>null,'flow'=>null,'jets'=>[null,null],'reason'=>'Imagem congelada'];
    }
    [$h,$l,$p,$why]=readingValues($v,$s,($v['algorithm']??0)===2);
    sql('INSERT INTO readings(uid,tank,ts,received,version,source,vision,height,liters,pct,reason,digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        $uid,$id,$ts,$now,$version,$source,json_encode($v),$h,$l,$p,$why,$digest);
    $rid=$db->lastInsertId();
    sql('INSERT INTO photos VALUES(?,?)',$rid,$image);
    if($source!=='referencia'){
        evaluate($id,$s,recent($id,$version),$now);
        if(random_int(1,30)===1 || $source==='manual'){
            $protected=array_merge(array_map('intval',$s['geometryRefs']??[]),array_column($s['jetRefs']??[],'id'));
            $keep=$protected?' AND r.id NOT IN ('.implode(',',$protected).')':'';
            sql("DELETE f FROM photos f JOIN readings r ON f.reading_id=r.id LEFT JOIN alerts a ON a.evidence=r.id
              WHERE r.tank=? AND r.ts<? AND r.source<>'referencia' AND a.id IS NULL
              AND (r.ts<? OR (r.source='camera' AND MOD(r.ts,900)>=?))".$keep,
              $id,$now-86400*min(2,$s['retention']),$now-86400*$s['retention'],$s['interval']);
        }
    }
    out(['ok'=>true,'id'=>$rid,'pct'=>$p,'reason'=>$why]);
}
$cols='r.id,r.ts,r.height,r.pct,r.liters,r.reason,r.source,r.version,r.vision,EXISTS(SELECT 1 FROM photos f WHERE f.reading_id=r.id) photo';
if($action==='csv'){
    $db->commit();
    header('Content-Type: text/csv; charset=utf-8');header('Content-Disposition: attachment; filename=nivel.csv');
    $stream=fopen('php://output','w');fwrite($stream,"\xEF\xBB\xBF");
    fputcsv($stream,['UTC','altura_m','litros','percentual','A','B','origem','versao'],';');
    $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
    $q=sql("SELECT ts,height,liters,pct,vision,source,version FROM readings WHERE tank=? AND source<>'referencia' ORDER BY ts",$id);
    while($r=$q->fetch()){
        $v=json_decode($r['vision'],true);
        fputcsv($stream,[gmdate('c',$r['ts']),$r['height'],$r['liters'],$r['pct'],...array_map(fn($j)=>$j===null?'?':(int)$j,$v['jets']),$r['source'],$r['version']],';');
    }exit;
}
if($action==='state'){
    $rows=recent($id,$version);
    [$stale,$trend]=evaluate($id,$s,$rows,$now);
    $hours=min(744,max(1,(int)($in['hours']??24)));
    $until=min($now+30,(int)($in['until']??$now+30));
    $since=max($until-744*3600,(int)($in['since']??$now-$hours*3600));
    if($since>=$until)fail('Período inválido');
    $history=sql("SELECT $cols FROM readings r WHERE tank=? AND source<>'referencia' AND ts BETWEEN ? AND ? ORDER BY ts DESC,id DESC LIMIT 45000",$id,$since,$until)->fetchAll();
    $refs=sql("SELECT $cols FROM readings r WHERE tank=? AND source='referencia' AND EXISTS(SELECT 1 FROM photos f WHERE f.reading_id=r.id) ORDER BY id DESC LIMIT 50",$id)->fetchAll();
    // Exibir os extremos calibrados como prévias, preservando o histórico operacional.
    foreach($refs as &$ref){
        $ref['height']=$ref['liters']=$ref['pct']=null;
        $idx=array_search((int)$ref['id'],array_map('intval',$s['geometryRefs']??[]),true);
        if($idx===false||empty($s['geometry'][$idx]))continue;
        $g=$s['geometry'][$idx];
        [$ref['height'],$ref['liters'],$ref['pct'],$ref['reason']]=measure((float)$g[2],$s);
        $v=json_decode($ref['vision'],true)?:[];
        $v['size']=$g[2];$v['cx']=$g[0];$v['cy']=$g[1];
        $dim=one('SELECT image FROM photos WHERE reading_id=?',$ref['id']);
        if($dim&&($d=getimagesizefromstring($dim['image']))){
            $ry=$g[3]*$d[0]/$d[1];
            $v['top']=max(0,$g[1]-$ry);$v['bottom']=min(1,$g[1]+$ry);
        }
        $ref['vision']=json_encode($v);
    }
    unset($ref);
    $last=one("SELECT $cols FROM readings r WHERE tank=? AND source<>'referencia' ORDER BY ts DESC,id DESC LIMIT 1",$id);
    $valid=one("SELECT $cols FROM readings r WHERE tank=? AND version=? AND source<>'referencia' AND pct IS NOT NULL ORDER BY ts DESC,id DESC LIMIT 1",$id,$version);
    $alerts=sql('SELECT * FROM alerts WHERE tank=? ORDER BY ended IS NULL DESC,id DESC LIMIT 100',$id)->fetchAll();
    $tanks=sql("SELECT t.id,t.name,r.pct,r.ts FROM tanks t LEFT JOIN readings r ON r.id=(SELECT id FROM readings WHERE tank=t.id AND source<>'referencia' ORDER BY ts DESC,id DESC LIMIT 1) WHERE t.tenant=? ORDER BY t.id",$t['tenant'])->fetchAll();
    $login=$_SESSION['login'];$name=$t['name'];
    out(compact('since','until','login','role','name','tanks','s','version','stale','trend','last','valid','history','refs','alerts','now'));
}
fail('Operação não permitida',403);
