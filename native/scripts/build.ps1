param([string]$OutputDirectory='F:\temp\codex\sigilwright-native-packages')
$ErrorActionPreference='Stop'
$nativeRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repoRoot=[IO.Path]::GetFullPath((Join-Path $nativeRoot '..'))
$changes=(& git -C $repoRoot status --porcelain -- native)
if($changes){throw 'Commit native source changes before packaging'}
if(-not $env:CARGO_HOME -and (Test-Path -LiteralPath 'D:\environment\cargo-circleart')){$env:CARGO_HOME='D:\environment\cargo-circleart'}
if(-not $env:CARGO_TARGET_DIR){$env:CARGO_TARGET_DIR='F:\temp\codex\sigilwright-native-target'}
$env:CARGO_INCREMENTAL='0'
& cargo build --manifest-path (Join-Path $nativeRoot 'Cargo.toml') --release --workspace --locked -j 4
if($LASTEXITCODE -ne 0){throw 'Native release build failed'}
$commit=(& git -C $repoRoot rev-parse HEAD).Trim()
$stem='sigilwright-native-m1-0.1.0-'+$commit.Substring(0,8)+'-'+(Get-Date -Format 'yyyyMMdd-HHmmss')
$out=[IO.Path]::GetFullPath($OutputDirectory)
$stage=Join-Path $out $stem
if(Test-Path -LiteralPath $stage){throw 'Output already exists'}
New-Item -ItemType Directory -Path $stage -Force | Out-Null
foreach($name in @('sigilwright-native.exe','sigil-tools.exe')){Copy-Item -LiteralPath (Join-Path $env:CARGO_TARGET_DIR "release\$name") -Destination $stage}
Copy-Item -LiteralPath (Join-Path $nativeRoot 'assets') -Destination $stage -Recurse
Copy-Item -LiteralPath (Join-Path $nativeRoot 'README.md') -Destination $stage
Copy-Item -LiteralPath (Join-Path $nativeRoot 'baseline.json') -Destination $stage
Copy-Item -LiteralPath (Join-Path $nativeRoot 'reports\m1-validation.json') -Destination $stage
Copy-Item -LiteralPath (Join-Path $nativeRoot 'reports\m2-validation.json') -Destination $stage
Copy-Item -LiteralPath (Join-Path $nativeRoot 'crates\sigil-core\THIRD_PARTY_NUMBERS.md') -Destination $stage
Copy-Item -LiteralPath (Join-Path $nativeRoot 'crates\sigil-core\third_party') -Destination $stage -Recurse
[IO.File]::WriteAllText((Join-Path $stage 'portable.txt'),'Store application data beside this portable executable.')
$metadata=(& cargo metadata --manifest-path (Join-Path $nativeRoot 'Cargo.toml') --locked --format-version 1 | ConvertFrom-Json)
if($LASTEXITCODE -ne 0){throw 'Dependency metadata failed'}
$licenseRoot=Join-Path $stage 'licenses'
New-Item -ItemType Directory -Path $licenseRoot -Force | Out-Null
foreach($package in $metadata.packages){
    if($null -eq $package.source){continue}
    $licenseFiles=Get-ChildItem -LiteralPath (Split-Path $package.manifest_path) -File | Where-Object Name -Match '^(LICENSE|COPYING|NOTICE|UNLICENSE)'
    if($licenseFiles){
        $folder=Join-Path $licenseRoot ($package.name+'-'+$package.version)
        New-Item -ItemType Directory -Path $folder -Force | Out-Null
        foreach($file in $licenseFiles){Copy-Item -LiteralPath $file.FullName -Destination $folder}
    }
}
$metadata.packages | Select-Object name,version,license,repository | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stage 'dependencies.json') -Encoding UTF8
$files=Get-ChildItem -LiteralPath $stage -Recurse -File | ForEach-Object {[ordered]@{path=$_.FullName.Substring($stage.Length+1).Replace('\','/');bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}}
[ordered]@{stage='M1';sourceCommit=$commit;webBaseline=(Get-Content -LiteralPath (Join-Path $nativeRoot 'baseline.json') -Raw | ConvertFrom-Json).sourceCommit;files=@($files)} | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $stage 'manifest.json') -Encoding UTF8
$archive=$stage+'.zip'
Compress-Archive -LiteralPath $stage -DestinationPath $archive -CompressionLevel Optimal
$hash=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText($archive+'.sha256',$hash+'  '+[IO.Path]::GetFileName($archive)+[Environment]::NewLine)
Write-Output $archive
Write-Output ('SHA-256 '+$hash)
