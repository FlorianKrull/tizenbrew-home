// TizenBrew Home: Hintergrunddienst.
//
// TizenBrew lädt diese Datei in seinem eigenen Dienst (vm-Sandbox mit `tizen` und
// `require`). Auf Tizen 3/4 läuft dort Node.js v4.4.3, deshalb nur ES5.
//
// Der Dienst hört nur auf 127.0.0.1 und bietet der Oberfläche drei Dinge:
//   GET /ping            -> { ok, version }
//   GET /apps            -> sichtbare installierte Apps
//   GET /launch?id=APPID -> startet eine App aus dieser Liste
//   GET /icon?id=APPID   -> liefert das Symbol einer App aus dieser Liste
"use strict";

var http = require('http');
var fs = require('fs');
// url.parse statt WHATWG-URL: Node.js v4.4.3 auf dem TV kennt nur url.parse.
var url = require('url');

var SERVICE_HOST = '127.0.0.1';
var SERVICE_PORT = 8082;
var SERVICE_VERSION = '0.1.0';
var LOG_PREFIX = '[tizenbrew-home] ';
var ICON_MIME_BY_EXTENSION = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml'
};

var appsById = {};

function ownPackageId() {
    try {
        return tizen.application.getAppInfo().packageId;
    } catch (e) {
        return null;
    }
}

function writeResponse(res, status, contentType, body) {
    res.writeHead(status, {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function writeJson(res, status, value) {
    writeResponse(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

function errorMessage(error) {
    if (!error) return 'unbekannter Fehler';
    return error.message || error.name || String(error);
}

function toPublicApp(info) {
    return {
        id: info.id,
        name: info.name,
        icon: info.iconPath ? '/icon?id=' + encodeURIComponent(info.id) : null
    };
}

function refreshApps(callback) {
    var skipPackage = ownPackageId();
    try {
        tizen.application.getAppsInfo(function (infos) {
            var nextById = {};
            var list = [];
            for (var i = 0; i < infos.length; i++) {
                var info = infos[i];
                if (!info.show || info.packageId === skipPackage) continue;
                nextById[info.id] = info;
                list.push(toPublicApp(info));
            }
            list.sort(function (a, b) {
                return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
            });
            appsById = nextById;
            callback(null, list);
        }, function (error) {
            callback(error);
        });
    } catch (e) {
        callback(e);
    }
}

function withKnownApp(id, callback) {
    if (appsById[id]) return callback(null, appsById[id]);
    refreshApps(function (error) {
        if (error) return callback(error);
        callback(appsById[id] ? null : new Error('App nicht gefunden: ' + id), appsById[id]);
    });
}

function launchApp(id, callback) {
    withKnownApp(id, function (error) {
        if (error) return callback(error);
        try {
            tizen.application.launch(id, function () {
                callback(null);
            }, function (launchError) {
                callback(launchError);
            });
        } catch (e) {
            callback(e);
        }
    });
}

function iconFilePath(info) {
    if (!info || !info.iconPath) return null;
    return decodeURIComponent(String(info.iconPath).replace(/^file:\/\//, ''));
}

function iconMimeType(path) {
    var extension = path.split('.').pop().toLowerCase();
    return ICON_MIME_BY_EXTENSION[extension] || 'application/octet-stream';
}

function handleIcon(res, id) {
    withKnownApp(id, function (error, info) {
        var path = iconFilePath(info);
        if (error || !path) return writeJson(res, 404, { ok: false });
        fs.readFile(path, function (readError, data) {
            if (readError) return writeJson(res, 404, { ok: false });
            res.writeHead(200, {
                'Content-Type': iconMimeType(path),
                'Access-Control-Allow-Origin': '*',
                'Cache-Control': 'max-age=86400'
            });
            res.end(data);
        });
    });
}

function handleRequest(req, res) {
    var parsed = url.parse(req.url, true);
    var id = typeof parsed.query.id === 'string' ? parsed.query.id : '';

    if (req.method !== 'GET') return writeJson(res, 405, { ok: false });

    switch (parsed.pathname) {
        case '/ping':
            return writeJson(res, 200, { ok: true, version: SERVICE_VERSION });
        case '/apps':
            return refreshApps(function (error, list) {
                if (error) return writeJson(res, 500, { ok: false, error: errorMessage(error) });
                writeJson(res, 200, { ok: true, apps: list });
            });
        case '/launch':
            if (!id) return writeJson(res, 400, { ok: false, error: 'id fehlt' });
            return launchApp(id, function (error) {
                if (error) return writeJson(res, 500, { ok: false, error: errorMessage(error) });
                writeJson(res, 200, { ok: true });
            });
        case '/icon':
            return handleIcon(res, id);
        default:
            return writeJson(res, 404, { ok: false });
    }
}

var server = http.createServer(handleRequest);
server.on('error', function (error) {
    // EADDRINUSE: Eine frühere Instanz läuft noch und bedient die Oberfläche weiter.
    console.log(LOG_PREFIX + 'Server-Fehler: ' + (error.code || errorMessage(error)));
});
server.listen(SERVICE_PORT, SERVICE_HOST, function () {
    console.log(LOG_PREFIX + 'läuft auf ' + SERVICE_HOST + ':' + SERVICE_PORT);
});

module.exports = { server: server };
