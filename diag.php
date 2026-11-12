<?php
header('Content-Type: application/json');

$domainPath = '/home/u777107112/domains/aadyamedicineagencies.com';
$results = [
    'domainPath_exists' => is_dir($domainPath),
    'domain_contents' => is_dir($domainPath) ? scandir($domainPath) : [],
];

$hbuildsPath = $domainPath . '/hbuilds';
if (is_dir($hbuildsPath)) {
    $results['hbuilds_contents'] = scandir($hbuildsPath);
    if (is_dir($hbuildsPath . '/current')) {
        $results['current_contents'] = scandir($hbuildsPath . '/current');
    }
}

// Check for any .htaccess backup or template
$pub = $domainPath . '/public_html';
if (is_dir($pub)) {
    $files = scandir($pub);
    $htaccessFiles = array_filter($files, function($f) {
        return strpos($f, 'htaccess') !== false;
    });
    $results['htaccess_files_in_public_html'] = array_values($htaccessFiles);
}

echo json_encode($results, JSON_PRETTY_PRINT);
