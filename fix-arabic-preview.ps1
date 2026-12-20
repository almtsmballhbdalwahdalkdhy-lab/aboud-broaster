$ErrorActionPreference = "Stop"

$file = ".\artifacts\aboud-broaster-cart\src\App.tsx"
$path = (Resolve-Path $file).Path
$utf8 = [System.Text.Encoding]::UTF8
$content = [System.IO.File]::ReadAllText($path, $utf8)

$enc = [System.Text.Encoding]::GetEncoding(
    1256,
    [System.Text.EncoderExceptionFallback]::new(),
    [System.Text.DecoderExceptionFallback]::new()
)

$count = 0
$pattern = "'([^'\r\n]*)'"

$fixed = [regex]::Replace(
    $content,
    $pattern,
    [System.Text.RegularExpressions.MatchEvaluator]{
        param($m)
        $old = $m.Groups[1].Value

        if ($old -match '[\u0637\u0638]') {
            try {
                $new = [System.Text.Encoding]::UTF8.GetString(
                    $enc.GetBytes($old)
                )

                if (
                    $new -match '[\u0600-\u06FF]' -and
                    $new -ne $old -and
                    $new -notmatch '\uFFFD'
                ) {
                    $script:count++
                    return "'" + $new + "'"
                }
            }
            catch {}
        }

        return $m.Value
    }
)

Write-Host "Candidate count: $count"

if ($count -eq 0) {
    Write-Host "Nothing changed."
    exit
}

$backup = "$path.before-arabic-repair"
Copy-Item $path $backup -Force

[System.IO.File]::WriteAllText(
    $path,
    $fixed,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host "Repair completed."
Write-Host "Backup created."