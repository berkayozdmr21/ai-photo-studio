$d = Split-Path -Parent $MyInvocation.MyCommand.Path
$svg = Get-Content (Join-Path $d 'assets\icons.svg') -Raw -Encoding utf8
$bt = [string][char]96
$js = "document.body.insertAdjacentHTML('afterbegin', " + $bt + $svg + $bt + ");"
Set-Content (Join-Path $d 'icons.js') $js -Encoding utf8
