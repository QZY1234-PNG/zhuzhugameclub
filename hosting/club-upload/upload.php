<?php
// PHP 7.4+. Deploy this folder to /wwwroot/club-upload/.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function reply($code, $data) { http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
$origin = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
$allowed = 'https://qzy1234-png.github.io';
if ($origin !== '' && $origin !== $allowed) reply(403, array('error'=>'不允许此网站调用上传接口'));
if ($origin === $allowed) { header('Access-Control-Allow-Origin: '.$allowed); header('Vary: Origin'); }
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: X-Upload-Key');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
$cfgPath = __DIR__.'/config.php';
$config = is_file($cfgPath) ? require($cfgPath) : array();
$hash = isset($config['token_hash']) ? $config['token_hash'] : '';
$ready = is_string($hash) && preg_match('/^[a-f0-9]{64}$/D', $hash);
if ($_SERVER['REQUEST_METHOD'] === 'GET') reply(200, array('configured'=>(bool)$ready, 'service'=>'club-image-upload', 'version'=>1));
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405, array('error'=>'仅支持 POST 上传'));
if (!$ready) reply(503, array('error'=>'请先生成并上传 config.php 配置文件'));
$key = isset($_SERVER['HTTP_X_UPLOAD_KEY']) ? $_SERVER['HTTP_X_UPLOAD_KEY'] : '';
if (!is_string($key) || strlen($key)>256 || !hash_equals($hash, hash('sha256', $key))) reply(401, array('error'=>'国内图片上传口令不正确'));
$directory = dirname(__DIR__).'/club-images';
if (!is_dir($directory) && !mkdir($directory, 0755, true)) reply(500, array('error'=>'无法创建 club-images 文件夹'));
if (!is_writable($directory)) reply(500, array('error'=>'club-images 文件夹不可写，请在主机面板检查权限'));
if (isset($_POST['action']) && $_POST['action'] === 'check') reply(200, array('ok'=>true));
if ((int)(isset($_SERVER['CONTENT_LENGTH']) ? $_SERVER['CONTENT_LENGTH'] : 0)>6*1024*1024) reply(413,array('error'=>'图片超过上传大小限制'));
if (!isset($_FILES['image']) || !is_array($_FILES['image']) || is_array($_FILES['image']['error'])) reply(400, array('error'=>'未收到图片，请检查 PHP 上传大小限制'));
$file = $_FILES['image'];
if ($file['error'] !== UPLOAD_ERR_OK) reply(400, array('error'=>'上传失败，请检查主机 PHP 的 upload_max_filesize 和 post_max_size'));
if ($file['size']<=0 || $file['size']>5*1024*1024 || !is_uploaded_file($file['tmp_name'])) reply(413, array('error'=>'图片必须小于 5MB'));
$info = @getimagesize($file['tmp_name']);
$types = array('image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif');
if (!$info || !isset($info['mime']) || !isset($types[$info['mime']])) reply(415, array('error'=>'只允许 JPG、PNG、WebP、GIF 图片，不支持 SVG'));
if ($info[0]<=0 || $info[1]<=0 || $info[0]*$info[1]>40000000) reply(413,array('error'=>'图片尺寸过大'));
$name = hash_file('sha256', $file['tmp_name']).'.'.$types[$info['mime']];
$dest = $directory.'/'.$name;
// Never trust client filenames. Keep an already uploaded content hash unchanged.
if (!is_file($dest) && !move_uploaded_file($file['tmp_name'], $dest)) reply(500, array('error'=>'图片写入失败'));
@chmod($dest, 0644);
reply(200,array('url'=>'https://zhuzhuclub.com/club-images/'.$name));
