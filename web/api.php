<?php
declare(strict_types=1);
require __DIR__.'/core.php';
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
if($agent){
    if(strlen($c['token'])<32||!hash_equals($c['token'],$_SERVER['HTTP_X_COLLECTOR'])||!in_array($action,['regions','save','tick','camPoll','camResult']))fail('Coletor não autorizado',403);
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
        $_SESSION=['role'=>$u['role'],'login'=>$u['login']];
        out(['ok'=>true]);
    }
    if(!isset($_SESSION['role']))fail('Entre para continuar',401);
    if($action==='logout'&&$post){session_destroy();out(['ok'=>true]);}
    $role=$_SESSION['role'];
    session_write_close();
}
if(!in_array($action,['state','photo','regions','tick','csv','history'])&&!$post)fail('Use POST',405);
if(str_starts_with($action,'cam'))require __DIR__.'/cameras.php';
if($action==='photo'){
    $row=one('SELECT image FROM photos WHERE reading_id=?',(int)($in['id']??0));
    if(!$row)fail('Foto expirada',404);
    header('Content-Type: image/jpeg');echo $row['image'];exit;
}
if($action==='user'&&$role==='admin'){
    if(!preg_match('/^[a-zA-Z0-9_.-]{3,50}$/D',$in['login'])||strlen($in['password'])<12||!in_array($in['role'],['admin','tecnico','operador'],true))fail('Confira usuário, perfil e senha de 12 caracteres');
    if(one('SELECT id FROM users WHERE login=?',$in['login']))fail('Login já utilizado');
    sql('INSERT INTO users(login,secret,role) VALUES(?,?,?)',$in['login'],password_hash($in['password'],PASSWORD_DEFAULT),$in['role']);
    audit(0,'Usuário criado',$in['login']);out(['ok'=>true]);
}
if($action==='create'&&$role==='admin'){
    $name=trim($in['name']??'');
    if(!$name||strlen($name)>100||one('SELECT id FROM tanks WHERE name=?',$name))fail('Nome inválido ou já utilizado');
    sql('INSERT INTO tanks(name,settings) VALUES(?,?)',$name,json_encode(defaults()));
    $id=$db->lastInsertId();audit($id,'Cadastro',$name);out(['id'=>$id]);
}
if($action==='tick'&&$agent){
    foreach(sql('SELECT id FROM tanks')->fetchAll() as $x){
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
if($action==='regions')out(['regions'=>$s['regions'],'geometry'=>$s['geometry']??[],'version'=>$version]);
if($action==='config'&&in_array($role,['admin','tecnico'])){
    if(($in['version']??0)!=$version)fail('Configuração alterada, recarregue',409);
    $next=settings($in['settings']??null);
    foreach($next['geometryRefs'] as $rid){
        if(!one("SELECT r.id FROM readings r JOIN photos p ON p.reading_id=r.id WHERE r.id=? AND r.tank=? AND r.source='referencia'",$rid,$id))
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
    if($existing=one('SELECT id FROM readings WHERE uid=?',$uid))out(['ok'=>true,'id'=>$existing['id'],'duplicate'=>true]);
    $ts=$agent?(int)($in['ts']??0):$now;
    if($ts<=0||$ts>$now+30)fail('Relógio de captura inválido');
    $source=$agent?'camera':(!empty($in['reference'])?'referencia':'manual');
    $v=$in['vision']??[];
    if(!is_array($v)||!array_key_exists('size',$v)||count($v['jets']??[])!==2||strlen(json_encode($v))>1000)fail('Análise inválida');
    foreach([$v['flow']??null,...$v['jets']] as $b)if($b!==null&&!is_bool($b))fail('Estado inválido');
    if(!array_is_list($v['jets'])||!array_key_exists('flow',$v)||!is_string($v['reason']??'')||strlen($v['reason']??'')>155)fail('Campos inválidos');
    $v=array_intersect_key($v,array_flip(['size','cx','cy','top','bottom','reason','jets','flow','regions','quality','algorithm']));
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
    if($source!=='referencia'&&($v['algorithm']??0)===2&&empty($s['geometry'])){
        $v['size']=null;$v['reason']='Marque as elipses de 0% e 100% na calibração';
    }
    [$h,$l,$p,$why]=$v['size']===null?[null,null,null,$v['reason']??'Inconclusivo']:measure($v['size'],$s);
    sql('INSERT INTO readings(uid,tank,ts,received,version,source,vision,height,liters,pct,reason,digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        $uid,$id,$ts,$now,$version,$source,json_encode($v),$h,$l,$p,$why,$digest);
    $rid=$db->lastInsertId();
    sql('INSERT INTO photos VALUES(?,?)',$rid,$image);
    if($source!=='referencia'){
        evaluate($id,$s,recent($id,$version),$now);
        if(random_int(1,30)===1 || $source==='manual'){
            sql("DELETE f FROM photos f JOIN readings r ON f.reading_id=r.id LEFT JOIN alerts a ON a.evidence=r.id
              WHERE r.tank=? AND r.ts<? AND r.source<>'referencia' AND a.id IS NULL
              AND (r.ts<? OR (r.source='camera' AND MOD(r.ts,900)>=?))",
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
    fputcsv($stream,['UTC','altura_m','litros','percentual','fluxo','A','B','origem','versao'],';');
    $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
    $q=sql("SELECT ts,height,liters,pct,vision,source,version FROM readings WHERE tank=? AND source<>'referencia' ORDER BY ts",$id);
    while($r=$q->fetch()){
        $v=json_decode($r['vision'],true);
        fputcsv($stream,[gmdate('c',$r['ts']),$r['height'],$r['liters'],$r['pct'],...array_map(fn($j)=>$j===null?'?':(int)$j,[$v['flow'],...$v['jets']]),$r['source'],$r['version']],';');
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
    $refs=sql("SELECT $cols FROM readings r WHERE tank=? AND source='referencia' ORDER BY id DESC LIMIT 50",$id)->fetchAll();
    $last=one("SELECT $cols FROM readings r WHERE tank=? AND source<>'referencia' ORDER BY ts DESC,id DESC LIMIT 1",$id);
    $valid=one("SELECT $cols FROM readings r WHERE tank=? AND version=? AND source<>'referencia' AND pct IS NOT NULL ORDER BY ts DESC,id DESC LIMIT 1",$id,$version);
    $alerts=sql('SELECT * FROM alerts WHERE tank=? ORDER BY ended IS NULL DESC,id DESC LIMIT 100',$id)->fetchAll();
    $tanks=sql("SELECT t.id,t.name,r.pct,r.ts FROM tanks t LEFT JOIN readings r ON r.id=(SELECT id FROM readings WHERE tank=t.id AND source<>'referencia' ORDER BY ts DESC,id DESC LIMIT 1) ORDER BY t.id")->fetchAll();
    $login=$_SESSION['login'];$name=$t['name'];
    out(compact('since','until','login','role','name','tanks','s','version','stale','trend','last','valid','history','refs','alerts','now'));
}
fail('Operação não permitida',403);
