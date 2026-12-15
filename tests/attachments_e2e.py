"""Exercise the offline UI, document library and downloaded Word paragraphs."""
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "app" / "index.html").as_uri()
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def paragraphs(path):
    with ZipFile(path) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
    return ["".join(node.text or "" for node in p.iter(W + "t"))
            for p in root.iter(W + "p")]


class Attachments(unittest.TestCase):
    def test_attachments(self):
        with sync_playwright() as api, tempfile.TemporaryDirectory() as folder:
            browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
            page = browser.new_page(accept_downloads=True)
            page.set_default_timeout(8000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL)
            page.click('[data-id="tongzhi"]')
            page.fill("#f_title", "关于开展培训的通知")
            page.fill("#bodyText", "一、培训安排\n（一）报到\n1.核对信息。\n详见附件：\n特此通知。")
            page.click("#toStep3Btn")
            field = page.get_by_label("附件说明", exact=True)
            field.fill("  \n　")
            self.assertIn("附件说明", page.inner_text("#checkList"))
            names = ["1. 报名表 A&B", "2. 培训<日程>", "3. 交通安排"]
            raw = "  " + "\n　\n".join(names) + "  "
            field.fill(raw)
            self.assertNotIn("附件说明", page.inner_text("#checkList"))
            expected = ["附件：" + names[0], *names[1:]]
            for item in expected:
                self.assertEqual(page.locator("#preview").get_by_text(item, exact=True).count(), 1)

            def export():
                with page.expect_download() as event:
                    page.click("#dlBtn")
                target = Path(folder) / event.value.suggested_filename
                event.value.save_as(target)
                self.assertEqual(target.suffix, ".docx")
                return paragraphs(target)

            rows = export()
            start = rows.index(expected[0])
            self.assertEqual(rows[start:start + len(names)], expected)
            for item in expected:
                self.assertEqual(rows.count(item), 1)
            page.reload()
            page.click("#btnDocs")
            page.click("#docsList .doc-item")
            page.click("#toStep3Btn")
            self.assertEqual(field.input_value(), raw)
            field.fill("单独清单")
            rows = export()
            self.assertIn("附件：单独清单", rows)
            self.assertFalse(set(expected).intersection(rows))
            page.click("#btnBack2")
            page.click("#btnBack1")
            page.click('[data-id="baogao"]')
            page.fill("#bodyText", "现将情况报告如下。")
            page.click("#toStep3Btn")
            self.assertEqual(field.input_value(), "")
            self.assertNotIn("附件：单独清单", export())
            self.assertEqual(errors, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
