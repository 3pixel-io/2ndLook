# Vertex AI 접근 진단: 결제 상태와 모델별 호출 가능 여부를 확인한다
# 실행: powershell -ExecutionPolicy Bypass -File scripts\vertex_check.ps1
$P = "project-f77445c2-cd13-4b42-aad"
# Windows PowerShell 5.1은 "Expect: 100-continue" 헤더를 붙여서 구글이 417로 거절함 → 끈다
[System.Net.ServicePointManager]::Expect100Continue = $false
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "=== 1. API ==="
gcloud services list --enabled --project $P | Select-String "aiplatform"

Write-Host "`n=== 2. 결제 ==="
gcloud billing projects describe $P

Write-Host "`n=== 3. 모델별 호출 ==="
$t = (gcloud auth application-default print-access-token).Trim()
$b = '{"contents":[{"role":"user","parts":[{"text":"hi"}]}]}'
foreach ($m in @("gemini-3.6-flash", "gemini-3.5-flash", "gemini-2.5-flash")) {
  $u = "https://aiplatform.googleapis.com/v1/projects/$P/locations/global/publishers/google/models/${m}:generateContent"
  try {
    Invoke-RestMethod -Method Post -Uri $u -Headers @{ Authorization = "Bearer $t" } -ContentType "application/json" -Body $b | Out-Null
    Write-Host "$m : OK"
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    $msg = "$($_.ErrorDetails.Message)" -replace "\s+", " "
    if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) }
    Write-Host "$m : $code $msg"
  }
}
