$nodeDir = Join-Path $PSScriptRoot '..\.tools\node-v26.15.1-win-x64'
if (!(Test-Path "$nodeDir\node.exe")) { throw "Node.js not found: $nodeDir" }
if (($env:Path -split ';')[0] -ne $nodeDir) { $env:Path = "$nodeDir;$env:Path" }
node --version
npm.cmd --version
