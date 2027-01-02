<?php
if(PHP_SAPI!=='cli')exit;
require __DIR__.'/web/core.php';
$c=require __DIR__.'/web/local.php';
$db=new PDO($c['dsn'],$c['user'],$c['password']);
$db->exec(file_get_contents(__DIR__.'/schema.sql'));
$db->exec(file_get_contents(__DIR__.'/zap-schema.sql'));
require __DIR__.'/migrate-tenants.php';
migrateTenants($db);
if(!one('SELECT id FROM tanks LIMIT 1'))sql('INSERT INTO tanks(name,settings) VALUES(?,?)','Caixa Vale 01',json_encode(defaults()));
if(!one('SELECT id FROM users LIMIT 1')){
    $pass=getenv('VALE_ADMIN')?:bin2hex(random_bytes(12));
    if(strlen($pass)<12)exit("Senha curta\n");
    sql('INSERT INTO users(login,secret,role) VALUES(?,?,?)','admin',password_hash($pass,PASSWORD_DEFAULT),'admin');
    if(!getenv('VALE_ADMIN'))echo 'admin / '.$pass.PHP_EOL;
}
echo "Instalação concluída\n";
