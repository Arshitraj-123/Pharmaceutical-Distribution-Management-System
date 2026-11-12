<?php
// API Reverse Proxy Bridge with Diagnostics for Hostinger

// If diagnostic query parameter is present, return system network diagnostics
if (isset($_GET['__diag'])) {
    header('Content-Type: application/json');
    $ports = [3000, 3001, 4000, 5000, 8000, 8080];
    $openPorts = [];
    foreach ($ports as $p) {
        $fp = @fsockopen('127.0.0.1', $p, $errno, $errstr, 0.2);
        if ($fp) {
            $openPorts[] = $p;
            fclose($fp);
        }
    }
    
    // Check listening ports from /proc/net/tcp
    $listeningHexPorts = [];
    if (@file_exists('/proc/net/tcp')) {
        $lines = @file('/proc/net/tcp');
        if ($lines) {
            foreach ($lines as $line) {
                $parts = preg_split('/\s+/', trim($line));
                if (count($parts) >= 4 && $parts[3] === '0A') { // 0A = TCP_LISTEN
                    $local = explode(':', $parts[1]);
                    if (count($local) === 2) {
                        $listeningHexPorts[] = hexdec($local[1]);
                    }
                }
            }
        }
    }
    
    // Check sockets in /tmp
    $tmpSockets = [];
    if (@is_dir('/tmp')) {
        $files = @scandir('/tmp');
        if ($files) {
            foreach ($files as $f) {
                if ($f !== '.' && $f !== '..') {
                    $tmpSockets[] = $f;
                }
            }
        }
    }

    echo json_encode([
        'openPorts' => $openPorts,
        'listeningHexPorts' => array_values(array_unique($listeningHexPorts)),
        'tmpSockets' => array_slice($tmpSockets, 0, 20),
        'server' => [
            'SERVER_ADDR' => $_SERVER['SERVER_ADDR'] ?? null,
            'REMOTE_ADDR' => $_SERVER['REMOTE_ADDR'] ?? null,
            'HOSTNAME' => gethostname(),
            'PHP_OS' => PHP_OS
        ]
    ], JSON_PRETTY_PRINT);
    exit;
}

$targetHost = 'http://127.0.0.1:3000';

// Extract requested path
$path = isset($_GET['__api_path']) ? $_GET['__api_path'] : '';
$targetUrl = $targetHost . '/api/' . ltrim($path, '/');

// Forward original query parameters
$queryParams = $_GET;
unset($queryParams['__api_path']);
if (!empty($queryParams)) {
    $targetUrl .= (strpos($targetUrl, '?') === false ? '?' : '&') . http_build_query($queryParams);
}

$ch = curl_init($targetUrl);

// Forward HTTP method
$method = $_SERVER['REQUEST_METHOD'];
curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);

// Forward request headers
$headers = [];
$incomingHeaders = function_exists('getallheaders') ? getallheaders() : [];
foreach ($incomingHeaders as $key => $val) {
    $lower = strtolower($key);
    if ($lower !== 'host' && $lower !== 'content-length') {
        $headers[] = "$key: $val";
    }
}
curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

// Forward request body
if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'])) {
    $input = file_get_contents('php://input');
    if (!empty($input)) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, $input);
    }
}

curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HEADER, true);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
curl_setopt($ch, CURLOPT_TIMEOUT, 30);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 3);

$rawResponse = curl_exec($ch);

if ($rawResponse === false) {
    $curlErr = curl_error($ch);
    $curlErrNo = curl_errno($ch);
    curl_close($ch);
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode([
        'code' => 'BACKEND_UNREACHABLE',
        'message' => 'Unable to connect to Node.js backend on port 3000.',
        'details' => $curlErr,
        'errno' => $curlErrNo
    ]);
    exit;
}

$headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$responseHeaders = substr($rawResponse, 0, $headerSize);
$responseBody = substr($rawResponse, $headerSize);

http_response_code($httpCode);

$headerLines = explode("\r\n", $responseHeaders);
foreach ($headerLines as $line) {
    if (stripos($line, 'Transfer-Encoding:') === 0) continue;
    if (stripos($line, 'Connection:') === 0) continue;
    if (stripos($line, 'HTTP/') === 0) continue;
    if (!empty(trim($line))) {
        header($line, false);
    }
}

echo $responseBody;
