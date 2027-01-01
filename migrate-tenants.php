<?php
// Executado pelo instalador ou pelo terminal durante a atualização.
if(PHP_SAPI!=='cli')exit;
function migrateTenants(PDO $db){
    $has=function($table,$column)use($db){
        $q=$db->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?');
        $q->execute([$table,$column]);return (bool)$q->fetchColumn();
    };
    if(!$has('users','tenant')){
        $db->exec('ALTER TABLE users ADD COLUMN tenant INT NULL');
    }
    $db->exec("UPDATE users SET tenant=1 WHERE tenant IS NULL AND role<>'admin'");
    if(!$has('tanks','tenant'))$db->exec('ALTER TABLE tanks ADD COLUMN tenant INT NOT NULL DEFAULT 1');
    $indexes=[];
    foreach($db->query('SHOW INDEX FROM tanks')->fetchAll(PDO::FETCH_ASSOC) as $r)
        if(!$r['Non_unique'])$indexes[$r['Key_name']][(int)$r['Seq_in_index']]=$r['Column_name'];
    if(!isset($indexes['tenant_name']))$db->exec('ALTER TABLE tanks ADD UNIQUE KEY tenant_name(tenant,name)');
    foreach($indexes as $key=>$cols){
        if(array_values($cols)===['name'])$db->exec('ALTER TABLE tanks DROP INDEX `'.str_replace('`','``',$key).'`');
    }
}
if(isset($argv[1])&&$argv[1]==='--run'){
    $c=require __DIR__.'/web/local.php';
    $db=new PDO($c['dsn'],$c['user'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    $db->exec(file_get_contents(__DIR__.'/schema.sql'));
    migrateTenants($db);
    echo "Migração concluída\n";
}
