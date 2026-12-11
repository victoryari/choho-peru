@echo off
cd /d "%~dp0"
title CHOHO_TUNEL - Servidor Publico Cloudflare
color 0A
cls
echo ======================================================================
echo          CHOHO PERU - INICIANDO SISTEMA ERP EN LINEA
echo ======================================================================
echo  1. Base de Datos: TiDB Cloud Serverless (gateway01.us-east-1.prod.aws.tidbcloud.com)
echo  2. Servidor Local: http://localhost:3010
echo  3. Tunel Publico: Cloudflare (HTTPS Seguro con SSL Oficial)
echo ======================================================================
echo.

if not exist "%~dp0cloudflared.exe" (
    color 0C
    echo [ERROR] No se encontro cloudflared.exe en "%~dp0"
    pause
    exit /b 1
)

if not exist "%~dp0dist\server.cjs" (
    echo [1/3] Compilando bundle de produccion...
    call npm run build
) else (
    echo [1/3] Bundle de produccion listo.
)

echo [2/3] Levantando Servidor Node.js en puerto 3010...
start "CHOHO_BACKEND" cmd /c "cd /d "%~dp0" && title CHOHO_BACKEND && set "NODE_ENV=production" && set "PORT=3010" && npm start"

timeout /t 3 /nobreak >nul

echo [3/3] Conectando Tunel Publico Seguro Cloudflare al puerto 3010...
echo.

set "CLOUDFLARE_TUNNEL_TOKEN="
if exist "%~dp0.env" (
    for /f "usebackq tokens=1,* delims==" %%A in ("%~dp0.env") do (
        if /I "%%~A"=="CLOUDFLARE_TUNNEL_TOKEN" set "CLOUDFLARE_TUNNEL_TOKEN=%%~B"
    )
)

if not "%CLOUDFLARE_TUNNEL_TOKEN%"=="" (
    echo ======================================================================
    echo  MODO TUNEL NOMBRADO ^(FIJO^) ACTIVADO CON TOKEN DESDE .env
    echo  INGRESA CON EL SUBDOMINIO PUBLICO QUE CONFIGURASTE EN CLOUDFLARE.
    echo ======================================================================
    echo.
    "%~dp0cloudflared.exe" tunnel --no-autoupdate run --token "%CLOUDFLARE_TUNNEL_TOKEN%"
) else (
    echo ======================================================================
    echo  COPIA EL ENLACE QUE TERMINA EN .trycloudflare.com QUE APARECERA ABAJO
    echo  Y COMPARTELO CON TUS USUARIOS PARA LAS PRUEBAS EN VIVO.
    echo ======================================================================
    echo.
    "%~dp0cloudflared.exe" tunnel --url http://localhost:3010 --protocol http2
)
if %errorlevel% neq 0 (
    color 0C
    echo.
    echo [ERROR] Cloudflare Tunnel se cerro con codigo %errorlevel%.
    echo Verifica tu conexion a internet o firewall.
    pause
)
