param(
    [string]$ApiBase = "http://localhost:8080",
    [string]$Email = "passenger@flightops.dev",
    [string]$Password = "Password123!",
    [int]$FlightId,
    [string]$FlightDate = "2026-02-10",
    [string]$SeatNo = "3A",
    [int]$Requests = 50
)

$loginBody = @{ email = $Email; password = $Password } | ConvertTo-Json -Compress
$tmpLogin = [System.IO.Path]::GetTempFileName()
[System.IO.File]::WriteAllText($tmpLogin, $loginBody, [System.Text.UTF8Encoding]::new($false))
$token = (curl.exe -s -X POST -H "Content-Type: application/json" --data-binary "@$tmpLogin" "$ApiBase/api/auth/login" | ConvertFrom-Json).token
Remove-Item $tmpLogin -Force

$winKey = "race-$FlightId-$FlightDate-$SeatNo-winner"
$jobs = 1..$Requests | ForEach-Object {
    $idx = $_
    $key = if ($idx -eq 1) { $winKey } else { "race-$FlightId-$FlightDate-$SeatNo-$idx" }
    Start-Job -ScriptBlock {
        param($base, $tok, $fid, $fdate, $seat, $reqKey)
        $body = @{ flightId = $fid; flightDate = $fdate; seatNo = $seat; requestKey = $reqKey } | ConvertTo-Json -Compress
        $tmp = [System.IO.Path]::GetTempFileName()
        [System.IO.File]::WriteAllText($tmp, $body, [System.Text.UTF8Encoding]::new($false))
        $out = curl.exe -s -w "`n%{http_code}" -X POST -H "Authorization: Bearer $tok" -H "Content-Type: application/json" --data-binary "@$tmp" "$base/api/bookings"
        Remove-Item $tmp -Force
        $lines = $out -split "`n"
        [PSCustomObject]@{ Code = $lines[-1]; Body = ($lines[0..($lines.Count-2)] -join "") }
    } -ArgumentList $ApiBase, $token, $FlightId, $FlightDate, $SeatNo, $key
}

$results = $jobs | Wait-Job | Receive-Job
$jobs | Remove-Job
$results | Group-Object Code | Select-Object Name, Count | Format-Table -AutoSize

# Idempotency replay check
$replayBody = @{ flightId = $FlightId; flightDate = $FlightDate; seatNo = $SeatNo; requestKey = $winKey } | ConvertTo-Json -Compress
$tmpReplay = [System.IO.Path]::GetTempFileName()
[System.IO.File]::WriteAllText($tmpReplay, $replayBody, [System.Text.UTF8Encoding]::new($false))
Write-Output "Idempotency replay:"
curl.exe -s -X POST -H "Authorization: Bearer $token" -H "Content-Type: application/json" --data-binary "@$tmpReplay" "$ApiBase/api/bookings"
Write-Output ""
Remove-Item $tmpReplay -Force