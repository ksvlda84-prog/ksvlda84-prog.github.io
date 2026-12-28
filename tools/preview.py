"""Обновить прайс для file:// и автономную HTML-копию. Нужен только Python 3."""
import base64
import mimetypes
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Studvic-preview.html"


def data_url(path):
    mime = {
        ".js": "text/javascript", ".webp": "image/webp", ".woff2": "font/woff2",
    }.get(path.suffix) or mimetypes.guess_type(str(path))[0]
    content = base64.b64encode(path.read_bytes()).decode("ascii")
    return "data:" + (mime or "application/octet-stream") + ";base64," + content


def stylesheet(match):
    path = ROOT / match.group(1)
    css = path.read_text(encoding="utf-8")

    def embed(asset):
        resource = path.parent / asset.group(1)
        return 'url("' + data_url(resource) + '")'

    css = re.sub(r"""url\(["']?([^)"']+)["']?\)""", embed, css)
    return "<style>\n" + css + "\n</style>"


def build():
    # При прямом открытии index.html загружается как обычный локальный скрипт.
    workbook = base64.b64encode((ROOT / "prices.xlsx").read_bytes()).decode("ascii")
    (ROOT / "js/prices-local.js").write_text(
        "// Создано tools/preview.py из prices.xlsx.\n"
        f'document.currentScript.dataset.xlsx = "{workbook}";\n', encoding="utf-8"
    )
    source = (ROOT / "index.html").read_text(encoding="utf-8")
    # При передаче одной страницы лицензии должны оставаться с файлами.
    licenses = ["fonts/OFL.txt", "vendor/fontawesome/LICENSE.txt", "vendor/sheetjs/LICENSE.txt"]
    notices = "\n".join((ROOT / path).read_text(encoding="utf-8") for path in licenses)
    source = source.replace("</body>", "<!--\n" + notices + "\n-->\n</body>")
    # В копии каждый ресурс присутствует внутри документа, предзагрузка не нужна.
    source = re.sub(r'  <link rel="preload"[^>]+>\n', '', source)
    source = re.sub(r'<link rel="stylesheet" href="([^"]+)" />', stylesheet, source)
    source = re.sub(
        r'\b(src|poster|href)="((?:assets/|vendor/|js/)?[\w./-]+\.(?:svg|js|mp4|webp|jpg|xlsx))"',
        lambda m: m.group(1) + '="' + data_url(ROOT / m.group(2)) + '"', source
    )
    OUT.write_text(source, encoding="utf-8")
    print(OUT)


if __name__ == "__main__":
    build()
