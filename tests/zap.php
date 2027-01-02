<?php
if(PHP_SAPI!=='cli'||!isset($argv[1])||!str_contains($argv[1],'_qa'))exit(1);
$c=require $argv[1];
require __DIR__.'/../web/core.php';
require __DIR__.'/../web/camera_helpers.php';
$db=new PDO($c['dsn'],$c['user'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$db->beginTransaction();
try{
    sql('INSERT INTO tenants(name) VALUES(?)','QA Zap '.bin2hex(random_bytes(8)));
    $tenant=(int)$db->lastInsertId();
    $secret=sealCamera(['token'=>'token-de-teste'],'zap-'.$tenant);
    sql('INSERT INTO zap_settings VALUES(?,?,?,?,?,?,?)',$tenant,1,'5511999999999','status','pt_BR','[]',$secret);
    if(zapConfig($tenant)['token']!=='token-de-teste')throw new Exception('Criptografia');
    sql('INSERT INTO tanks(tenant,name,settings) VALUES(?,?,?)',$tenant,'QA',json_encode(defaults()));
    $tank=(int)$db->lastInsertId();
    sql('INSERT INTO alerts(tank,kind,started) VALUES(?,?,?)',$tank,'Teste',time());
    $alert=(int)$db->lastInsertId();
    zapEnqueue($tenant,$alert,'aberto');zapEnqueue($tenant,$alert,'aberto');zapEnqueue($tenant,$alert,'encerrado');
    if((int)one('SELECT COUNT(*) n FROM zap_outbox WHERE tenant=?',$tenant)['n']!==2)throw new Exception('Duplicação');
    echo "Zap: criptografia, isolamento e deduplicação OK\n";
}finally{$db->rollBack();}
