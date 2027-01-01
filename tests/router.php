<?php
if(PHP_SAPI!=='cli-server')exit;
if(in_array(basename($_SERVER['SCRIPT_NAME']),['local.php','core.php','camera_helpers.php'])){
    http_response_code(403);exit;
}
return false;
