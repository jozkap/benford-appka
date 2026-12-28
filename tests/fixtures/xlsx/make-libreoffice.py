"""Uloží fixtures skutočným LibreOffice cez UNO.

    python3 tests/fixtures/xlsx/make-libreoffice.py

Treba nainštalovaný LibreOffice a modul uno (balík python3-uno). Výsledok závisí od verzie LibreOffice,
preto sú súbory v repozitári a testy skript nespúšťajú.
"""
import pathlib
import subprocess
import tempfile
import time

import uno
from com.sun.star.beans import PropertyValue
from com.sun.star.connection import NoConnectException
from com.sun.star.lang import Locale

OUT = pathlib.Path(__file__).resolve().parent
PIPE = "pipe,name=benford_fixtures;urp;"


def prop(name, value):
    return PropertyValue(Name=name, Value=value)


def connect():
    local = uno.getComponentContext()
    resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
    for _ in range(120):
        try:
            return resolver.resolve(f"uno:{PIPE}StarOffice.ComponentContext")
        except NoConnectException:
            time.sleep(0.5)
    raise SystemExit("LibreOffice sa nespustil")


def fill(doc):
    sk = Locale("sk", "SK", "")
    formats = doc.getNumberFormats()

    def number_format(cell, code):
        key = formats.queryKey(code, sk, False)
        cell.NumberFormat = key if key != -1 else formats.addNew(code, sk)

    sheet = doc.Sheets.getByIndex(0)
    sheet.Name = "Účty 2024"
    for column, title in enumerate(["Názov", "Suma", "Podiel", "Dátum", "Vzorec", "Rôzne"]):
        sheet.getCellByPosition(column, 0).String = title
    for i in range(1, 21):
        sheet.getCellByPosition(0, i).String = f"Žltý kôň č. {i}"
        cell = sheet.getCellByPosition(1, i)
        cell.Value = round(i * 36.3, 2)
        number_format(cell, '# ##0,00 [$€-41B]')
        cell = sheet.getCellByPosition(2, i)
        cell.Value = i / 100
        number_format(cell, "0,0%")
        cell = sheet.getCellByPosition(3, i)
        cell.Value = 45291 + i
        number_format(cell, "D. MMMM YYYY")
        sheet.getCellByPosition(4, i).Formula = f"=B{i + 1}*2"
    extra = [("Value", 0.1 + 0.2), ("Formula", "=1/0"), ("Formula", "=TRUE()"), ("Formula", '="a"&"b"'),
             ("Formula", '=""'), ("String", "1 234,56"), ("String", "<img src=x onerror=1>"), ("String", "dva\nriadky")]
    for i, (kind, value) in enumerate(extra, 1):
        setattr(sheet.getCellByPosition(5, i), kind, value)
    cell = sheet.getCellByPosition(5, 9)
    cell.Value = 0.75
    number_format(cell, "HH:MM")

    doc.Sheets.insertNewByName("Skrytý", 1)
    hidden = doc.Sheets.getByIndex(1)
    hidden.getCellByPosition(2, 4).Value = 42
    hidden.IsVisible = False


def main():
    with tempfile.TemporaryDirectory() as profile:
        office = subprocess.Popen(["soffice", "--headless", "--norestore", f"--accept={PIPE}",
                                   f"-env:UserInstallation={pathlib.Path(profile).as_uri()}"])
        context = connect()
        desktop = context.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", context)
        doc = desktop.loadComponentFromURL("private:factory/scalc", "_blank", 0, (prop("Hidden", True),))
        fill(doc)
        xlsx = prop("FilterName", "Calc MS Excel 2007 XML")
        doc.storeToURL((OUT / "libreoffice.xlsx").as_uri(), (xlsx,))
        doc.storeToURL((OUT / "libreoffice-heslo.xlsx").as_uri(), (xlsx, prop("Password", "heslo")))
        doc.storeToURL((OUT / "libreoffice.xls").as_uri(), (prop("FilterName", "MS Excel 97"),))
        doc.close(True)
        desktop.terminate()
        office.wait(60)


if __name__ == "__main__":
    main()
