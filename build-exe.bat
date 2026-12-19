@echo off
setlocal
title LMNP Studio - Creation de l'executable Windows (.exe)

cd /d "%~dp0"

echo ========================================================
echo   LMNP Studio - Compilation Desktop Windows
echo ========================================================
echo.
echo Dossier de travail : %CD%
echo.

rem Ajout automatique du dossier Cargo si present
if exist "%USERPROFILE%\.cargo\bin\cargo.exe" set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

echo [0/4] Verification des prerequis...

where node >nul 2>nul
if errorlevel 1 goto :ERR_NO_NODE
for /f "delims=" %%v in ('node -v') do echo   - Node.js detecte : %%v

where npm.cmd >nul 2>nul
if errorlevel 1 goto :ERR_NO_NODE

where cargo >nul 2>nul
if errorlevel 1 goto :ERR_NO_RUST
for /f "delims=" %%v in ('cargo --version') do echo   - Rust detecte    : %%v

echo.
echo [1/4] Installation des dependances npm...
call npm.cmd install --no-audit --no-fund
if not errorlevel 1 goto :STEP_TAURI
echo   - Nouvelle tentative avec --legacy-peer-deps...
call npm.cmd install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :ERR_NPM_INSTALL

:STEP_TAURI
echo.
echo [2/4] Verification de Tauri CLI...
call npx.cmd --no-install tauri --version >nul 2>nul
if errorlevel 1 goto :INSTALL_TAURI
echo   - Tauri CLI deja installe.
goto :CHECK_ICONS

:INSTALL_TAURI
echo   - Installation de @tauri-apps/cli...
call npm.cmd install -D @tauri-apps/cli --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :ERR_TAURI_CLI

:CHECK_ICONS
if exist "src-tauri\icons\icon.ico" goto :BUILD_WEB
echo.
echo [INFO] Generation des icones Tauri depuis app-icon.png...
if not exist "app-icon.png" goto :ERR_NO_ICON
call npx.cmd tauri icon app-icon.png
if errorlevel 1 goto :ERR_ICON_GEN

:BUILD_WEB
echo.
echo [3/4] Compilation du frontend React + Vite...
call npm.cmd run build
if errorlevel 1 goto :ERR_BUILD_WEB

echo.
echo [4/4] Generation de l'executable Windows avec Tauri...
echo       (La premiere compilation Rust peut prendre quelques minutes.)
call npm.cmd run tauri build
if errorlevel 1 goto :ERR_TAURI_BUILD

echo.
echo ========================================================
echo   SUCCES ! Executable genere :
echo   - Setup .exe    : src-tauri\target\release\bundle\nsis\
echo   - Install .msi  : src-tauri\target\release\bundle\msi\
echo   - Binaire .exe  : src-tauri\target\release\lmnp-studio.exe
echo ========================================================
echo.

if exist "src-tauri\target\release\bundle\nsis" start "" "src-tauri\target\release\bundle\nsis"
if not exist "src-tauri\target\release\bundle\nsis" if exist "src-tauri\target\release\bundle" start "" "src-tauri\target\release\bundle"
goto :END

:ERR_NO_NODE
echo.
echo [ERREUR] Node.js n'est pas installe ou absent du PATH.
echo Telechargez Node.js LTS sur : https://nodejs.org/
echo Puis relancez build-exe.bat.
goto :END

:ERR_NO_RUST
echo.
echo [ERREUR] Rust / Cargo n'est pas installe ou absent du PATH.
echo 1. Installez Rust depuis : https://rustup.rs/
echo 2. Installez Visual Studio Build Tools - option "Desktop development with C++"
echo 3. Redemarrez votre PC ou invite de commandes puis relancez build-exe.bat.
goto :END

:ERR_NPM_INSTALL
echo.
echo [ERREUR] Echec de "npm install". Consultez le message npm affiche ci-dessus.
goto :END

:ERR_TAURI_CLI
echo.
echo [ERREUR] Echec de l'installation de @tauri-apps/cli.
goto :END

:ERR_NO_ICON
echo.
echo [ERREUR] Fichier app-icon.png introuvable a la racine du projet.
goto :END

:ERR_ICON_GEN
echo.
echo [ERREUR] Echec de la generation des icones Tauri.
goto :END

:ERR_BUILD_WEB
echo.
echo [ERREUR] Echec de "npm run build".
goto :END

:ERR_TAURI_BUILD
echo.
echo [ERREUR] Echec de "npm run tauri build".
echo Verifiez que WebView2 et Visual Studio Build Tools C++ sont bien installes.
goto :END

:END
echo.
pause
endlocal
