param([ValidateRange(1, 65535)][int]$Port = 5432)

$ErrorActionPreference = 'Stop'
$backend = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$appEnv = Join-Path $backend '.env'
$exists = Test-Path -LiteralPath $appEnv
$original = if ($exists) { [IO.File]::ReadAllText($appEnv) } else { '' }
$settings = [ordered]@{
    DATABASE_URL = @('agrismart_app', 'agrismart')
    MIGRATION_DATABASE_URL = @('agrismart_migrator', 'agrismart')
    TEST_DATABASE_URL = @('agrismart_test_owner', 'agrismart_test')
}

$lines = foreach ($name in $settings.Keys) {
    if ($original -match "(?m)^\s*(?:export\s+)?$name\s*=") {
        Write-Host "Keeping existing $name."
        continue
    }

    $role, $database = $settings[$name]
    $password = Read-Host -AsSecureString "Existing password for $role"
    try {
        if ($password.Length -eq 0) { throw 'Enter a nonempty password.' }
        $plain = [Net.NetworkCredential]::new('', $password).Password
        $encoded = [Uri]::EscapeDataString($plain)
        "$name=postgresql+psycopg://${role}:${encoded}@127.0.0.1:$Port/$database"
    } finally {
        $password.Dispose()
    }
}

if (-not $lines) {
    Write-Host 'All three database settings are already in backend/.env.'
    return
}

$temp = Join-Path $backend ('.env.tmp.' + [Guid]::NewGuid().ToString('N'))
try {
    $newline = [Environment]::NewLine
    $content = $original + $newline + ($lines -join $newline) + $newline
    [IO.File]::WriteAllText($temp, $content, [Text.UTF8Encoding]::new($false))
    if ($exists) {
        if ([IO.File]::ReadAllText($appEnv) -cne $original) {
            throw 'backend/.env changed during password entry. Run the script again.'
        }
        $backup = Join-Path $backend ('.env.before-phase5a.' + [Guid]::NewGuid().ToString('N'))
        [IO.File]::Replace($temp, $appEnv, $backup)
        Write-Host 'Saved the previous contents in an ignored .env.before-phase5a file.'
    } else {
        [IO.File]::Move($temp, $appEnv)
    }
    Write-Host 'Saved the missing database settings in backend/.env.'
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
