"""Embedded, transparent Leon renderer and its local Qt speech bridge."""

import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PyQt6.QtCore import QFile, QIODevice, QObject, Qt, QUrl, pyqtSignal, pyqtSlot
from PyQt6.QtGui import QColor
from PyQt6.QtWebChannel import QWebChannel
from PyQt6.QtWebEngineCore import QWebEngineScript
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication


class _Assets(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".glb": "model/gltf-binary"}

    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_message(self, fmt, *args):
        pass


class LeonBridge(QObject):
    schedule = pyqtSignal("QVariantList", float, float, float)
    neutral = pyqtSignal()
    glance = pyqtSignal(float, float, float)
    loaded = pyqtSignal()
    error = pyqtSignal(str)

    @pyqtSlot()
    def ready(self):
        self.loaded.emit()

    @pyqtSlot(str)
    def failed(self, reason):
        self.error.emit(reason)


class LeonView(QWebEngineView):
    def __init__(self, assets, parent):
        if not (assets / "leon_lipsync.glb").is_file():
            raise FileNotFoundError(assets / "leon_lipsync.glb")
        super().__init__(parent)
        self.ready = False
        self.hide()
        self.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        self.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.page().setBackgroundColor(QColor(0, 0, 0, 0))
        self.page().setAudioMuted(True)

        self.channel = QWebChannel(self.page())
        self.bridge = LeonBridge(self.channel)
        self.channel.registerObject("leon", self.bridge)
        self.page().setWebChannel(self.channel)
        resource = QFile(":/qtwebchannel/qwebchannel.js")
        if not resource.open(QIODevice.OpenModeFlag.ReadOnly):
            raise RuntimeError("Cliente Qt WebChannel indisponível")
        script = QWebEngineScript()
        script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        script.setSourceCode(bytes(resource.readAll()).decode("utf-8"))
        self.page().scripts().insert(script)

        self.bridge.loaded.connect(self._loaded)
        self.bridge.error.connect(self._failed)
        self.loadFinished.connect(self._page_loaded)
        self.renderProcessTerminated.connect(lambda status, code: self._failed(f"{status.name} ({code})"))
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Assets, directory=str(assets)))
        thread = threading.Thread(target=server.serve_forever, args=(.1,), daemon=True)
        thread.start()

        def close_server():
            if server.fileno() >= 0:
                server.shutdown()
                server.server_close()

        self.destroyed.connect(close_server)
        QApplication.instance().aboutToQuit.connect(close_server)
        self.setUrl(QUrl(f"http://127.0.0.1:{server.server_port}/index.html"))

    def _loaded(self):
        self.ready = True
        self.setVisible(self.parentWidget().hud_style == "face")
        self.parentWidget().update()

    def _page_loaded(self, ok):
        if not ok:
            self._failed("A página local do avatar não carregou")

    def _failed(self, reason):
        self.ready = False
        self.hide()
        self.parentWidget().update()
        print(f"[Leon] HUD holográfico ativo. {reason}", flush=True)
