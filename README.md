# GameZone

GameZone — компьютерлік клубтағы ойын компьютерлерін қарап, оларды белгілі бір уақытқа брондауға арналған оқу жобасы. Есентай — тапсырыс берушінің шартты өкілі. Клуб туралы сандық деректер оқу моделіне жатады.

[Запуск на Windows](#запуск-на-windows) · [Команда](#команда) · [Жұмыс кеңістігі](#жұмыс-кеңістігі)

## Команда

- **Бекзат** — Project Manager және Frontend.
- **Ескендір** — Backend және DevOps.

## Жоспарланған технологиялар

Angular, TypeScript, ASP.NET Core Web API, EF Core және SQLite. Сайтты әзірлеу әлі басталған жоқ.

## Жұмыс кеңістігі

- [15 бастапқы Issue](../../issues)
- [Kanban Project](../../projects)
- [ADR-001](docs/adr/ADR-001.md) — жобаны жеткізу моделінің сипаттамасы.
- [Команданың wiki беттері](docs/wiki/) — репозиторийде сақталған құжаттар.

## Жұмыс ережелері

- Әр тапсырмаға бір тармақ ашылады. Мысалы, `feat/GZ-11-booking`, `fix/GZ-12-conflict`, `docs/GZ-02-adr`.
- Коммит атаулары `feat:`, `fix:` немесе `docs:` префикстерінен басталады.
- Тармақты үш күннен асырмай жабу көзделеді.
- Өзгерістер Pull Request арқылы қаралады.

Kanban тақтасындағы бастапқы `Status` мәндері Word есебіндегі оқу демонстрациясына арналған. Функциялардың іске асқанын тексеру үшін бұл мәндер жеткіліксіз.

## Запуск на Windows

| Что установить | Версия |
| --- | --- |
| Git | Актуальная |
| Node.js с npm | 24.x |
| .NET SDK | 9.0 |

### 1. Установи инструменты

Открой PowerShell и выполни:

```powershell
winget --version
winget install --id Git.Git --exact --source winget
winget install --id Microsoft.DotNet.SDK.9 --exact --source winget

$node24 = winget show --id OpenJS.NodeJS.LTS --exact --source winget --versions |
    ForEach-Object { $_.Trim() } |
    Where-Object { $_ -match '^24\.\d+\.\d+$' } |
    Select-Object -First 1
if (-not $node24) { throw "Node.js 24 не найден в каталоге winget" }
winget install --id OpenJS.NodeJS.LTS --exact --source winget --version $node24
```

> [!TIP]
> Если `winget` не найден, установи или обнови **«Установщик приложений» (App Installer)** через Microsoft Store. Если в каталоге нет Node.js 24, скачай установщик Windows с сайта Node.js. [WinGet](https://learn.microsoft.com/windows/package-manager/winget/) · [Node.js 24](https://nodejs.org/dist/latest-v24.x/)

### 2. Первое окно PowerShell — Backend

Закрой старое окно PowerShell и открой новое, чтобы подхватились пути к установленным инструментам.

```powershell
git --version
node --version
npm.cmd --version
dotnet --list-sdks

cd $env:USERPROFILE
git clone https://github.com/zekochka/gameZone.git
cd gameZone\backend

dotnet restore
dotnet run
```

Оставь окно открытым. `dotnet run` использует локальный профиль `Development`. Backend создаст локальную базу SQLite, JWT-ключ и учебного администратора. Проверь, что API отвечает. [Проверка Backend](http://localhost:5080/health)

### 3. Второе окно PowerShell — Frontend

```powershell
cd "$env:USERPROFILE\gameZone\frontend"
npm.cmd ci
npm.cmd start
```

Оставь второе окно открытым и открой сайт в браузере. [Открыть GameZone](http://localhost:4200)

Для следующих запусков достаточно `dotnet run` в `backend` и `npm.cmd start` в `frontend`.
